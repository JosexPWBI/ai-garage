// Turns a structured build-plan recommendation into the Find Parts
// search for that one item. Advisor prose is not parsed here.

const PART_MAX = 80

function scalarText(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value).trim()
  }

  if (typeof value !== 'string') return ''
  return value.trim()
}

function firstText(source, keys) {
  if (!source || typeof source !== 'object') return ''

  for (const key of keys) {
    const text = scalarText(source[key])
    if (text) return text
  }

  return ''
}

export function planPartName(recommendation) {
  const raw = scalarText(recommendation?.name)
  if (!raw) return ''

  const cleaned = raw.replace(/^\d+\.\s*/, '').replace(/\s+/g, ' ').trim()
  return cleaned.slice(0, PART_MAX)
}

export function planPartFocus(build, recommendation) {
  const part = planPartName(recommendation)
  if (!part) return null

  const source = build && typeof build === 'object' ? build : {}

  return {
    part,
    car: {
      year: scalarText(source.year),
      make: scalarText(source.make),
      model: scalarText(source.model),
      trim: firstText(source, ['trim']),
      bodyStyle: firstText(source, ['bodyStyle', 'body_style']),
      engine: firstText(source, ['engine']),
    },
  }
}

export function recommendationBudget(recommendation, totalBudget) {
  if (!recommendation || typeof recommendation !== 'object') return 0

  const stored = recommendation.budget
  if (stored != null && stored !== '' && Number.isFinite(Number(stored))) {
    return Math.round(Number(stored))
  }

  const percent = Number(recommendation.percent)
  const total = Number(totalBudget)
  if (!Number.isFinite(percent) || !Number.isFinite(total)) return 0
  return Math.round(total * (percent / 100))
}

export function partsSearchParams({
  year,
  make,
  model,
  part,
  trim,
  bodyStyle,
  engine,
}) {
  const params = new URLSearchParams({
    year: scalarText(year),
    make: scalarText(make),
    model: scalarText(model),
    part: scalarText(part),
  })
  const nextTrim = scalarText(trim)
  const nextBody = scalarText(bodyStyle)
  const nextEngine = scalarText(engine)

  if (nextTrim) params.set('trim', nextTrim)
  if (nextBody) params.set('bodyStyle', nextBody)
  if (nextEngine) params.set('engine', nextEngine)
  return params
}

export function showingPartLabel(part) {
  const name = scalarText(part)
  return name ? `Showing: ${name}` : ''
}

export function clearedPartFocus() {
  return {
    showingPart: '',
    partTerm: '',
    partsResults: null,
    partsError: '',
    fitmentNotice: '',
    fitmentVehicle: '',
    excludedCount: 0,
    launchPlatform: false,
  }
}
