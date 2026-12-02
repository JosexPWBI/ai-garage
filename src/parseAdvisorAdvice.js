function adviceLines(advice) {
  return String(advice || '')
    .split('\n')
    .map((line) => line.replace(/[#*|]/g, '').trim())
    .filter((line) => line && !/^-+$/.test(line))
}

function endAfter(boundaries, index) {
  const later = boundaries.filter((boundary) => boundary > index)
  return later.length > 0 ? Math.min(...later) : boundaries.at(-1)
}

export function parseAdvisorAdvice(advice) {
  const lines = adviceLines(advice)
  const summaryIndex = lines.findIndex((line) =>
    /^Advisor Summary$/i.test(line)
  )
  const upgradesIndex = lines.findIndex((line) =>
    /^Recommended Upgrades$/i.test(line)
  )
  const horsepowerIndex = lines.findIndex((line) =>
    /^Horsepower Assessment$/i.test(line)
  )
  const warningIndex = lines.findIndex((line) =>
    /^(Modification to Wait On|Modification to Delay|Wait Until Later|Warning)$/i.test(
      line
    )
  )
  const boundaries = [
    upgradesIndex,
    horsepowerIndex,
    warningIndex,
    lines.length,
  ].filter((index) => index >= 0)

  const summaryStart = summaryIndex >= 0 ? summaryIndex + 1 : 0
  const summaryLines = lines.slice(
    summaryStart,
    endAfter(boundaries, summaryIndex >= 0 ? summaryIndex : -1)
  )
  const upgradeLines =
    upgradesIndex >= 0
      ? lines.slice(upgradesIndex + 1, endAfter(boundaries, upgradesIndex))
      : []
  const horsepowerLines =
    horsepowerIndex >= 0
      ? lines.slice(horsepowerIndex + 1, endAfter(boundaries, horsepowerIndex))
      : []
  const warningLines =
    warningIndex >= 0 ? lines.slice(warningIndex + 1) : []
  const upgradeCards = []

  upgradeLines.forEach((line) => {
    if (/^\d+\./.test(line)) {
      upgradeCards.push({ title: line, details: [] })
    } else if (upgradeCards.length > 0) {
      upgradeCards[upgradeCards.length - 1].details.push(line)
    }
  })

  return {
    summaryLines,
    upgradeCards,
    horsepowerLines,
    warningLines,
  }
}
