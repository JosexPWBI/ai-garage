// eBay application token. Credentials stay in the environment and are never logged.

const EBAY_TOKEN_URL = 'https://api.ebay.com/identity/v1/oauth2/token'
const EBAY_SCOPE = 'https://api.ebay.com/oauth/api_scope'
const TOKEN_REFRESH_SKEW_MS = 120 * 1000

export class PartsSearchError extends Error {
  constructor(message, statusCode) {
    super(message)
    this.name = 'PartsSearchError'
    this.statusCode = statusCode
  }
}

export function partsNotConfigured() {
  return new PartsSearchError('eBay parts search is not configured.', 503)
}

export function partsUnavailable() {
  return new PartsSearchError(
    'eBay parts search is temporarily unavailable.',
    502
  )
}

export async function discardBody(response) {
  if (!response) return

  try {
    if (typeof response.arrayBuffer === 'function') {
      await response.arrayBuffer()
      return
    }

    if (typeof response.text === 'function') {
      await response.text()
    }
  } catch {
    // Error bodies can echo request details. They are never logged.
  }
}

export function createEbayAccessToken({
  fetchImpl = globalThis.fetch,
  env = process.env,
  now = () => Date.now(),
  tokenSkewMs = TOKEN_REFRESH_SKEW_MS,
} = {}) {
  let cachedToken = null

  return async function accessToken() {
    const timestamp = now()

    if (cachedToken && timestamp < cachedToken.expiresAt - tokenSkewMs) {
      return cachedToken.token
    }

    const appId = typeof env.EBAY_APP_ID === 'string' ? env.EBAY_APP_ID.trim() : ''
    const certId =
      typeof env.EBAY_CERT_ID === 'string' ? env.EBAY_CERT_ID.trim() : ''

    if (!appId || !certId) {
      throw partsNotConfigured()
    }

    let response
    try {
      response = await fetchImpl(EBAY_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${appId}:${certId}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          scope: EBAY_SCOPE,
        }),
      })
    } catch {
      throw partsUnavailable()
    }

    if (!response?.ok) {
      const status = response?.status
      await discardBody(response)
      if (status === 401 || status === 403) throw partsNotConfigured()
      throw partsUnavailable()
    }

    let payload
    try {
      payload = await response.json()
    } catch {
      throw partsUnavailable()
    }

    const token = payload?.access_token
    const expiresIn = Number(payload?.expires_in)
    if (
      typeof token !== 'string' ||
      token.length < 8 ||
      !Number.isFinite(expiresIn) ||
      expiresIn <= 0
    ) {
      throw partsUnavailable()
    }

    cachedToken = {
      token,
      expiresAt: timestamp + expiresIn * 1000,
    }
    return token
  }
}
