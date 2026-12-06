function fieldText(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }

  if (typeof value !== 'string') return ''
  return value.trim()
}

export function savedGarageCar(builds) {
  if (!Array.isArray(builds)) return null

  let chosen = null
  let chosenTime = -1

  for (const build of builds) {
    if (!build || typeof build !== 'object') continue

    const year = fieldText(build.year)
    const make = fieldText(build.make)
    const model = fieldText(build.model)
    if (!year || !make || !model) continue

    const stamp = Date.parse(build.createdAt || build.created_at || '')
    const time = Number.isFinite(stamp) ? stamp : 0

    if (!chosen || time >= chosenTime) {
      chosen = {
        year,
        make,
        model,
        trim: fieldText(build.trim),
        bodyStyle: fieldText(build.bodyStyle ?? build.body_style),
        engine: fieldText(build.engine),
      }
      chosenTime = time
    }
  }

  return chosen
}
