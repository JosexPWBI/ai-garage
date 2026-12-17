import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import {
  DEFAULT_CORS_ORIGIN,
  createApp,
  createPartsSearchLimiter,
} from '../server.js'
import {
  EBAY_PARTS_CATEGORY_ID,
  PARTS_RESULT_LIMIT,
  createEbayPartsSearch,
  mapEbayItemSummaries,
} from '../src/ebayParts.js'
import { createFitmentOptions } from '../src/fitment/options.js'
import { savedGarageCar } from '../src/savedGarageCar.js'

const ALLOWED_ORIGIN = 'https://ai-garage.onrender.com'
const APP_ID = 'test-app-id'
const CERT_ID = 'test-cert-id'
const TOKEN = 'test-access-token'

const listing = {
  itemId: 'v1|123|0',
  title: '2004 Honda Accord Front Brake Rotor',
  price: { value: '49.99', currency: 'USD' },
  condition: 'New',
  image: { imageUrl: 'https://i.ebayimg.com/images/g/rotor/s-l225.jpg' },
  itemWebUrl: 'https://www.ebay.com/itm/123?hash=item',
  seller: { username: 'oem-seller', feedbackScore: 100 },
  shippingOptions: [
    {
      shippingCostType: 'FIXED',
      shippingCost: { value: '0.00', currency: 'USD' },
    },
  ],
  access_token: TOKEN,
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => new ArrayBuffer(0),
  }
}

const ACCORD_ENGINE = '2.4L 2354CC 144Cu. In. l4 GAS DOHC Naturally Aspirated'

function taxonomyPayload(href, taxonomy) {
  if (!taxonomy || !href.includes('/commerce/taxonomy/')) return null

  if (taxonomy.disabled) {
    return jsonResponse(
      {
        errors: [{
          errorId: 62101,
          message: 'This category ID is disabled for parts compatibility.',
        }],
      },
      400
    )
  }

  if (href.includes('get_default_category_tree_id')) {
    const url = new URL(href)
    if (url.searchParams.get('marketplace_id') !== 'EBAY_US') {
      return jsonResponse({ errors: [{ message: CERT_ID }] }, 400)
    }
    return jsonResponse({ categoryTreeId: taxonomy.treeId || '0' })
  }

  if (
    taxonomy.motorsOnly &&
    href.includes('/category_tree/0/get_compatibility_properties')
  ) {
    return jsonResponse({ errors: [{ message: CERT_ID }] }, 400)
  }

  if (href.includes('get_compatibility_properties')) {
    const names = taxonomy.properties || ['Year', 'Make', 'Model', 'Trim', 'Engine']
    return jsonResponse({
      compatibilityProperties: names.map((name) => ({
        name,
        localizedName: name,
      })),
    })
  }

  if (href.includes('get_compatibility_property_values')) {
    const url = new URL(href)
    const property = url.searchParams.get('compatibility_property')
    const filter = url.searchParams.get('filter') || ''
    const values =
      property === (taxonomy.engineName || 'Engine')
        ? taxonomy.engines || []
        : property === 'Trim'
          ? taxonomy.trims || []
          : taxonomy.bodies || []
    return jsonResponse({
      compatibilityPropertyValues: values.map((value) => ({ value })),
      filter,
    })
  }

  return null
}

function ebayFetch({
  categoryStatus = 200,
  tokenStatus = 200,
  items = [listing],
  compatibilityStatus = 'COMPATIBLE',
  compatibilityById = null,
  failCompatibility = false,
  taxonomy = null,
} = {}) {
  const calls = []

  const fetchImpl = async (url, options = {}) => {
    const href = String(url)
    calls.push({ href, options })

    const taxonomyResult = taxonomyPayload(href, taxonomy)
    if (taxonomyResult) return taxonomyResult

    if (href.includes('/identity/v1/oauth2/token')) {
      if (tokenStatus !== 200) {
        return jsonResponse(
          { error_description: TOKEN, app: APP_ID, secret: CERT_ID },
          tokenStatus
        )
      }

      return jsonResponse({
        access_token: TOKEN,
        expires_in: 7200,
        token_type: 'Bearer',
      })
    }

    if (href.includes('/check_compatibility')) {
      if (failCompatibility) {
        return jsonResponse({ errors: [{ message: CERT_ID }] }, 500)
      }

      const encoded = href.split('/item/')[1]?.split('/check_compatibility')[0] || ''
      let id
      try {
        id = decodeURIComponent(encoded)
      } catch {
        id = encoded
      }
      const status = compatibilityById?.[id] ?? compatibilityStatus
      return jsonResponse({
        compatibilityStatus: status,
        access_token: TOKEN,
      })
    }

    if (href.includes('category_ids=') && categoryStatus !== 200) {
      return jsonResponse(
        { errors: [{ errorId: 12506, message: CERT_ID }] },
        categoryStatus
      )
    }

    return jsonResponse({
      itemSummaries: items,
      access_token: TOKEN,
      href,
    })
  }

  return { fetchImpl, calls }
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

function partsUrl(baseUrl, query = {}) {
  const params = new URLSearchParams({
    year: '2004',
    make: 'Honda',
    model: 'Accord',
    part: 'front brake rotors',
    ...query,
  })
  return `${baseUrl}/api/parts-search?${params}`
}

function appWithEbay(fetchOptions = {}, limiter = {}) {
  let now = 1_000_000
  const ebay = ebayFetch(fetchOptions)
  const searchParts = createEbayPartsSearch({
    fetchImpl: ebay.fetchImpl,
    env: { EBAY_APP_ID: APP_ID, EBAY_CERT_ID: CERT_ID },
    now: () => now,
  })
  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    searchParts,
    partsRateLimit: createPartsSearchLimiter({
      now: () => now,
      ipLimit: 5,
      ipWindowMs: 24 * 60 * 60 * 1000,
      dailyLimit: 20,
      dailyWindowMs: 24 * 60 * 60 * 1000,
      ...limiter,
    }),
  })

  return {
    app,
    calls: ebay.calls,
    advance(ms) {
      now += ms
    },
  }
}

