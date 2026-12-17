import { apiUrl } from './apiOrigin'
import {
  FITMENT_LATER_NOTE,
  presentItemFitment,
} from './fitment/presentation.js'
import { partsSearchParams } from './vendorPart'

export async function fetchPartListings(fields) {
  const params = partsSearchParams(fields)
  let response

  try {
    response = await fetch(apiUrl(`/api/parts-search?${params.toString()}`))
  } catch (error) {
    if (error instanceof TypeError) {
      return {
        ok: false,
        error: 'Could not reach the parts search. Please try again.',
        items: [],
      }
    }

    return {
      ok: false,
      error: 'Could not search eBay for parts.',
      items: [],
    }
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    // A non-JSON body leaves data empty so the caller can show a generic error.
  }

  if (!response.ok) {
    const message = typeof data?.error === 'string' ? data.error.trim() : ''
    return {
      ok: false,
      error:
        message.length > 0 && message.length <= 180
          ? message
          : 'Could not search eBay for parts.',
      items: [],
    }
  }

  const launchPlatform = data?.fitment?.launchPlatform === true
  const notice =
    data?.fitment?.notice === FITMENT_LATER_NOTE ? FITMENT_LATER_NOTE : ''
  const excluded = Number(data?.fitment?.excluded)
  const items = (Array.isArray(data?.items) ? data.items : []).filter((item) =>
    presentItemFitment({
      status: item?.fitmentStatus,
      source: item?.fitmentSource,
      launchPlatform,
    }).include
  )

  return {
    ok: true,
    error: '',
    items,
    launchPlatform,
    notice,
    excluded: Number.isFinite(excluded) && excluded > 0 ? excluded : 0,
    vehicle: data?.vehicle && typeof data.vehicle === 'object' ? data.vehicle : null,
  }
}
