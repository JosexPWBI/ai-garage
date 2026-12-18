export const DEFAULT_GARAGE_3D_OWNER_EMAILS = [
  'jose@projectwebuiltit.com',
  'projectwebuiltit@gmail.com',
]

export const GARAGE_3D_HASH = '3d-garage'
export const GARAGE_3D_STORAGE_KEY = 'pwbiGarage3dView'

const REQUEST_KEYS = new Set([
  '3d',
  '3d-garage',
  'garage-3d',
  'garage3d',
  'viewer',
  'vehicle-viewer',
])

// Supabase puts recovery tokens in the hash. Those fragments are not the viewer.
const AUTH_HASH = /type=recovery|access_token=|error_description=/i

export function parseGarage3dOwnerEmails(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return [...DEFAULT_GARAGE_3D_OWNER_EMAILS]
  }

  const emails = []
  const seen = new Set()

  for (const part of value.split(',')) {
    const email = part.trim().toLowerCase()
    if (!email || !email.includes('@') || seen.has(email)) continue
    seen.add(email)
    emails.push(email)
  }

  return emails.length > 0 ? emails : [...DEFAULT_GARAGE_3D_OWNER_EMAILS]
}

// Owner access is the allowlisted email or app_metadata.role === 'owner'.
// user_metadata is user-editable, so a role there never grants access.
export function isGarage3dOwner(user, ownerEmails = DEFAULT_GARAGE_3D_OWNER_EMAILS) {
  if (!user || typeof user !== 'object') return false

  const appRole =
    user.app_metadata && typeof user.app_metadata === 'object'
      ? user.app_metadata.role
      : undefined

  if (appRole === 'owner') return true

  const email = typeof user.email === 'string' ? user.email.trim().toLowerCase() : ''
  if (!email) return false

  const allowed = (ownerEmails?.length ? ownerEmails : DEFAULT_GARAGE_3D_OWNER_EMAILS)
    .map((item) => String(item).trim().toLowerCase())
    .filter(Boolean)

  return allowed.includes(email)
}

export function resolveGarage3dView({ user, requested, ownerEmails } = {}) {
  const owner = isGarage3dOwner(user, ownerEmails)
  if (!requested) return owner ? 'available' : 'locked'
  return owner ? 'viewer' : 'construction'
}

export function garage3dRequestedFromLocation(location) {
  if (!location) return false

  const hash = String(location.hash || '')
  if (AUTH_HASH.test(hash)) return false

  const hashKey = hash.replace(/^#/, '').split('&')[0].split('?')[0].trim().toLowerCase()
  if (REQUEST_KEYS.has(hashKey)) return true

  let params
  try {
    params = new URLSearchParams(String(location.search || ''))
  } catch {
    return false
  }

  const view = `${params.get('view') || params.get('garage') || ''}`.trim().toLowerCase()
  return REQUEST_KEYS.has(view)
}

export function garage3dSavedOpen(storage) {
  if (!storage || typeof storage.getItem !== 'function') return false

  try {
    return storage.getItem(GARAGE_3D_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function garage3dOpenTarget(href) {
  const url = new URL(href, 'http://localhost')
  url.hash = GARAGE_3D_HASH
  return `${url.pathname}${url.search}${url.hash}`
}

export function garage3dClosedTarget(href) {
  const url = new URL(href, 'http://localhost')
  if (AUTH_HASH.test(url.hash)) return null

  let changed = false
  const hashKey = url.hash.replace(/^#/, '').split('&')[0].split('?')[0].trim().toLowerCase()

  if (REQUEST_KEYS.has(hashKey)) {
    url.hash = ''
    changed = true
  }

  for (const key of ['view', 'garage']) {
    const value = `${url.searchParams.get(key) || ''}`.trim().toLowerCase()
    if (REQUEST_KEYS.has(value)) {
      url.searchParams.delete(key)
      changed = true
    }
  }

  if (!changed) return null

  const search = url.searchParams.toString()
  return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`
}