test('parts search returns a slim eBay list and hides credentials', async () => {
  const { app, calls } = appWithEbay({
    items: [
      listing,
      {
        title: 'Accord rotor set',
        price: { value: '88.00', currency: 'USD' },
        condition: 'Used',
        image: { imageUrl: 'https://evil.example/rotor.jpg' },
        itemWebUrl: 'https://www.ebay.com/itm/456',
        seller: { username: 'yard-save' },
        shippingOptions: [{ shippingCostType: 'CALCULATED' }],
      },
      {
        title: 'Off-site listing',
        itemWebUrl: 'https://evil.example/itm/1',
        price: { value: '10.00', currency: 'USD' },
      },
      {
        title: 'Missing link',
        price: { value: '10.00', currency: 'USD' },
      },
    ],
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(partsUrl(baseUrl), {
      headers: { Origin: ALLOWED_ORIGIN },
    })
    const body = await response.json()
    const serialized = JSON.stringify(body)

    assert.equal(response.status, 200)
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      ALLOWED_ORIGIN
    )
    assert.deepEqual(body.items, [
      {
        title: '2004 Honda Accord Front Brake Rotor',
        price: { value: '49.99', currency: 'USD' },
        condition: 'New',
        imageUrl: 'https://i.ebayimg.com/images/g/rotor/s-l225.jpg',
        itemWebUrl: 'https://www.ebay.com/itm/123?hash=item',
        seller: 'oem-seller',
        shipping: 'Free shipping',
        fitmentStatus: 'COMPATIBLE',
        fitmentSource: 'ebay',
      },
      {
        title: 'Accord rotor set',
        price: { value: '88.00', currency: 'USD' },
        condition: 'Used',
        imageUrl: null,
        itemWebUrl: 'https://www.ebay.com/itm/456',
        seller: 'yard-save',
        shipping: 'Calculated shipping',
        fitmentStatus: 'UNDETERMINED',
        fitmentSource: null,
      },
    ])
    assert.equal(body.fitment.launchPlatform, true)
    assert.equal(body.fitment.notice, null)
    assert.equal(body.fitment.excluded, 0)
    assert.equal(body.vehicle.make, 'Honda')
    assert.equal(body.vehicle.model, 'Accord')
    assert.equal(body.vehicle.platform, 'honda-accord')
    assert.equal(serialized.includes(TOKEN), false)
    assert.equal(serialized.includes(APP_ID), false)
    assert.equal(serialized.includes(CERT_ID), false)
    assert.equal(serialized.includes('itemId'), false)

    const tokenCall = calls.find((call) =>
      call.href.includes('/identity/v1/oauth2/token')
    )
    const searchCall = calls.find((call) =>
      call.href.includes('/item_summary/search')
    )
    const searchUrl = new URL(searchCall.href)

    assert.match(tokenCall.options.headers.Authorization, /^Basic /)
    assert.equal(
      Buffer.from(
        tokenCall.options.headers.Authorization.slice('Basic '.length),
        'base64'
      ).toString(),
      `${APP_ID}:${CERT_ID}`
    )
    assert.match(String(tokenCall.options.body), /grant_type=client_credentials/)
    assert.match(
      String(tokenCall.options.body),
      /scope=https%3A%2F%2Fapi\.ebay\.com%2Foauth%2Fapi_scope/
    )
    assert.equal(
      searchUrl.searchParams.get('q'),
      '2004 Honda Accord front brake rotors'
    )
    assert.equal(
      searchUrl.searchParams.get('category_ids'),
      EBAY_PARTS_CATEGORY_ID
    )
    assert.equal(
      searchUrl.searchParams.get('compatibility_filter'),
      'Year:2004;Make:Honda;Model:Accord'
    )
    assert.equal(searchUrl.searchParams.get('limit'), String(PARTS_RESULT_LIMIT))
    assert.equal(
      searchCall.options.headers['X-EBAY-C-MARKETPLACE-ID'],
      'EBAY_US'
    )
    assert.equal(searchCall.options.headers.Authorization, `Bearer ${TOKEN}`)

    const checks = calls.filter((call) =>
      call.href.includes('/check_compatibility')
    )
    assert.equal(checks.length, 1)
    assert.equal(checks[0].options.method, 'POST')
    assert.equal(checks[0].options.headers.Authorization, `Bearer ${TOKEN}`)
    assert.equal(checks[0].href.includes('/item/v1%7C123%7C0/check_compatibility'), true)
    const checkBody = JSON.parse(checks[0].options.body)
    assert.deepEqual(checkBody, {
      compatibilityProperties: [
        { name: 'Year', value: '2004' },
        { name: 'Make', value: 'Honda' },
        { name: 'Model', value: 'Accord' },
      ],
    })
    assert.equal(JSON.stringify(checkBody).includes(APP_ID), false)
    assert.equal(JSON.stringify(checkBody).includes(CERT_ID), false)
  })
})

