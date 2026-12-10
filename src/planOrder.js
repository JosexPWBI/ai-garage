// Optional per-line order status on a build plan item.
// `ordered: true` marks the line. A string `orderedNote` is shown under it.
// Save and the pwbiSavedBuilds backup keep both fields when they are present.

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function copyOrderFields(target, source) {
  if (!isRecord(target) || !isRecord(source)) return target

  if (Object.prototype.hasOwnProperty.call(source, 'ordered')) {
    target.ordered = source.ordered
  }

  if (Object.prototype.hasOwnProperty.call(source, 'orderedNote')) {
    target.orderedNote = source.orderedNote
  }

  return target
}

export function planLineOrder(recommendation) {
  const ordered = isRecord(recommendation) && recommendation.ordered === true
  const rawNote = isRecord(recommendation) ? recommendation.orderedNote : ''
  const orderedNote =
    ordered && typeof rawNote === 'string' ? rawNote.trim() : ''

  return {
    ordered,
    orderedNote,
    badge: ordered ? 'Ordered' : '',
    nameClassName: ordered
      ? 'plan-line-name plan-line-name-with-status'
      : 'plan-line-name',
  }
}

export function recommendationsForSave(recommendations, buildBudget) {
  return recommendations.map((recommendation) => {
    const saved = {
      ...recommendation,
      budget: Math.round(
        buildBudget * ((recommendation.percent || 0) / 100)
      ),
    }

    return copyOrderFields(saved, recommendation)
  })
}

export function recommendationsKeptFromSave(stored, sent) {
  const storedRows = Array.isArray(stored) ? stored : null
  const sentRows = Array.isArray(sent) ? sent : []
  const rows = storedRows || sentRows

  return rows.map((item, index) => {
    const sentItem = sentRows[index]
    const base = isRecord(item)
      ? { ...item }
      : isRecord(sentItem)
        ? { ...sentItem }
        : item

    if (!isRecord(base)) return base

    const next = isRecord(item) ? copyOrderFields(base, item) : base
    if (!isRecord(sentItem)) return next

    if (
      !Object.prototype.hasOwnProperty.call(next, 'ordered') &&
      Object.prototype.hasOwnProperty.call(sentItem, 'ordered')
    ) {
      next.ordered = sentItem.ordered
    }

    if (
      !Object.prototype.hasOwnProperty.call(next, 'orderedNote') &&
      Object.prototype.hasOwnProperty.call(sentItem, 'orderedNote')
    ) {
      next.orderedNote = sentItem.orderedNote
    }

    return next
  })
}

export function recommendationsFromStored(recommendations) {
  if (!Array.isArray(recommendations)) return recommendations

  return recommendations.map((recommendation) => {
    if (!isRecord(recommendation)) return recommendation
    return copyOrderFields({ ...recommendation }, recommendation)
  })
}

export function savedBuildsForBackup(builds) {
  if (!Array.isArray(builds)) return builds

  return builds.map((build) => {
    if (
      !isRecord(build) ||
      !Object.prototype.hasOwnProperty.call(build, 'recommendations')
    ) {
      return build
    }

    return {
      ...build,
      recommendations: recommendationsFromStored(build.recommendations),
    }
  })
}
