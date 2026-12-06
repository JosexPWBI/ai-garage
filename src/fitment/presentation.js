// Fitment copy and badge policy. A badge is shown only for an eBay
// COMPATIBLE result. Every other state, including errors, stays unlabeled.

export const FITS_BADGE = 'Fits your car (eBay fitment)'
export const MANUAL_FITMENT_NOTE = 'Needs manual fitment verification'
export const FITMENT_LATER_NOTE = 'Verified fitment coming later.'
export const CONCEPT_ONLY_LABEL =
  'Concept Only - Visual preview, not verified fitment'

export function presentPageFitment({ launchPlatform }) {
  if (launchPlatform) return null
  return FITMENT_LATER_NOTE
}

export function presentItemFitment({ status, source, launchPlatform }) {
  if (!launchPlatform) {
    return { badge: null, note: null, include: true }
  }

  if (status === 'NOT_COMPATIBLE') {
    return { badge: null, note: null, include: false }
  }

  if (status === 'COMPATIBLE' && source === 'ebay') {
    return { badge: FITS_BADGE, note: null, include: true }
  }

  return { badge: null, note: MANUAL_FITMENT_NOTE, include: true }
}