test('the eBay token is reused until shortly before it expires', async () => {
  const { app, calls, advance } = appWithEbay()

  await withServer(app, async (baseUrl) => {
    assert.equal((await fetch(partsUrl(baseUrl))).status, 200)
    assert.equal((await fetch(partsUrl(baseUrl))).status, 200)
    assert.equal(
      calls.filter((call) => call.href.includes('/oauth2/token')).length,
      1
    )

    advance(7200 * 1000 - 120 * 1000)
    assert.equal((await fetch(partsUrl(baseUrl))).status, 200)
    assert.equal(
      calls.filter((call) => call.href.includes('/oauth2/token')).length,
      2
    )
  })
})

test('an unsupported parts category falls back to keyword search', async () => {
  const { app, calls } = appWithEbay({ categoryStatus: 400 })

  await withServer(app, async (baseUrl) => {
    const first = await fetch(partsUrl(baseUrl))
    assert.equal(first.status, 200)
    assert.equal((await first.json()).items.length, 1)

    const searches = calls.filter((call) =>
      call.href.includes('/item_summary/search')
    )
    assert.equal(searches.length, 3)
    assert.equal(new URL(searches[0].href).searchParams.get('category_ids'), '6028')
    assert.equal(
      new URL(searches[0].href).searchParams.get('compatibility_filter'),
      'Year:2004;Make:Honda;Model:Accord'
    )
    assert.equal(new URL(searches[1].href).searchParams.get('category_ids'), '6028')
    assert.equal(new URL(searches[1].href).searchParams.get('compatibility_filter'), null)
    assert.equal(new URL(searches[2].href).searchParams.get('category_ids'), null)
    assert.equal(new URL(searches[2].href).searchParams.get('compatibility_filter'), null)

    calls.length = 0
    assert.equal((await fetch(partsUrl(baseUrl))).status, 200)
    const later = calls.filter((call) =>
      call.href.includes('/item_summary/search')
    )
    assert.equal(later.length, 1)
    assert.equal(new URL(later[0].href).searchParams.get('category_ids'), null)
    assert.equal(new URL(later[0].href).searchParams.get('compatibility_filter'), null)
  })
})

test('missing eBay credentials return 503 and do not call eBay', async () => {
  const calls = []
  const searchParts = createEbayPartsSearch({
    env: {},
    fetchImpl: async (url) => {
      calls.push(String(url))
      return jsonResponse({ access_token: TOKEN, expires_in: 7200 })
    },
  })
  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    searchParts,
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(partsUrl(baseUrl))
    const body = await response.json()

    assert.equal(response.status, 503)
    assert.equal(body.error, 'eBay parts search is not configured.')
    assert.equal(JSON.stringify(body).includes(TOKEN), false)
    assert.deepEqual(calls, [])
  })
})

test('a rejected eBay token is a 503 and the error body is not returned', async () => {
  const { app } = appWithEbay({ tokenStatus: 401 })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(partsUrl(baseUrl))
    const text = await response.text()

    assert.equal(response.status, 503)
    assert.equal(text.includes(TOKEN), false)
    assert.equal(text.includes(APP_ID), false)
    assert.equal(text.includes(CERT_ID), false)
    assert.match(text, /not configured/)
  })
})

