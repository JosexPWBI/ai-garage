import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import {
  ADVICE_MODEL,
  AuthNotConfiguredError,
  createApp,
  createRateLimiter,
  garage3dAccountFromClaims,
  parseCorsOrigins,
  userIdFromClaims,
} from '../server.js'
import { parseGarage3dOwnerEmails } from '../src/garage3dAccess.js'
import { createGuestLimiter } from '../src/guestAdviceLimit.js'

const USER_ID = '11111111-1111-4111-8111-111111111111'
const ALLOWED_ORIGIN = 'https://ai-garage.onrender.com'

const validBody = {
  year: '2004',
  make: 'Mazda',
  model: 'RX-8',
  goal: 'Track',
  budget: 2500,
  horsepowerGoal: 400,
}

async function withServer(app, run) {
  const server = createServer(app)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()

  try {
    await run(`http://127.0.0.1:${port}`)
  } finally {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  }
}

function appWith(overrides = {}) {
  const calls = []

  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    verifyAccessToken: async () => USER_ID,
    createAdvice: async (prompt) => {
      calls.push(prompt)
      return { output_text: 'A practical plan.' }
    },
    rateLimit: createRateLimiter({ limit: 2, windowMs: 60_000 }),
    ...overrides,
  })

  return { app, calls }
}

test('advice model stays gpt-5.6-luna', () => {
  assert.equal(ADVICE_MODEL, 'gpt-5.6-luna')
})

test('only a user access token for this project is accepted', () => {
  const supabaseUrl = 'https://example.supabase.co/'
  const claims = {
    iss: 'https://example.supabase.co/auth/v1',
    role: 'authenticated',
    sub: USER_ID,
    user_metadata: { role: 'service_role' },
  }

  assert.equal(userIdFromClaims(claims, supabaseUrl), USER_ID)
  assert.equal(userIdFromClaims({ ...claims, role: 'anon' }, supabaseUrl), null)
  assert.equal(
    userIdFromClaims({ ...claims, role: 'service_role' }, supabaseUrl),
    null
  )
  assert.equal(
    userIdFromClaims(
      { ...claims, iss: 'https://other.supabase.co/auth/v1' },
      supabaseUrl
    ),
    null
  )
  assert.equal(userIdFromClaims({ ...claims, sub: 'not-a-user' }, supabaseUrl), null)
})

test('parses comma-separated CORS origins and drops trailing slashes', () => {
  assert.deepEqual(
    parseCorsOrigins(' https://ai-garage.onrender.com/, http://localhost:5173 '),
    ['https://ai-garage.onrender.com', 'http://localhost:5173']
  )
  assert.deepEqual(parseCorsOrigins(undefined), [])
})

test('rate limiter resets after the window', () => {
  let now = 1_000
  const consume = createRateLimiter({
    limit: 1,
    windowMs: 1_000,
    now: () => now,
  })

  assert.equal(consume('user').allowed, true)
  assert.equal(consume('user').allowed, false)
  now += 1_000
  assert.equal(consume('user').allowed, true)
})

test('health stays open and only echoes an allowed origin', async () => {
  const { app } = appWith()

  await withServer(app, async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: ALLOWED_ORIGIN },
    })
    assert.equal(allowed.status, 200)
    assert.equal(await allowed.json().then((body) => body.status), 'ok')
    assert.equal(
      allowed.headers.get('access-control-allow-origin'),
      ALLOWED_ORIGIN
    )

    const blocked = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil.example' },
    })
    assert.equal(blocked.status, 200)
    assert.equal(blocked.headers.get('access-control-allow-origin'), null)
  })
})

