export const GUEST_ADVICE_LIMIT = 5
export const GUEST_USES_KEY = 'pwbiGuestAdviceUses'

export function guestLimitMessage() {
  return `You've used your ${GUEST_ADVICE_LIMIT} free builds. Create a free account or log in to keep building.`
}

export function guestUsesLeft(storage) {
  try {
    const used = Number(storage.getItem(GUEST_USES_KEY)) || 0
    return GUEST_ADVICE_LIMIT - used
  } catch {
    return GUEST_ADVICE_LIMIT
  }
}

export function countGuestUse(storage) {
  try {
    const used = Number(storage.getItem(GUEST_USES_KEY)) || 0
    storage.setItem(GUEST_USES_KEY, String(used + 1))
  } catch {
    // Storage blocked: skip counting rather than block the visitor.
  }
}

export function createGuestLimiter({ limit, maxKeys = 10000 }) {
  const counts = new Map()

  return function consume(key) {
    const id = typeof key === 'string' && key ? key : 'unknown'
    const used = counts.get(id) || 0

    if (used >= limit) {
      return { allowed: false, remaining: 0 }
    }

    if (!counts.has(id) && counts.size >= maxKeys) {
      return { allowed: false, remaining: 0 }
    }

    counts.set(id, used + 1)
    return { allowed: true, remaining: limit - used - 1 }
  }
}