test('invalid parts searches are rejected before eBay is called', async () => {
  let calls = 0
  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    searchParts: async () => {
      calls += 1
      return []
    },
    partsRateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
  })

  await withServer(app, async (baseUrl) => {
    const send = (query) => fetch(partsUrl(baseUrl, query))

    assert.equal((await send({ part: '' })).status, 400)
    assert.equal((await send({ year: '1899' })).status, 400)
    assert.equal((await send({ make: 'A'.repeat(41) })).status, 400)
    assert.equal((await send({ part: '<script>' })).status, 400)
    assert.equal((await send({ trim: '<script>' })).status, 400)
    assert.equal((await send({ model: 'Accord EX' })).status, 200)
    assert.equal(calls, 1)
  })
})

test('parts search is rate limited per IP before another eBay call', async () => {
  let calls = 0
  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    searchParts: async () => {
      calls += 1
      return []
    },
    partsRateLimit: createPartsSearchLimiter({
      ipLimit: 2,
      ipWindowMs: 60_000,
      dailyLimit: 10,
      dailyWindowMs: 60_000,
    }),
  })

  await withServer(app, async (baseUrl) => {
    const send = () => fetch(partsUrl(baseUrl))

    assert.equal((await send()).status, 200)
    assert.equal((await send()).status, 200)
    const limited = await send()
    assert.equal(limited.status, 429)
    assert.ok(Number(limited.headers.get('retry-after')) > 0)
    assert.match(await limited.text(), /Too many parts searches/)
    assert.equal(calls, 2)
  })
})

test('an unset CORS allowlist still accepts the static site', async () => {
  const app = createApp({
    corsOrigins: [],
    searchParts: async () => [],
    partsRateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(partsUrl(baseUrl), {
      headers: { Origin: DEFAULT_CORS_ORIGIN },
    })
    assert.equal(response.status, 200)
    assert.equal(
      response.headers.get('access-control-allow-origin'),
      DEFAULT_CORS_ORIGIN
    )

    const preflight = await fetch(`${baseUrl}/api/parts-search`, {
      method: 'OPTIONS',
      headers: {
        Origin: DEFAULT_CORS_ORIGIN,
        'Access-Control-Request-Method': 'GET',
      },
    })
    assert.equal(preflight.status, 204)
    assert.equal(
      preflight.headers.get('access-control-allow-origin'),
      DEFAULT_CORS_ORIGIN
    )

    const blocked = await fetch(partsUrl(baseUrl), {
      headers: { Origin: 'https://evil.example' },
    })
    assert.equal(blocked.headers.get('access-control-allow-origin'), null)
  })
})

test('listing photos use the live eBay gallery image, then another photo or the largest thumbnail', () => {
  const primary = mapEbayItemSummaries({
    itemSummaries: [{
      title: 'Coilover kit',
      itemWebUrl: 'https://www.ebay.com/itm/1',
      price: { value: '10.00', currency: 'USD' },
      image: { imageUrl: 'https://i.ebayimg.com/images/g/primary/s-l225.jpg' },
      thumbnailImages: [
        { imageUrl: 'https://i.ebayimg.com/images/g/primary/s-l500.jpg' },
      ],
    }],
  })
  assert.equal(
    primary[0].imageUrl,
    'https://i.ebayimg.com/images/g/primary/s-l225.jpg'
  )

  const fallback = mapEbayItemSummaries({
    itemSummaries: [{
      title: 'Bushing set',
      itemWebUrl: 'https://www.ebay.com/itm/2',
      price: { value: '10.00', currency: 'USD' },
      image: { imageUrl: 'https://evil.example/blocked.jpg' },
      additionalImages: [
        { imageUrl: 'https://evil.example/extra.jpg' },
        { imageUrl: 'https://i.ebayimg.com/images/g/extra/s-l1600.jpg', width: 1600, height: 1600 },
      ],
      thumbnailImages: [
        { imageUrl: 'https://i.ebayimg.com/images/g/bush/s-l140.jpg' },
        { imageUrl: 'https://i.ebayimg.com/images/g/bush/s-l500.jpg' },
        'https://i.ebayimg.com/images/g/bush/s-l225.jpg',
      ],
    }],
  })
  assert.equal(
    fallback[0].imageUrl,
    'https://i.ebayimg.com/images/g/extra/s-l1600.jpg'
  )

  const thumbsOnly = mapEbayItemSummaries({
    itemSummaries: [{
      title: 'Control arm',
      itemWebUrl: 'https://www.ebay.com/itm/3',
      thumbnailImages: [
        { imageUrl: 'https://i.ebayimg.com/images/g/arm/s-l96.jpg' },
        { imageUrl: 'https://i.ebayimg.com/images/g/arm/s-l500.jpg' },
        { imageUrl: 'http://i.ebayimg.com/images/g/arm/s-l1600.jpg' },
      ],
    }],
  })
  assert.equal(
    thumbsOnly[0].imageUrl,
    'https://i.ebayimg.com/images/g/arm/s-l500.jpg'
  )

  const none = mapEbayItemSummaries({
    itemSummaries: [{
      title: 'Hardware',
      itemWebUrl: 'https://www.ebay.com/itm/4',
      image: { imageUrl: 'https://evil.example/none.jpg' },
      thumbnailImages: [{ imageUrl: 'not a url' }],
    }],
  })
  assert.equal(none[0].imageUrl, null)
})

