// eBay Buy Browse API client for parts search.
// Never log, return, or persist application keys or access tokens.

import {
  PartsSearchError,
  createEbayAccessToken,
  discardBody,
  partsUnavailable,
} from './ebayAuth.js'
import { annotateFitment } from './fitment/annotate.js'
import {
  createCheckBudget,
  createCompatibilityCache,
  createSemaFitmentProvider,
} from './fitment/providers.js'
import { createTaxonomyCatalog } from './fitment/taxonomy.js'
import {
  compatibilityPropertyList,
  confirmFitmentSelection,
  ebayCompatibilityFilter,
  normalizeVehicle,
  partsKeyword,
} from './fitment/vehicles.js'

const EBAY_BROWSE_SEARCH_URL =
  'https://api.ebay.com/buy/browse/v1/item_summary/search'
const EBAY_MARKETPLACE_ID = 'EBAY_US'
// eBay Motors > Parts & Accessories. compatibility_filter is sent on this
// category for a resolved launch-platform vehicle. Trim and Engine are
// included only when they match eBay's taxonomy strings. A free-text part
// still does not choose a leaf category. If eBay rejects the filter or the
// category, search falls back to keywords and fitment comes only from
// check_compatibility.
export const EBAY_PARTS_CATEGORY_ID = '6028'
export const PARTS_RESULT_LIMIT = 16
export const COMPATIBILITY_CHECKS_PER_SEARCH = 8
export const COMPATIBILITY_CHECKS_PER_DAY = 2000
const TOKEN_REFRESH_SKEW_MS = 120 * 1000

export { PartsSearchError } from './ebayAuth.js'

function cleanLabel(value, maxLength) {
  if (typeof value !== 'string') return null

  let text = ''
  for (const char of value) {
    const code = char.charCodeAt(0)
    if (code > 31 && code !== 127) text += char
  }

  text = text.trim()
  if (!text) return null
  return text.slice(0, maxLength)
}

function cleanPrice(value) {
  const text = typeof value === 'number' ? String(value) : value
  if (typeof text !== 'string') return null
  const trimmed = text.trim()
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(trimmed)) return null
  return trimmed
}

function cleanCurrency(value) {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) return null
  return value
}

function httpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2000) return null

  let url
  try {
    url = new URL(value)
  } catch {
    return null
  }

  if (url.protocol !== 'https:' || url.username || url.password) return null
  return url
}

export function ebayItemUrl(value) {
  const url = httpsUrl(value)
  if (!url) return null

  const host = url.hostname.toLowerCase()
  if (host !== 'www.ebay.com' && host !== 'ebay.com') return null
  return url.href
}

export function ebayImageUrl(value) {
  const url = httpsUrl(value)
  if (!url) return null

  const host = url.hostname.toLowerCase()
  const allowed =
    host === 'ebayimg.com' ||
    host.endsWith('.ebayimg.com') ||
    host === 'ebaystatic.com' ||
    host.endsWith('.ebaystatic.com')

  return allowed ? url.href : null
}

function shippingLabel(options) {
  const option = Array.isArray(options) ? options[0] : null
  if (!option || typeof option !== 'object') return null

  const cost = option.shippingCost
  const amount = cost == null ? NaN : Number(cost.value)
  const type =
    typeof option.shippingCostType === 'string'
      ? option.shippingCostType.toUpperCase()
      : ''

  if (type === 'FREE' || (Number.isFinite(amount) && amount === 0)) {
    return 'Free shipping'
  }

  if (type === 'CALCULATED') {
    return 'Calculated shipping'
  }

  const value = cleanPrice(cost?.value)
  const currency = cleanCurrency(cost?.currency)
  if (!value || !currency) return null
  return `${value} ${currency} shipping`
}

function imageRecord(image) {
  if (typeof image === 'string') return { imageUrl: image }
  if (!image || typeof image !== 'object') return null
  return image
}

