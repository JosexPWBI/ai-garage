export function adviceForInsert(aiAdvice) {
  return typeof aiAdvice === 'string' ? aiAdvice.trim() : ''
}

export function isMissingAdviceColumn(error) {
  return /ai_advice/i.test(error?.message || '')
}

export function isMissingVehicleSpecColumn(error) {
  const message = String(error?.message || '')
  return (
    /schema cache|could not find the/i.test(message) &&
    /\b(trim|body_style|engine)\b/i.test(message)
  )
}

export function vehicleSpecFromRow(build, previous = null) {
  const previousSpec = previous && typeof previous === 'object' ? previous : {}

  function field(column, camel) {
    if (build && Object.prototype.hasOwnProperty.call(build, column)) {
      const value = build[column]
      return typeof value === 'string' ? value.trim() : ''
    }
    const fallback = previousSpec[camel]
    return typeof fallback === 'string' ? fallback.trim() : ''
  }

  return {
    trim: field('trim', 'trim'),
    bodyStyle: field('body_style', 'bodyStyle'),
    engine: field('engine', 'engine'),
  }
}