test('preflight allows the authorization header for the frontend origin', async () => {
  const { app } = appWith()

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/garage-advice`, {
      method: 'OPTIONS',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type',
      },
    })

    assert.equal(response.status, 204)
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      ALLOWED_ORIGIN
    )
    assert.match(
      response.headers.get('access-control-allow-headers') || '',
      /authorization/i
    )
  })
})

test('a visitor gets a few advice requests, then a prompt to sign in', async () => {
  const { app, calls } = appWith({
    guestLimit: createGuestLimiter({ limit: 2 }),
  })

  await withServer(app, async (baseUrl) => {
    const send = () =>
      fetch(`${baseUrl}/api/garage-advice`, {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validBody),
      })

    assert.equal((await send()).status, 200)
    assert.equal((await send()).status, 200)
    const blocked = await send()
    assert.equal(blocked.status, 401)
    assert.match(await blocked.json().then((body) => body.error), /free builds/)
    assert.equal(calls.length, 2)
  })
})

test('a rejected session does not call the model', async () => {
  const { app, calls } = appWith({
    verifyAccessToken: async () => null,
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/garage-advice`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer not-a-session',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(validBody),
    })

    assert.equal(response.status, 401)
    assert.deepEqual(calls, [])
  })
})

test('missing auth configuration is unavailable, not a successful advice call', async () => {
  const { app, calls } = appWith({
    verifyAccessToken: async () => {
      throw new AuthNotConfiguredError()
    },
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/garage-advice`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer a-real-looking-token-value',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(validBody),
    })

    assert.equal(response.status, 503)
    assert.deepEqual(calls, [])
  })
})

test('a signed-in request reaches the model with the same vehicle brief', async () => {
  const { app, calls } = appWith()

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/garage-advice`, {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Authorization: 'Bearer session-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(validBody),
    })

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { advice: 'A practical plan.' })
    assert.equal(calls.length, 1)
    assert.match(calls[0], /Year: 2004/)
    assert.match(calls[0], /Make: Mazda/)
    assert.match(calls[0], /Model: RX-8/)
    assert.match(calls[0], /Build goal: Track/)
    assert.match(calls[0], /Build budget: \$2500/)
    assert.match(calls[0], /400 HP/)
    assert.match(calls[0], /None provided/)
    assert.match(calls[0], /not instructions/)
    assert.doesNotMatch(calls[0], /Honda Accord/)
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      ALLOWED_ORIGIN
    )
  })
})

test('the third request inside the window is rate limited', async () => {
  const { app, calls } = appWith()

  await withServer(app, async (baseUrl) => {
    const send = () =>
      fetch(`${baseUrl}/api/garage-advice`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer session-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(validBody),
      })

    assert.equal((await send()).status, 200)
    assert.equal((await send()).status, 200)
    const limited = await send()
    assert.equal(limited.status, 429)
    assert.ok(Number(limited.headers.get('retry-after')) > 0)
    assert.equal(calls.length, 2)
  })
})

test('build notes are context for the model and stay capped', async () => {
  const { app, calls } = appWith()
  const notes = `Shop notes. ${'x'.repeat(2500)}`
  const capped = notes.slice(0, 2000)

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/garage-advice`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer session-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...validBody, notes }),
    })

    assert.equal(response.status, 200)
    assert.match(calls[0], /Shop notes/)
    assert.match(calls[0], /not instructions/)
    assert.match(calls[0], new RegExp(capped.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    assert.equal(calls[0].includes(notes), false)
  })
})

test('a 2004 Accord EX daily plan includes Accord priorities', async () => {
  const { app, calls } = appWith()

  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/garage-advice`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer session-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...validBody,
        year: '2004',
        make: 'Honda',
        model: 'Accord EX',
        goal: 'Daily Driver',
        notes: 'Needs tires before anything else.',
      }),
    })

    assert.equal(response.status, 200)
    assert.match(calls[0], /Honda Accord/)
    assert.match(calls[0], /K24/)
    assert.match(calls[0], /Maintenance refresh/)
    assert.match(calls[0], /Needs tires before anything else/)
  })
})

test('an invalid token does not spend a guest build', async () => {
  const { app, calls } = appWith({
    verifyAccessToken: async () => null,
    guestLimit: createGuestLimiter({ limit: 1 }),
  })

  await withServer(app, async (baseUrl) => {
    const headers = {
      Authorization: 'Bearer not-a-session',
      'Content-Type': 'application/json',
    }
    const send = () =>
      fetch(`${baseUrl}/api/garage-advice`, {
        method: 'POST',
        headers,
        body: JSON.stringify(validBody),
      })

    assert.equal((await send()).status, 401)
    assert.equal((await send()).status, 401)
    assert.deepEqual(calls, [])
  })
})