function imagePixelScore(href, image) {
  const width = Number(image?.width)
  const height = Number(image?.height)
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
    return width * height
  }

  const sized = String(href).match(/s-l(\d+)/i)
  if (sized) {
    const edge = Number(sized[1])
    return edge * edge
  }

  return 1
}

// Browse API item summaries put the gallery photo on image.imageUrl.
// Some listings only fill thumbnailImages or additionalImages.
export function listingImageUrl(summary) {
  if (!summary || typeof summary !== 'object') return null

  const primary = ebayImageUrl(imageRecord(summary.image)?.imageUrl)
  if (primary) return primary

  let bestHref = null
  let bestScore = -1
  const pools = [summary.additionalImages, summary.thumbnailImages]

  for (const pool of pools) {
    if (!Array.isArray(pool)) continue

    for (const entry of pool) {
      const image = imageRecord(entry)
      const href = ebayImageUrl(image?.imageUrl)
      if (!href) continue

      const score = imagePixelScore(href, image)
      if (score > bestScore) {
        bestHref = href
        bestScore = score
      }
    }
  }

  return bestHref
}

export function mapEbayItem(summary) {
  if (!summary || typeof summary !== 'object') return null

  const title = cleanLabel(summary.title, 180)
  const itemWebUrl = ebayItemUrl(summary.itemWebUrl)
  if (!title || !itemWebUrl) return null

  const priceValue = cleanPrice(summary.price?.value)
  const currency = cleanCurrency(summary.price?.currency)

  return {
    title,
    price: priceValue && currency ? { value: priceValue, currency } : null,
    condition: cleanLabel(summary.condition, 40),
    imageUrl: listingImageUrl(summary),
    itemWebUrl,
    seller: cleanLabel(summary.seller?.username, 80),
    shipping: shippingLabel(summary.shippingOptions),
  }
}

export function mapEbayItemSummaries(payload) {
  const summaries = Array.isArray(payload?.itemSummaries)
    ? payload.itemSummaries
    : []
  const items = []

  for (const summary of summaries) {
    if (items.length >= PARTS_RESULT_LIMIT) break
    const item = mapEbayItem(summary)
    if (item) items.push(item)
  }

  return items
}

function cleanItemId(value) {
  if (typeof value !== 'string') return null
  const id = value.trim()
  return /^v1\|\d+\|\d+$/.test(id) ? id : null
}

function compatibilityMatch(value) {
  return value === 'EXACT' || value === 'POSSIBLE' ? value : null
}

async function readSearchRows(response) {
  if (!response) throw partsUnavailable()

  if (response.status === 429) {
    await discardBody(response)
    throw new PartsSearchError(
      'eBay parts search is temporarily unavailable.',
      503
    )
  }

  if (!response.ok) {
    await discardBody(response)
    throw partsUnavailable()
  }

  let payload
  try {
    payload = await response.json()
  } catch (error) {
    if (error instanceof PartsSearchError) throw error
    throw partsUnavailable()
  }

  const summaries = Array.isArray(payload?.itemSummaries)
    ? payload.itemSummaries
    : []
  const rows = []

  for (const summary of summaries) {
    if (rows.length >= PARTS_RESULT_LIMIT) break
    const item = mapEbayItem(summary)
    if (!item) continue
    rows.push({
      item,
      itemId: cleanItemId(summary?.itemId),
      // Ordering hint only. EXACT is not treated as verified fitment.
      compatibilityMatch: compatibilityMatch(summary?.compatibilityMatch),
    })
  }

  return rows
}