test('mapEbayItemSummaries keeps at most 16 listings', () => {
  const items = mapEbayItemSummaries({
    itemSummaries: Array.from({ length: 20 }, (_, index) => ({
      title: `Rotor ${index}`,
      price: { value: '10.00', currency: 'USD' },
      itemWebUrl: `https://www.ebay.com/itm/${index}`,
    })),
  })

  assert.equal(items.length, 16)
  assert.equal(items[0].title, 'Rotor 0')
  assert.equal(items[15].itemWebUrl, 'https://www.ebay.com/itm/15')
})

test('incompatible listings are dropped and a failed check stays unverified', async () => {
  const { app } = appWithEbay({
    failCompatibility: false,
    compatibilityById: { 'v1|123|0': 'NOT_COMPATIBLE' },
    items: [
      listing,
      {
        title: 'Fits 2004 Honda Accord. Guaranteed.',
        itemId: 'not-an-id',
        itemWebUrl: 'https://www.ebay.com/itm/456',
        price: { value: '12.00', currency: 'USD' },
      },
    ],
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(partsUrl(baseUrl))
    const body = await response.json()

    assert.equal(response.status, 200)
    assert.equal(body.fitment.excluded, 1)
    assert.equal(body.items.length, 1)
    assert.equal(body.items[0].title, 'Fits 2004 Honda Accord. Guaranteed.')
    assert.equal(body.items[0].fitmentStatus, 'UNDETERMINED')
    assert.equal(body.items[0].fitmentSource, null)
    assert.equal(JSON.stringify(body).includes('not-an-id'), false)
  })
})

test('a compatibility error does not infer fitment from the title', async () => {
  const { app } = appWithEbay({
    failCompatibility: true,
    items: [
      {
        ...listing,
        title: 'Fits 2004 Honda Accord exactly',
      },
    ],
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(partsUrl(baseUrl))
    const text = await response.text()
    const body = JSON.parse(text)

    assert.equal(response.status, 200)
    assert.equal(body.items[0].fitmentStatus, 'UNDETERMINED')
    assert.equal(body.items[0].fitmentSource, null)
    assert.equal(text.includes(CERT_ID), false)
    assert.equal(text.includes(APP_ID), false)
    assert.equal(text.includes(TOKEN), false)
  })
})

test('cars outside the launch platforms search without a fitment call', async () => {
  const { app, calls } = appWithEbay()

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      partsUrl(baseUrl, { year: '2015', make: 'Ford', model: 'Mustang' })
    )
    const body = await response.json()
    const search = calls.find((call) => call.href.includes('/item_summary/search'))

    assert.equal(response.status, 200)
    assert.equal(body.fitment.launchPlatform, false)
    assert.equal(body.fitment.notice, 'Verified fitment coming later.')
    assert.equal(body.items[0].fitmentStatus, null)
    assert.equal(body.items[0].fitmentSource, null)
    assert.equal(new URL(search.href).searchParams.get('compatibility_filter'), null)
    assert.equal(
      calls.some((call) => call.href.includes('/check_compatibility')),
      false
    )
  })
})

test('a local trim is kept for search text when taxonomy is unavailable', async () => {
  const { app, calls } = appWithEbay()

  await withServer(app, async (baseUrl) => {
    const response = await fetch(partsUrl(baseUrl, { model: 'Accord EX' }))
    const body = await response.json()
    const search = calls.find((call) => call.href.includes('/item_summary/search'))
    const check = calls.find((call) => call.href.includes('/check_compatibility'))

    assert.equal(response.status, 200)
    assert.equal(body.vehicle.trim, 'EX')
    assert.equal(body.items[0].fitmentStatus, 'COMPATIBLE')
    assert.equal(
      new URL(search.href).searchParams.get('q'),
      '2004 Honda Accord EX front brake rotors'
    )
    assert.equal(
      new URL(search.href).searchParams.get('compatibility_filter'),
      'Year:2004;Make:Honda;Model:Accord'
    )
    assert.equal(new URL(search.href).searchParams.get('category_ids'), '6028')
    assert.deepEqual(JSON.parse(check.options.body).compatibilityProperties, [
      { name: 'Year', value: '2004' },
      { name: 'Make', value: 'Honda' },
      { name: 'Model', value: 'Accord' },
    ])
  })
})

