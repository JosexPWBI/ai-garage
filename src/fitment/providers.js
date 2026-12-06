// Pluggable fitment providers.
//
// A provider is { id, isEnabled(), checkItem({ vehicle, itemId, part }) }.
// checkItem resolves to { status, source } or null when the provider declines.
// status is COMPATIBLE, NOT_COMPATIBLE, or UNDETERMINED.
//
// eBay is the only provider that can badge or drop a listing. The SEMA Data
// API v2 (ACES/PIES) provider is a stub: it stays disabled unless SEMA_API_KEY
// is set, and it never calls the network. Trusting a SEMA status requires a
// later change in selectFitment, in the same change that adds the real client.

export function classifyCompatibility(status) {
  if (
    status === 'COMPATIBLE' ||
    status === 'NOT_COMPATIBLE' ||
    status === 'UNDETERMINED'
  ) {
    return status
  }

  return 'UNDETERMINED'
}

export function selectFitment(results) {
  const list = Array.isArray(results) ? results : []

  for (const result of list) {
    if (!result || result.source !== 'ebay') continue
    if (result.failed) return { status: 'UNDETERMINED', source: 'ebay' }

    const status = classifyCompatibility(result.status)
    if (status === 'COMPATIBLE' || status === 'NOT_COMPATIBLE') {
      return { status, source: 'ebay' }
    }
  }

  return { status: 'UNDETERMINED', source: 'ebay' }
}

export function createSemaFitmentProvider({ env = {} } = {}) {
  return {
    id: 'sema',
    isEnabled() {
      const key =
        typeof env.SEMA_API_KEY === 'string' ? env.SEMA_API_KEY.trim() : ''
      return key.length > 0
    },
    async checkItem() {
      if (!this.isEnabled()) return null
      // Stub only. Do not call the SEMA Data API.
      return { status: 'UNDETERMINED', source: 'sema' }
    },
  }
}

export function createCompatibilityCache({
  max = 400,
  ttlMs = 6 * 60 * 60 * 1000,
  now = () => Date.now(),
} = {}) {
  const entries = new Map()

  return {
    get(key) {
      const hit = entries.get(key)
      if (!hit) return undefined
      if (now() >= hit.expiresAt) {
        entries.delete(key)
        return undefined
      }

      entries.delete(key)
      entries.set(key, hit)
      return hit.value
    },
    set(key, value) {
      if (entries.has(key)) entries.delete(key)
      entries.set(key, { value, expiresAt: now() + ttlMs })
      while (entries.size > max) {
        const oldest = entries.keys().next().value
        entries.delete(oldest)
      }
    },
  }
}

export function compatibilityCacheKey(vehicle, itemId) {
  return [
    itemId,
    vehicle?.year || '',
    vehicle?.make || '',
    vehicle?.model || '',
    vehicle?.trim || '',
    vehicle?.engine || '',
    vehicle?.bodyProperty ? vehicle.bodyStyle || '' : '',
  ].join('\u0000')
}

export function createCheckBudget({
  perSearch = 8,
  perDay = 2000,
  dayMs = 24 * 60 * 60 * 1000,
  now = () => Date.now(),
} = {}) {
  let windowStart = now()
  let dayCount = 0

  return {
    beginSearch() {
      const timestamp = now()
      if (timestamp - windowStart >= dayMs) {
        windowStart = timestamp
        dayCount = 0
      }

      let searchCount = 0
      return {
        tryTake() {
          if (searchCount >= perSearch || dayCount >= perDay) return false
          searchCount += 1
          dayCount += 1
          return true
        },
      }
    },
  }
}