export function createEbayPartsSearch({
  fetchImpl = globalThis.fetch,
  env = process.env,
  now = () => Date.now(),
  tokenSkewMs = TOKEN_REFRESH_SKEW_MS,
} = {}) {
  let categoryScoped = true
  const accessToken = createEbayAccessToken({ fetchImpl, env, now, tokenSkewMs })
  const taxonomy = createTaxonomyCatalog({ fetchImpl, now, env })
  const cache = createCompatibilityCache({ now })
  const budget = createCheckBudget({
    now,
    perSearch: COMPATIBILITY_CHECKS_PER_SEARCH,
    perDay: COMPATIBILITY_CHECKS_PER_DAY,
  })
  const sema = createSemaFitmentProvider({ env })

  async function browse(token, params) {
    const url = new URL(EBAY_BROWSE_SEARCH_URL)

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value)
    }

    try {
      return await fetchImpl(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-EBAY-C-MARKETPLACE-ID': EBAY_MARKETPLACE_ID,
        },
      })
    } catch {
      throw partsUnavailable()
    }
  }

  async function checkCompatibility(token, itemId, vehicle) {
    const url = `https://api.ebay.com/buy/browse/v1/item/${encodeURIComponent(itemId)}/check_compatibility`
    const compatibilityProperties = compatibilityPropertyList(vehicle)
    if (!compatibilityProperties) {
      return { status: 'UNDETERMINED', failed: true, cacheable: false }
    }

    let response
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-EBAY-C-MARKETPLACE-ID': EBAY_MARKETPLACE_ID,
        },
        body: JSON.stringify({ compatibilityProperties }),
      })
    } catch {
      return { status: 'UNDETERMINED', failed: true, cacheable: false }
    }

    if (!response?.ok) {
      await discardBody(response)
      return { status: 'UNDETERMINED', failed: true, cacheable: false }
    }

    try {
      const payload = await response.json()
      const status = payload?.compatibilityStatus
      if (
        status === 'COMPATIBLE' ||
        status === 'NOT_COMPATIBLE' ||
        status === 'UNDETERMINED'
      ) {
        return { status, failed: false, cacheable: true }
      }
    } catch {
      return { status: 'UNDETERMINED', failed: true, cacheable: false }
    }

    return { status: 'UNDETERMINED', failed: false, cacheable: true }
  }

  async function searchListings(token, q, filter) {
    const baseParams = {
      q,
      limit: String(PARTS_RESULT_LIMIT),
    }

    if (categoryScoped) {
      const scopedParams = {
        ...baseParams,
        category_ids: EBAY_PARTS_CATEGORY_ID,
      }
      if (filter) scopedParams.compatibility_filter = filter

      const scoped = await browse(token, scopedParams)
      if (scoped?.status === 400 && filter) {
        await discardBody(scoped)
        const categoryOnly = await browse(token, {
          ...baseParams,
          category_ids: EBAY_PARTS_CATEGORY_ID,
        })
        if (categoryOnly?.status !== 400) return readSearchRows(categoryOnly)
        categoryScoped = false
        await discardBody(categoryOnly)
      } else if (scoped?.status === 400) {
        categoryScoped = false
        await discardBody(scoped)
      } else {
        return readSearchRows(scoped)
      }
    }

    return readSearchRows(await browse(token, baseParams))
  }

  return async function searchParts(query) {
    const normalized = normalizeVehicle(query)
    const token = await accessToken()
    let vehicle = normalized
    if (normalized.launchPlatform && normalized.resolved) {
      const         catalog = await taxonomy.vehicleCatalog(token, {
          year: normalized.year,
          make: normalized.make,
          model: normalized.model,
          trim: normalized.trim || '',
          bodyStyle: normalized.bodyStyle || '',
        })
      vehicle = confirmFitmentSelection(normalized, catalog)
    }
    const filter = ebayCompatibilityFilter(vehicle)
    const rows = await searchListings(token, partsKeyword(query, vehicle), filter)

    return annotateFitment({
      vehicle,
      rows,
      part: query?.part || '',
      cache,
      budget,
      providers: [sema],
      checkCompatibility: ({ vehicle: fitmentVehicle, itemId }) =>
        checkCompatibility(token, itemId, fitmentVehicle),
    })
  }
}

let defaultSearch = null

export function searchEbayParts(query) {
  if (!defaultSearch) {
    defaultSearch = createEbayPartsSearch()
  }

  return defaultSearch(query)
}