test('an ambiguous Nissan Z does not call eBay fitment', async () => {
  const { app, calls } = appWithEbay()

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      partsUrl(baseUrl, { year: '2009', make: 'Nissan', model: 'Z' })
    )
    const body = await response.json()

    assert.equal(body.fitment.launchPlatform, true)
    assert.equal(body.fitment.notice, null)
    assert.equal(body.vehicle.resolved, false)
    assert.equal(body.items[0].fitmentStatus, 'UNDETERMINED')
    assert.equal(
      calls.some((call) => call.href.includes('/check_compatibility')),
      false
    )
    assert.equal(
      new URL(
        calls.find((call) => call.href.includes('/item_summary/search')).href
      ).searchParams.get('compatibility_filter'),
      null
    )
  })
})

test('compatibility checks are cached and capped', async () => {
  const items = Array.from({ length: 10 }, (_, index) => ({
    ...listing,
    itemId: `v1|${index + 1}|0`,
    title: `Rotor ${index}`,
    itemWebUrl: `https://www.ebay.com/itm/${index + 1}`,
  }))
  const { app, calls } = appWithEbay({
    items,
    compatibilityStatus: 'COMPATIBLE',
  })

  await withServer(app, async (baseUrl) => {
    const first = await fetch(partsUrl(baseUrl))
    const firstBody = await first.json()
    const firstChecks = calls.filter((call) =>
      call.href.includes('/check_compatibility')
    ).length

    assert.equal(first.status, 200)
    assert.equal(firstChecks, 8)
    assert.equal(
      firstBody.items.filter((entry) => entry.fitmentStatus === 'COMPATIBLE').length,
      8
    )
    assert.equal(
      firstBody.items.filter((entry) => entry.fitmentStatus === 'UNDETERMINED').length,
      2
    )

    const second = await fetch(partsUrl(baseUrl))
    const secondBody = await second.json()
    const secondChecks = calls.filter((call) =>
      call.href.includes('/check_compatibility')
    ).length
    assert.equal(second.status, 200)
    assert.equal(secondChecks, 10)
    assert.equal(
      secondBody.items.every((entry) => entry.fitmentStatus === 'COMPATIBLE'),
      true
    )
  })
})

test('a catalog engine and trim are sent with eBay property names', async () => {
  const { app, calls } = appWithEbay({
    taxonomy: {
      trims: ['EX', 'LX'],
      engines: [ACCORD_ENGINE],
    },
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      partsUrl(baseUrl, {
        trim: 'EX',
        bodyStyle: 'Sedan',
        engine: ACCORD_ENGINE.toLowerCase(),
      })
    )
    const body = await response.json()
    const search = calls.find((call) => call.href.includes('/item_summary/search'))
    const check = calls.find((call) => call.href.includes('/check_compatibility'))
    const values = calls.filter((call) =>
      call.href.includes('get_compatibility_property_values')
    )
    const trimValues = values.find((call) =>
      call.href.includes('compatibility_property=Trim')
    )

    assert.equal(response.status, 200)
    assert.equal(body.vehicle.engine, ACCORD_ENGINE)
    assert.equal(body.vehicle.trim, 'EX')
    assert.equal(body.items[0].fitmentStatus, 'COMPATIBLE')
    assert.equal(body.items[0].fitmentSource, 'ebay')
    assert.equal(trimValues.options.headers['X-EBAY-C-MARKETPLACE-ID'], 'EBAY_US')
    assert.match(trimValues.href, /category_id=33559/)
    assert.equal(new URL(search.href).searchParams.get('category_ids'), '6028')
    assert.match(new URL(trimValues.href).searchParams.get('filter'), /Year:2004,Make:Honda,Model:Accord/)
    assert.equal(
      new URL(search.href).searchParams.get('compatibility_filter'),
      `Year:2004;Make:Honda;Model:Accord;Trim:EX;Engine:${ACCORD_ENGINE}`
    )
    assert.deepEqual(JSON.parse(check.options.body).compatibilityProperties, [
      { name: 'Year', value: '2004' },
      { name: 'Make', value: 'Honda' },
      { name: 'Model', value: 'Accord' },
      { name: 'Trim', value: 'EX' },
      { name: 'Engine', value: ACCORD_ENGINE },
    ])
    assert.equal(JSON.stringify(body).includes(APP_ID), false)
    assert.equal(JSON.stringify(body).includes(CERT_ID), false)
    assert.equal(JSON.stringify(body).includes(TOKEN), false)
  })
})

