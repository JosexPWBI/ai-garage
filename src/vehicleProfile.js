export function findVehicleProfile(data, { make, model }) {
  const makeName = String(make || '').trim().toLowerCase()
  const modelName = String(model || '').trim().toLowerCase()
  const exact = data[`${makeName} ${modelName}`]

  if (exact) {
    return exact
  }

  if (makeName === 'honda' && modelName.startsWith('accord')) {
    return data['honda accord'] || null
  }

  return null
}

export function vehiclePromptSection({ year, make, model, goal, data }) {
  const profile = findVehicleProfile(data, { make, model })

  if (!profile || profile.model !== 'Accord') {
    return ''
  }

  const yearNumber = Number(year)
  const priorities = profile.priorities?.[goal] || []
  const lines = [
    'Vehicle-specific priorities for this Honda Accord:',
    ...profile.strengths.map((strength) => `- ${strength}`),
  ]

  if (yearNumber >= 2003 && yearNumber <= 2007) {
    lines.push(
      'This is a 2003-2007 Accord. The EX uses the K24. Keep the plan realistic for that chassis: maintenance, tires, brakes, suspension, and a mild intake, header, and tune before any aggressive power adders. Do not lead with an engine swap.'
    )
  }

  if (priorities.length > 0) {
    lines.push(`For the ${goal} goal, prefer this order:`)
    priorities.forEach((item, index) => {
      lines.push(`${index + 1}. ${item}`)
    })
  }

  lines.push(
    'Treat these priorities as planning context for this car. They do not override the safety rules in this prompt.'
  )

  return lines.join('\n')
}
