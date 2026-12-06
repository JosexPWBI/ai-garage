// eBay Taxonomy compatibility values.
// Parts search stays on category 6028. That parent category is disabled for
// parts compatibility (errorId 62101), so these lookups use a
// compatibility-enabled category. 33559 is the default; 33564 also works.
// Set EBAY_COMPATIBILITY_CATEGORY_ID to override it.
// Marketplace EBAY_US selects the category tree. The Motors US tree is used
// when the default US tree does not publish compatibility for the category.
// Responses are cached. Tokens and error bodies are never logged.

import { discardBody } from '../ebayAuth.js'
import { matchCatalogTrim } from './vehicles.js'

const TAXONOMY_ORIGIN = 'https://api.ebay.com/commerce/taxonomy/v1'
export const DEFAULT_TAXONOMY_CATEGORY_ID = '33559'
export const EBAY_US_MARKETPLACE_ID = 'EBAY_US'

export function taxonomyCategoryId(env = {}) {
  const raw =
    typeof env?.EBAY_COMPATIBILITY_CATEGORY_ID === 'string'
      ? env.EBAY_COMPATIBILITY_CATEGORY_ID.trim()
      : ''
  return /^\d{3,12}$/.test(raw) ? raw : DEFAULT_TAXONOMY_CATEGORY_ID
}
// Documented category tree for eBay Motors US. Not the default EBAY_US tree.
const EBAY_MOTORS_US_TREE_ID = '100'
const VALUE_LIMIT = 100
const SUCCESS_TTL_MS = 24 * 60 * 60 * 1000
const FAILURE_TTL_MS = 2 * 60 * 1000

function cleanCatalogValue(value) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/\s+/g, ' ').trim()
  if (!text || text.length > 160) return ''
  for (const char of text) {
    const code = char.charCodeAt(0)
    if (code <= 31 || code === 127) return ''
  }
  return text
}

function propertyName(properties, expected) {
  const target = expected.toLowerCase()
  const match = properties.find(
    (entry) => String(entry?.name || '').toLowerCase() === target
  )
  return typeof match?.name === 'string' ? match.name : null
}

function bodyPropertyName(properties) {
  const match = properties.find((entry) =>
    /^(body|body style|bodystyle)$/i.test(String(entry?.name || ''))
  )
  return typeof match?.name === 'string' ? match.name : null
}

export function taxonomyFilter(pairs) {
  return pairs
    .filter(([, value]) => typeof value === 'string' && value)
    .map(([name, value]) => {
      const escaped = value.replace(/\\/g, '\\\\').replace(/,/g, '\\,')
      return `${name}:${escaped}`
    })
    .join(',')
}

function createTtlCache({ now }) {
  const entries = new Map()

  return {
    get(key) {
      const hit = entries.get(key)
      if (!hit) return undefined
      if (now() >= hit.expiresAt) {
        entries.delete(key)
        return undefined
      }
      return hit.value
    },
    set(key, value, ttlMs) {
      entries.set(key, { value, expiresAt: now() + ttlMs })
    },
  }
}