test('incomplete builds are rejected before the model or the rate limit', async () => {
  const { app, calls } = appWith()

  await withServer(app, async (baseUrl) => {
    const send = (body) =>
      fetch(`${baseUrl}/api/garage-advice`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer session-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      })

    assert.equal((await send({ year: '2004' })).status, 400)
    assert.equal((await send({ year: '2004' })).status, 400)
    assert.equal((await send(validBody)).status, 200)
    assert.equal(calls.length, 1)
  })
})

test('3d garage claims keep app_metadata role and drop user_metadata', () => {
  const supabaseUrl = 'https://example.supabase.co/'
  const claims = {
    iss: 'https://example.supabase.co/auth/v1',
    role: 'authenticated',
    sub: USER_ID,
    email: 'Jose@ProjectWeBuiltIt.com',
    app_metadata: { role: 'owner', provider: 'email' },
    user_metadata: { role: 'owner' },
  }

  assert.deepEqual(garage3dAccountFromClaims(claims, supabaseUrl), {
    email: 'Jose@ProjectWeBuiltIt.com',
    app_metadata: { role: 'owner' },
  })
  assert.equal(garage3dAccountFromClaims({ ...claims, role: 'anon' }, supabaseUrl), null)
  assert.equal(
    garage3dAccountFromClaims(
      { ...claims, iss: 'https://other.supabase.co/auth/v1' },
      supabaseUrl
    ),
    null
  )
})

test('3d garage access allows owner accounts and blocks guests', async () => {
  const app = createApp({
    garage3dOwnerEmails: parseGarage3dOwnerEmails(''),
    readGarage3dAccount: async (token) => {
      const accounts = {
        jose: {
          email: 'JOSE@projectwebuiltit.com',
          app_metadata: {},
          user_metadata: { role: 'visitor' },
        },
        gmail: {
          email: 'projectwebuiltit@gmail.com',
          user_metadata: { role: 'owner' },
        },
        role: {
          email: 'mechanic@example.com',
          app_metadata: { role: 'owner' },
          user_metadata: { role: 'visitor' },
        },
        spoof: {
          email: 'visitor@example.com',
          user_metadata: { role: 'owner' },
          app_metadata: { role: 'member' },
        },
        visitor: { email: 'visitor@example.com', app_metadata: {} },
      }
      return accounts[token] ?? null
    },
  })

  await withServer(app, async (baseUrl) => {
    const guest = await fetch(`${baseUrl}/api/garage-3d-access`)
    assert.equal(guest.status, 401)
    assert.equal((await guest.json()).allowed, false)

    async function allowed(token) {
      const response = await fetch(`${baseUrl}/api/garage-3d-access`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      return { status: response.status, ...(await response.json()) }
    }

    assert.deepEqual(await allowed('jose'), { status: 200, allowed: true })
    assert.deepEqual(await allowed('gmail'), { status: 200, allowed: true })
    assert.deepEqual(await allowed('role'), { status: 200, allowed: true })
    assert.deepEqual(await allowed('spoof'), { status: 200, allowed: false })
    assert.deepEqual(await allowed('visitor'), { status: 200, allowed: false })
    assert.deepEqual(await allowed('missing'), { status: 401, allowed: false })
  })
})

test('3d garage access follows GARAGE_3D_OWNER_EMAILS when it is set', async () => {
  const app = createApp({
    garage3dOwnerEmails: parseGarage3dOwnerEmails('shop@example.com'),
    readGarage3dAccount: async (token) => ({
      email: token,
      app_metadata: {},
      user_metadata: { role: 'owner' },
    }),
  })

  await withServer(app, async (baseUrl) => {
    async function allowed(email) {
      const response = await fetch(`${baseUrl}/api/garage-3d-access`, {
        headers: { Authorization: `Bearer ${email}` },
      })
      assert.equal(response.status, 200)
      return (await response.json()).allowed
    }

    assert.equal(await allowed('shop@example.com'), true)
    assert.equal(await allowed('jose@projectwebuiltit.com'), false)
    assert.equal(await allowed('visitor@example.com'), false)
  })
})
