import { presentPageFitment } from './presentation.js'
import {
  compatibilityCacheKey,
  selectFitment,
} from './providers.js'

const MATCH_RANK = { EXACT: 0, POSSIBLE: 1 }

export function publicVehicle(vehicle) {
  if (!vehicle) return null

  return {
    year: vehicle.year || '',
    make: vehicle.make || '',
    model: vehicle.model || '',
    trim: vehicle.trim || null,
    bodyStyle: vehicle.bodyStyle || null,
    engine: vehicle.engine || null,
    launchPlatform: Boolean(vehicle.launchPlatform),
    resolved: Boolean(vehicle.resolved),
    platform: vehicle.platformId || null,
    family: vehicle.family || null,
  }
}

function passiveResult(vehicle, rows) {
  const launchPlatform = Boolean(vehicle?.launchPlatform)
  const fitmentStatus = launchPlatform ? 'UNDETERMINED' : null

  return {
    items: rows
      .filter((row) => row?.item)
      .map((row) => ({
        ...row.item,
        fitmentStatus,
        fitmentSource: null,
      })),
    fitment: {
      launchPlatform,
      notice: presentPageFitment({ launchPlatform }),
      excluded: 0,
    },
    vehicle: publicVehicle(vehicle),
  }
}

export async function annotateFitment({
  vehicle,
  rows,
  part = '',
  checkCompatibility,
  cache,
  budget,
  providers = [],
}) {
  const candidates = (Array.isArray(rows) ? rows : []).filter((row) => row?.item)

  if (!vehicle?.launchPlatform || !vehicle.resolved) {
    return passiveResult(vehicle, candidates)
  }

  const searchBudget = budget.beginSearch()
  const decisions = new Array(candidates.length)
  const ranked = candidates
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      const leftRank = MATCH_RANK[left.row.compatibilityMatch] ?? 2
      const rightRank = MATCH_RANK[right.row.compatibilityMatch] ?? 2
      return leftRank - rightRank || left.index - right.index
    })

  const jobs = []

  for (const entry of ranked) {
    if (!entry.row.itemId) {
      decisions[entry.index] = { status: 'UNDETERMINED', source: null }
      continue
    }

    const key = compatibilityCacheKey(vehicle, entry.row.itemId)
    const cached = cache.get(key)
    if (cached) {
      decisions[entry.index] = cached
      continue
    }

    if (!searchBudget.tryTake()) {
      decisions[entry.index] = { status: 'UNDETERMINED', source: null }
      continue
    }

    jobs.push({ ...entry, key })
  }

  await Promise.all(
    jobs.map(async ({ row, index, key }) => {
      let checked
      try {
        checked = await checkCompatibility({
          vehicle,
          itemId: row.itemId,
          part,
        })
      } catch {
        checked = { status: 'UNDETERMINED', failed: true, cacheable: false }
      }

      const decision = selectFitment([
        {
          source: 'ebay',
          status: checked?.status,
          failed: Boolean(checked?.failed),
        },
      ])

      if (decision.status === 'UNDETERMINED' && !checked?.failed) {
        for (const provider of providers) {
          if (!provider || provider.id === 'ebay' || !provider.isEnabled()) {
            continue
          }

          try {
            await provider.checkItem({ vehicle, itemId: row.itemId, part })
          } catch {
            // A provider failure cannot create or remove a fitment badge.
          }
        }
      }

      const stored = {
        status: decision.status,
        source: decision.status === 'COMPATIBLE' ? 'ebay' : null,
      }
      if (checked?.cacheable && !checked.failed) cache.set(key, stored)
      decisions[index] = stored
    })
  )

  const items = []
  let excluded = 0

  candidates.forEach((row, index) => {
    const decision = decisions[index] || {
      status: 'UNDETERMINED',
      source: null,
    }
    if (decision.status === 'NOT_COMPATIBLE') {
      excluded += 1
      return
    }

    items.push({
      ...row.item,
      fitmentStatus: decision.status,
      fitmentSource: decision.source,
    })
  })

  return {
    items,
    fitment: {
      launchPlatform: true,
      notice: null,
      excluded,
    },
    vehicle: publicVehicle(vehicle),
  }
}
