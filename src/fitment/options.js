// Live trim and engine lists for a launch-platform car.
// Values come from the eBay Taxonomy API. A car outside that list does not
// call eBay.

import { createEbayAccessToken, partsUnavailable } from '../ebayAuth.js'
import { createTaxonomyCatalog } from './taxonomy.js'
import { normalizeVehicle } from './vehicles.js'

export function createFitmentOptions({
  fetchImpl = globalThis.fetch,
  env = process.env,
  now = () => Date.now(),
} = {}) {
  const accessToken = createEbayAccessToken({ fetchImpl, env, now })
  const taxonomy = createTaxonomyCatalog({ fetchImpl, now, env })

  return async function fitmentOptions(query) {
    const vehicle = normalizeVehicle({
      year: query?.year,
      make: query?.make,
      model: query?.model,
    })

    if (!vehicle.launchPlatform || !vehicle.resolved) {
      return {
        launchPlatform: Boolean(vehicle.launchPlatform),
        resolved: false,
        trims: [],
        engines: [],
        bodyStyles: null,
        source: null,
      }
    }

    const token = await accessToken()
    const catalog = await taxonomy.vehicleCatalog(token, {
      year: vehicle.year,
      make: vehicle.make,
      model: vehicle.model,
      trim: typeof query?.trim === 'string' ? query.trim : '',
      bodyStyle: typeof query?.bodyStyle === 'string' ? query.bodyStyle : '',
    })

    if (!catalog) throw partsUnavailable()

    return {
      launchPlatform: true,
      resolved: true,
      trims: catalog.trims,
      engines: catalog.engines,
      bodyStyles: catalog.bodyStyles,
      source: 'ebay',
    }
  }
}

let defaultOptions = null

export function fitmentVehicleOptions(query) {
  if (!defaultOptions) defaultOptions = createFitmentOptions()
  return defaultOptions(query)
}