test('an engine outside the eBay list is omitted and Year Make Model Trim are still checked', async () => {
  const { app, calls } = appWithEbay({
    taxonomy: {
      trims: ['EX'],
      engines: ['3.0L 2998CC V6 GAS SOHC Naturally Aspirated'],
    },
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      partsUrl(baseUrl, { trim: 'EX', engine: '2.4L I4' })
    )
    const body = await response.json()
    const check = calls.find((call) => call.href.includes('/check_compatibility'))

    assert.equal(response.status, 200)
    assert.equal(body.vehicle.resolved, true)
    assert.equal(body.vehicle.engine, null)
    assert.equal(body.items[0].fitmentStatus, 'COMPATIBLE')
    assert.deepEqual(JSON.parse(check.options.body).compatibilityProperties, [
      { name: 'Year', value: '2004' },
      { name: 'Make', value: 'Honda' },
      { name: 'Model', value: 'Accord' },
      { name: 'Trim', value: 'EX' },
    ])
  })
})

test('EX and Sedan map to the eBay trim string while search stays on 6028', async () => {
  const v6 = '3.0L 2997CC V6 GAS SOHC Naturally Aspirated'
  const { app, calls } = appWithEbay({
    taxonomy: {
      trims: [
        'DX Sedan 4-Door',
        'EX Coupe 2-Door',
        'EX Sedan 4-Door',
        'LX Coupe 2-Door',
        'LX Sedan 4-Door',
      ],
      engines: [ACCORD_ENGINE, v6],
    },
    compatibilityById: { 'v1|123|0': 'COMPATIBLE' },
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      partsUrl(baseUrl, {
        trim: 'EX',
        bodyStyle: 'Sedan',
        engine: ACCORD_ENGINE,
      })
    )
    const body = await response.json()
    const search = calls.find((call) => call.href.includes('/item_summary/search'))
    const check = calls.find((call) => call.href.includes('/check_compatibility'))
    const engineValues = calls.find((call) =>
      call.href.includes('compatibility_property=Engine')
    )

    assert.equal(response.status, 200)
    assert.equal(body.vehicle.trim, 'EX Sedan 4-Door')
    assert.equal(body.vehicle.engine, ACCORD_ENGINE)
    assert.equal(body.items[0].fitmentStatus, 'COMPATIBLE')
    assert.equal(new URL(search.href).searchParams.get('category_ids'), '6028')
    assert.match(engineValues.href, /category_id=33559/)
    assert.match(
      new URL(engineValues.href).searchParams.get('filter'),
      /Trim:EX Sedan 4-Door/
    )
    assert.equal(
      new URL(search.href).searchParams.get('compatibility_filter'),
      `Year:2004;Make:Honda;Model:Accord;Trim:EX Sedan 4-Door;Engine:${ACCORD_ENGINE}`
    )
    assert.deepEqual(JSON.parse(check.options.body).compatibilityProperties, [
      { name: 'Year', value: '2004' },
      { name: 'Make', value: 'Honda' },
      { name: 'Model', value: 'Accord' },
      { name: 'Trim', value: 'EX Sedan 4-Door' },
      { name: 'Engine', value: ACCORD_ENGINE },
    ])
  })
})

test('a disabled compatibility category falls back to Year, Make, and Model', async () => {
  const { app, calls } = appWithEbay({
    taxonomy: { disabled: true },
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      partsUrl(baseUrl, {
        trim: 'EX',
        bodyStyle: 'Sedan',
        engine: ACCORD_ENGINE,
      })
    )
    const text = await response.text()
    const body = JSON.parse(text)
    const check = calls.find((call) => call.href.includes('/check_compatibility'))
    const search = calls.find((call) => call.href.includes('/item_summary/search'))

    assert.equal(response.status, 200)
    assert.equal(body.vehicle.resolved, true)
    assert.equal(body.items[0].fitmentStatus, 'COMPATIBLE')
    assert.equal(body.items[0].fitmentSource, 'ebay')
    assert.equal(text.includes('62101'), false)
    assert.equal(text.includes('disabled for parts compatibility'), false)
    assert.equal(new URL(search.href).searchParams.get('category_ids'), '6028')
    assert.equal(
      new URL(search.href).searchParams.get('compatibility_filter'),
      'Year:2004;Make:Honda;Model:Accord'
    )
    assert.deepEqual(JSON.parse(check.options.body).compatibilityProperties, [
      { name: 'Year', value: '2004' },
      { name: 'Make', value: 'Honda' },
      { name: 'Model', value: 'Accord' },
    ])
  })
})