export function createTaxonomyCatalog({
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  env = process.env,
  categoryId = taxonomyCategoryId(env),
  marketplaceId = EBAY_US_MARKETPLACE_ID,
} = {}) {
  const cache = createTtlCache({ now })

  async function getJson(token, url) {
    let response
    try {
      response = await fetchImpl(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-EBAY-C-MARKETPLACE-ID': marketplaceId,
        },
      })
    } catch {
      return null
    }

    if (!response?.ok) {
      await discardBody(response)
      return null
    }

    try {
      return await response.json()
    } catch {
      return null
    }
  }

  async function defaultTreeId(token) {
    const key = `tree:${marketplaceId}`
    const cached = cache.get(key)
    if (cached !== undefined) return cached

    const url = new URL(`${TAXONOMY_ORIGIN}/get_default_category_tree_id`)
    url.searchParams.set('marketplace_id', marketplaceId)
    const payload = await getJson(token, url)
    const treeId = payload?.categoryTreeId
    const value = typeof treeId === 'string' && /^\d{1,6}$/.test(treeId) ? treeId : null
    cache.set(key, value, value ? SUCCESS_TTL_MS : FAILURE_TTL_MS)
    return value
  }

  async function fetchProperties(token, treeId) {
    const url = new URL(
      `${TAXONOMY_ORIGIN}/category_tree/${encodeURIComponent(treeId)}/get_compatibility_properties`
    )
    url.searchParams.set('category_id', categoryId)
    const payload = await getJson(token, url)
    const rows = payload?.compatibilityProperties
    if (!Array.isArray(rows) || rows.length === 0) return null

    const names = {
      year: propertyName(rows, 'Year'),
      make: propertyName(rows, 'Make'),
      model: propertyName(rows, 'Model'),
      trim: propertyName(rows, 'Trim'),
      engine: propertyName(rows, 'Engine'),
      body: bodyPropertyName(rows),
    }
    if (!names.year || !names.make || !names.model) return null
    return { treeId, names }
  }

  async function propertiesFor(token) {
    const key = `properties:${marketplaceId}:${categoryId}`
    const cached = cache.get(key)
    if (cached !== undefined) return cached

    const primary = await defaultTreeId(token)
    let resolved = primary ? await fetchProperties(token, primary) : null
    if (!resolved && primary !== EBAY_MOTORS_US_TREE_ID) {
      resolved = await fetchProperties(token, EBAY_MOTORS_US_TREE_ID)
    }

    cache.set(key, resolved, resolved ? SUCCESS_TTL_MS : FAILURE_TTL_MS)
    return resolved
  }

  async function propertyValues(token, treeId, property, filter) {
    const key = ['values', treeId, categoryId, property, filter].join('\u0000')
    const cached = cache.get(key)
    if (cached !== undefined) return cached

    const url = new URL(
      `${TAXONOMY_ORIGIN}/category_tree/${encodeURIComponent(treeId)}/get_compatibility_property_values`
    )
    url.searchParams.set('category_id', categoryId)
    url.searchParams.set('compatibility_property', property)
    if (filter) url.searchParams.set('filter', filter)

    const payload = await getJson(token, url)
    const rows = payload?.compatibilityPropertyValues
    if (!Array.isArray(rows)) {
      cache.set(key, null, FAILURE_TTL_MS)
      return null
    }

    const values = []
    const seen = new Set()
    for (const row of rows) {
      const value = cleanCatalogValue(row?.value)
      if (!value || seen.has(value)) continue
      seen.add(value)
      values.push(value)
      if (values.length >= VALUE_LIMIT) break
    }

    cache.set(key, values, SUCCESS_TTL_MS)
    return values
  }

  return {
    async vehicleCatalog(token, { year, make, model, trim = '', bodyStyle = '' } = {}) {
      if (!token || !year || !make || !model) return null

      const properties = await propertiesFor(token)
      if (!properties?.names) return null

      const { names, treeId } = properties
      const base = [
        [names.year, year],
        [names.make, make],
        [names.model, model],
      ]
      const trims = names.trim
        ? await propertyValues(token, treeId, names.trim, taxonomyFilter(base))
        : []
      if (names.trim && !trims) return null

      const engineFilter = [...base]
      const resolvedTrim = matchCatalogTrim(trims || [], trim, bodyStyle)
      if (names.trim && resolvedTrim) engineFilter.push([names.trim, resolvedTrim])

      const engines = names.engine
        ? await propertyValues(
            token,
            treeId,
            names.engine,
            taxonomyFilter(engineFilter)
          )
        : []
      if (names.engine && !engines) return null

      let bodyStyles = null
      if (names.body) {
        bodyStyles = await propertyValues(
          token,
          treeId,
          names.body,
          taxonomyFilter(base)
        )
      }

      return {
        trims: trims || [],
        engines: engines || [],
        bodyStyles,
        names,
      }
    },
  }
}
