const PRODUCTION_API_ORIGIN = 'https://ai-garage-api.onrender.com'

export function apiUrl(path) {
  const configured = import.meta.env?.VITE_API_ORIGIN
  const origin =
    typeof configured === 'string' && configured.trim()
      ? configured.trim().replace(/\/$/, '')
      : PRODUCTION_API_ORIGIN
  return `${origin}${path}`
}