test('the taxonomy category can be overridden without changing search', async () => {
  let now = 1_000_000
  const ebay = ebayFetch({
    taxonomy: { trims: ['EX Sedan 4-Door'], engines: [ACCORD_ENGINE] },
  })
  const searchParts = createEbayPartsSearch({
    fetchImpl: ebay.fetchImpl,
    env: {
      EBAY_APP_ID: APP_ID,
      EBAY_CERT_ID: CERT_ID,
      EBAY_COMPATIBILITY_CATEGORY_ID: '33564',
    },
    now: () => now,
  })
  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    searchParts,
    partsRateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      partsUrl(baseUrl, { trim: 'EX Sedan 4-Door', engine: ACCORD_ENGINE })
    )
    const search = ebay.calls.find((call) => call.href.includes('/item_summary/search'))
    const values = ebay.calls.find((call) =>
      call.href.includes('get_compatibility_property_values')
    )

    assert.equal(response.status, 200)
    assert.equal(new URL(search.href).searchParams.get('category_ids'), '6028')
    assert.match(values.href, /category_id=33564/)
    assert.equal(now > 0, true)
  })
})

test('fitment options come from the taxonomy API and stay cached', async () => {
  const ebay = ebayFetch({
    taxonomy: {
      trims: ['EX', 'EX Sedan'],
      engines: [ACCORD_ENGINE],
      motorsOnly: true,
    },
  })
  const fitmentOptions = createFitmentOptions({
    fetchImpl: ebay.fetchImpl,
    env: { EBAY_APP_ID: APP_ID, EBAY_CERT_ID: CERT_ID },
  })
  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    searchParts: async () => [],
    partsRateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
    fitmentOptions,
    fitmentOptionsLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
  })

  await withServer(app, async (baseUrl) => {
    const first = await fetch(
      `${baseUrl}/api/fitment-options?year=2004&make=Honda&model=Accord&trim=EX`
    )
    const body = await first.json()
    const text = JSON.stringify(body)

    assert.equal(first.status, 200)
    assert.equal(body.source, 'ebay')
    assert.match(
      ebay.calls.find((call) => call.href.includes('get_compatibility_property_values')).href,
      /category_id=33559/
    )
    assert.deepEqual(body.trims, ['EX', 'EX Sedan'])
    assert.deepEqual(body.engines, [ACCORD_ENGINE])
    assert.equal(text.includes(APP_ID), false)
    assert.equal(text.includes(CERT_ID), false)
    assert.equal(text.includes(TOKEN), false)
    assert.equal(
      ebay.calls.some((call) => call.href.includes('/category_tree/100/')),
      true
    )

    const before = ebay.calls.filter((call) =>
      call.href.includes('get_compatibility_property_values')
    ).length
    const second = await fetch(
      `${baseUrl}/api/fitment-options?year=2004&make=Honda&model=Accord&trim=EX`
    )
    assert.equal(second.status, 200)
    assert.equal(
      ebay.calls.filter((call) =>
        call.href.includes('get_compatibility_property_values')
      ).length,
      before
    )

    const outside = await fetch(
      `${baseUrl}/api/fitment-options?year=2015&make=Ford&model=Mustang`
    )
    const outsideBody = await outside.json()
    assert.equal(outside.status, 200)
    assert.equal(outsideBody.launchPlatform, false)
    assert.deepEqual(outsideBody.trims, [])
  })
})

test('fitment options without credentials do not call eBay', async () => {
  const calls = []
  const app = createApp({
    corsOrigins: [ALLOWED_ORIGIN],
    searchParts: async () => [],
    partsRateLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
    fitmentOptions: createFitmentOptions({
      env: {},
      fetchImpl: async (url) => {
        calls.push(String(url))
        return jsonResponse({ access_token: TOKEN, expires_in: 7200 })
      },
    }),
    fitmentOptionsLimit: () => ({ allowed: true, retryAfterSeconds: 0 }),
  })

  await withServer(app, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}/api/fitment-options?year=2004&make=Honda&model=Accord`
    )
    const text = await response.text()

    assert.equal(response.status, 503)
    assert.match(text, /not configured/)
    assert.equal(text.includes(TOKEN), false)
    assert.deepEqual(calls, [])
  })
})

test('saved garage car prefers the newest complete build', () => {
  assert.equal(savedGarageCar(null), null)
  assert.deepEqual(
    savedGarageCar([
      {
        year: '1999',
        make: 'Mazda',
        model: 'Miata',
        createdAt: '2020-01-01T00:00:00.000Z',
      },
      {
        year: '',
        make: 'Ford',
        model: 'Mustang',
        createdAt: '2024-01-01T00:00:00.000Z',
      },
      {
        year: 2004,
        make: ' Honda ',
        model: 'Accord',
        created_at: '2024-06-01T00:00:00.000Z',
      },
    ]),
    {
      year: '2004',
      make: 'Honda',
      model: 'Accord',
      trim: '',
      bodyStyle: '',
      engine: '',
    }
  )
  assert.equal(
    savedGarageCar([
      {
        year: '2004',
        make: 'Honda',
        model: 'Accord',
        trim: 'EX',
        body_style: 'Sedan',
        engine: '2.4L I4',
        created_at: '2024-06-01T00:00:00.000Z',
      },
    ]).engine,
    '2.4L I4'
  )
})
