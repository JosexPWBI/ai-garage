// Launch-platform vehicles and the year/make/model strings sent to eBay.
// Unknown text is never guessed into a platform. An alias is canonical only
// when the year selects one US-market catalog identity.

export const LAUNCH_PLATFORMS = [
  { id: 'honda-accord', label: 'Honda Accord' },
  { id: 'honda-civic', label: 'Honda Civic' },
  { id: 'mazda-mx-5', label: 'Mazda MX-5 Miata' },
  {
    id: 'toyota-86-family',
    label: 'Toyota 86 / GR86 / Scion FR-S / Subaru BRZ',
  },
  { id: 'subaru-wrx', label: 'Subaru WRX' },
  { id: 'nissan-z', label: 'Nissan Z (350Z / 370Z / Z)' },
]

export const CANONICAL_MODELS = [
  { family: 'honda-accord', make: 'Honda', model: 'Accord' },
  { family: 'honda-civic', make: 'Honda', model: 'Civic' },
  { family: 'mazda-mx-5', make: 'Mazda', model: 'MX-5 Miata' },
  { family: 'toyota-86-family', make: 'Scion', model: 'FR-S' },
  { family: 'toyota-86-family', make: 'Toyota', model: '86' },
  { family: 'toyota-86-family', make: 'Toyota', model: 'GR86' },
  { family: 'toyota-86-family', make: 'Subaru', model: 'BRZ' },
  { family: 'subaru-wrx', make: 'Subaru', model: 'WRX' },
  { family: 'nissan-z', make: 'Nissan', model: '350Z' },
  { family: 'nissan-z', make: 'Nissan', model: '370Z' },
  { family: 'nissan-z', make: 'Nissan', model: 'Z' },
]

const BODY_STYLES = [
  { key: 'hatchback', canonical: 'Hatchback' },
  { key: 'hatch', canonical: 'Hatchback' },
  { key: 'convertible', canonical: 'Convertible' },
  { key: 'cabriolet', canonical: 'Convertible' },
  { key: 'roadster', canonical: 'Convertible' },
  { key: 'fastback', canonical: 'Fastback' },
  { key: 'sedan', canonical: 'Sedan' },
  { key: 'coupe', canonical: 'Coupe' },
  { key: 'wagon', canonical: 'Wagon' },
]

const NOISE = new Set([
  'awd',
  'fwd',
  'rwd',
  '4wd',
  '2wd',
  'mt',
  'at',
  'cvt',
  'manual',
  'automatic',
  'turbo',
  'supercharged',
  'v6',
  'v8',
  'v4',
  'i4',
  'i6',
  'h4',
  'sohc',
  'dohc',
  'gas',
  'petrol',
  'l',
  't',
  '2door',
  '4door',
  '5door',
])

function trimList(pairs) {
  return pairs.map(([key, canonical]) => ({ key, canonical }))
}

const ACCORD_TRIMS = trimList([
  ['sport hybrid', 'Sport Hybrid'],
  ['sporthybrid', 'Sport Hybrid'],
  ['exl', 'EX-L'],
  ['touring', 'Touring'],
  ['hybrid', 'Hybrid'],
  ['sport', 'Sport'],
  ['ex', 'EX'],
  ['lx', 'LX'],
  ['se', 'SE'],
  ['dx', 'DX'],
  ['vp', 'VP'],
  ['base', 'Base'],
])

const CIVIC_TRIMS = trimList([
  ['type r', 'Type R'],
  ['typer', 'Type R'],
  ['sport touring', 'Sport Touring'],
  ['sporttouring', 'Sport Touring'],
  ['exl', 'EX-L'],
  ['ext', 'EX-T'],
  ['touring', 'Touring'],
  ['hybrid', 'Hybrid'],
  ['sport', 'Sport'],
  ['ex', 'EX'],
  ['lx', 'LX'],
  ['dx', 'DX'],
  ['hx', 'HX'],
  ['gx', 'GX'],
  ['si', 'Si'],
  ['base', 'Base'],
])

const MX5_TRIMS = trimList([
  ['grand touring', 'Grand Touring'],
  ['club', 'Club'],
  ['touring', 'Touring'],
  ['sport', 'Sport'],
  ['gs', 'GS'],
  ['se', 'SE'],
  ['base', 'Base'],
])

const WRX_TRIMS = trimList([
  ['sti', 'STI'],
  ['premium', 'Premium'],
  ['limited', 'Limited'],
  ['base', 'Base'],
  ['gt', 'GT'],
  ['tr', 'TR'],
  ['ts', 'tS'],
])

const Z_TRIMS = trimList([
  ['grand touring', 'Grand Touring'],
  ['nismo', 'Nismo'],
  ['enthusiast', 'Enthusiast'],
  ['performance', 'Performance'],
  ['heritage', 'Heritage'],
  ['touring', 'Touring'],
  ['track', 'Track'],
  ['sport', 'Sport'],
  ['proto', 'Proto'],
  ['base', 'Base'],
])

const TWIN_TRIMS = trimList([
  ['premium', 'Premium'],
  ['limited', 'Limited'],
  ['sport', 'Sport'],
  ['base', 'Base'],
])

function identity(platformId, make, model) {
  return { platformId, make, model }
}

function windowed(platformId, make, model, year, ranges) {
  if (!inRanges(year, ranges)) return { ambiguous: true }
  return { identity: identity(platformId, make, model) }
}

const RULES = [
  {
    family: 'honda-accord',
    canonicalMake: 'Honda',
    makes: ['honda'],
    models: ['accord'],
    identity: identity('honda-accord', 'Honda', 'Accord'),
    trims: ACCORD_TRIMS,
  },
  {
    family: 'honda-civic',
    canonicalMake: 'Honda',
    makes: ['honda'],
    models: ['civic'],
    identity: identity('honda-civic', 'Honda', 'Civic'),
    trims: CIVIC_TRIMS,
  },
  {
    family: 'mazda-mx-5',
    canonicalMake: 'Mazda',
    makes: ['mazda'],
    models: [
      'mx5 miata',
      'miata mx5',
      'mx 5 miata',
      'miata mx 5',
      'mx5',
      'mx 5',
      'miata',
    ],
    identity: identity('mazda-mx-5', 'Mazda', 'MX-5 Miata'),
    trims: MX5_TRIMS,
    bodies: [{ key: 'rf', canonical: 'RF' }],
    noise: ['na', 'nb', 'nc', 'nd'],
    redundant: ['mx5', 'miata'],
    years: [[1989, 2030]],
  },
  {
    family: 'toyota-86-family',
    canonicalMake: null,
    makes: ['toyota', 'scion', 'subaru'],
    models: [
      'gr86',
      'gr 86',
      'gt86',
      'gt 86',
      'ft86',
      'ft 86',
      'frs',
      'fr s',
      'brz',
      '86',
    ],
    trims: TWIN_TRIMS,
    resolve({ makeKey, alias, year }) {
      const name = alias.replace(/ /g, '')
      const yearNumber = Number(year)

      if (name === 'brz') {
        if (makeKey !== 'subaru') return { ambiguous: true }
        return windowed(
          'subaru-brz',
          'Subaru',
          'BRZ',
          year,
          [
            [2013, 2020],
            [2022, 2030],
          ]
        )
      }

      if (name === 'frs') {
        if (makeKey !== 'scion' && makeKey !== 'toyota') {
          return { ambiguous: true }
        }
        return windowed('scion-frs', 'Scion', 'FR-S', year, [[2013, 2016]])
      }

      if (name === 'gr86') {
        if (makeKey !== 'toyota') return { ambiguous: true }
        return windowed('toyota-gr86', 'Toyota', 'GR86', year, [[2022, 2030]])
      }

      if (name === '86' || name === 'gt86' || name === 'ft86') {
        if (makeKey === 'subaru' || makeKey === 'scion') {
          if (yearNumber >= 2013 && yearNumber <= 2016 && makeKey === 'scion') {
            return {
              identity: identity('scion-frs', 'Scion', 'FR-S'),
            }
          }
          return { ambiguous: true }
        }

        if (makeKey !== 'toyota') return { ambiguous: true }
        if (yearNumber >= 2013 && yearNumber <= 2016) {
          return { identity: identity('scion-frs', 'Scion', 'FR-S') }
        }
        if (yearNumber >= 2017 && yearNumber <= 2020) {
          return { identity: identity('toyota-86', 'Toyota', '86') }
        }
        if (yearNumber >= 2022 && yearNumber <= 2030) {
          return { identity: identity('toyota-gr86', 'Toyota', 'GR86') }
        }
        return { ambiguous: true }
      }

      return null
    },
  },
  {
    family: 'subaru-wrx',
    canonicalMake: 'Subaru',
    makes: ['subaru'],
    models: ['impreza wrx', 'wrx'],
    identity: identity('subaru-wrx', 'Subaru', 'WRX'),
    trims: WRX_TRIMS,
    redundant: ['impreza', 'wrx'],
    years: [[2002, 2030]],
  },
  {
    family: 'nissan-z',
    canonicalMake: 'Nissan',
    makes: ['nissan'],
    models: ['350z', '350 z', '370z', '370 z', 'z'],
    trims: Z_TRIMS,
    resolve({ alias, year }) {
      const name = alias.replace(/ /g, '')
      const yearNumber = Number(year)
      if (name === '350z') {
        return windowed('nissan-350z', 'Nissan', '350Z', year, [[2003, 2009]])
      }
      if (name === '370z') {
        return windowed('nissan-370z', 'Nissan', '370Z', year, [[2009, 2020]])
      }
      if (name !== 'z') return null
      if (yearNumber === 2009) return { ambiguous: true }
      if (yearNumber >= 2003 && yearNumber <= 2008) {
        return { identity: identity('nissan-350z', 'Nissan', '350Z') }
      }
      if (yearNumber >= 2010 && yearNumber <= 2020) {
        return { identity: identity('nissan-370z', 'Nissan', '370Z') }
      }
      if (yearNumber >= 2023 && yearNumber <= 2030) {
        return { identity: identity('nissan-z', 'Nissan', 'Z') }
      }
      return { ambiguous: true }
    },
  },
]

export function normalizeKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/([a-z0-9])-+([a-z0-9])/g, '$1$2')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function cleanDisplay(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim()
}

function cleanYear(value) {
  const text = cleanDisplay(value)
  if (!/^(19|20)\d{2}$/.test(text)) return ''
  const year = Number(text)
  if (year < 1900 || year > 2030) return ''
  return text
}

function inRanges(year, ranges) {
  if (!ranges) return true
  const value = Number(year)
  return ranges.some(([start, end]) => value >= start && value <= end)
}

function isNoise(token, extra) {
  if (NOISE.has(token) || extra?.has(token)) return true
  return /^\d\.\d(?:l|t)?$/.test(token) || /^\d{3,4}cc$/.test(token)
}

function consume(tokens, dictionary) {
  const used = Array(tokens.length).fill(false)
  const matches = []
  const sorted = [...dictionary].sort((left, right) => {
    const leftWords = left.key.split(' ').length
    const rightWords = right.key.split(' ').length
    return rightWords - leftWords || right.key.length - left.key.length
  })

  for (const entry of sorted) {
    const words = entry.key.split(' ')
    for (let index = 0; index <= tokens.length - words.length; index += 1) {
      const fits = words.every(
        (word, offset) => !used[index + offset] && tokens[index + offset] === word
      )
      if (!fits) continue
      for (let offset = 0; offset < words.length; offset += 1) {
        used[index + offset] = true
      }
      matches.push(entry)
      break
    }
  }

  return {
    matches,
    leftover: tokens.filter((_, index) => !used[index]),
  }
}

function exactEntry(dictionary, text) {
  const key = normalizeKey(text)
  if (!key) return null
  return dictionary.find((entry) => entry.key === key) || null
}

function outside(year, make, model) {
  return {
    year: year || '',
    make,
    model,
    trim: null,
    bodyStyle: null,
    launchPlatform: false,
    resolved: false,
    ambiguous: false,
    platformId: null,
    family: null,
  }
}

function unresolved(year, make, model, family) {
  return {
    year,
    make,
    model,
    trim: null,
    bodyStyle: null,
    launchPlatform: true,
    resolved: false,
    ambiguous: true,
    platformId: null,
    family,
  }
}

function matchRule(makeKey, modelKey) {
  for (const rule of RULES) {
    if (!rule.makes.includes(makeKey)) continue
    const aliases = [...rule.models].sort((left, right) => right.length - left.length)
    for (const alias of aliases) {
      if (modelKey === alias || modelKey.startsWith(`${alias} `)) {
        return {
          rule,
          alias,
          rest: modelKey.slice(alias.length).trim(),
        }
      }
    }
  }

  return null
}

export function normalizeVehicle({
  year,
  make,
  model,
  trim = '',
  bodyStyle = '',
} = {}) {
  const cleanYearText = cleanYear(year)
  const makeText = cleanDisplay(make)
  const modelText = cleanDisplay(model)
  const trimText = cleanDisplay(trim)
  const bodyText = cleanDisplay(bodyStyle)

  if (!cleanYearText) return outside('', makeText, modelText)

  const makeKey = normalizeKey(makeText)
  let modelKey = normalizeKey(modelText)
  if (
    makeKey &&
    (modelKey === makeKey || modelKey.startsWith(`${makeKey} `))
  ) {
    modelKey = modelKey.slice(makeKey.length).trim()
  }

  const matched = matchRule(makeKey, modelKey)
  if (!matched) return outside(cleanYearText, makeText, modelText)

  const resolvedIdentity = matched.rule.resolve
    ? matched.rule.resolve({
        makeKey,
        alias: matched.alias,
        year: cleanYearText,
      })
    : inRanges(cleanYearText, matched.rule.years)
      ? { identity: matched.rule.identity }
      : { ambiguous: true }

  if (!resolvedIdentity || resolvedIdentity.ambiguous || !resolvedIdentity.identity) {
    const displayMake = matched.rule.canonicalMake || makeText
    return unresolved(cleanYearText, displayMake, modelText, matched.rule.family)
  }

  const bodies = [...BODY_STYLES, ...(matched.rule.bodies || [])]
  const parsed = consume(matched.rest ? matched.rest.split(' ') : [], [
    ...matched.rule.trims,
    ...bodies,
  ])
  const trimMatches = parsed.matches.filter((entry) =>
    matched.rule.trims.some((trimEntry) => trimEntry.key === entry.key)
  )
  const bodyMatches = parsed.matches.filter((entry) =>
    bodies.some((bodyEntry) => bodyEntry.key === entry.key)
  )
  const redundant = new Set(matched.rule.redundant || [])
  const extraNoise = new Set(matched.rule.noise || [])
  const leftover = parsed.leftover.filter(
    (token) => !isNoise(token, extraNoise) && !redundant.has(token)
  )

  let nextTrim = trimMatches[0]?.canonical || null
  let nextBody = bodyMatches[0]?.canonical || null
  let ambiguous =
    trimMatches.length > 1 || bodyMatches.length > 1 || leftover.length > 0

  if (trimText) {
    const explicit = exactEntry(matched.rule.trims, trimText)
    if (!explicit || (nextTrim && nextTrim !== explicit.canonical)) {
      ambiguous = true
    } else {
      nextTrim = explicit.canonical
    }
  }

  if (bodyText) {
    const explicit = exactEntry(bodies, bodyText)
    if (!explicit || (nextBody && nextBody !== explicit.canonical)) {
      ambiguous = true
    } else {
      nextBody = explicit.canonical
    }
  }

  if (ambiguous) {
    return unresolved(
      cleanYearText,
      resolvedIdentity.identity.make,
      modelText,
      matched.rule.family
    )
  }

  return {
    year: cleanYearText,
    make: resolvedIdentity.identity.make,
    model: resolvedIdentity.identity.model,
    trim: nextTrim,
    bodyStyle: nextBody,
    launchPlatform: true,
    resolved: true,
    ambiguous: false,
    platformId: resolvedIdentity.identity.platformId,
    family: matched.rule.family,
  }
}

export function ebayCompatibilityFilter(vehicle) {
  if (!vehicle?.launchPlatform || !vehicle.resolved) return null

  const pairs = [
    ['Year', vehicle.year],
    ['Make', vehicle.make],
    ['Model', vehicle.model],
  ]
  if (vehicle.trim) pairs.push(['Trim', vehicle.trim])

  if (
    pairs.some(
      ([, value]) =>
        typeof value !== 'string' || !value || /[;,:]/.test(value)
    )
  ) {
    return null
  }

  return pairs.map(([name, value]) => `${name}:${value}`).join(';')
}

export function partsKeyword(query, vehicle) {
  const values =
    vehicle?.resolved
      ? [
          vehicle.year,
          vehicle.make,
          vehicle.model,
          vehicle.trim,
          vehicle.bodyStyle,
          query?.part,
        ]
      : [query?.year, query?.make, query?.model, query?.trim, query?.bodyStyle, query?.part]

  return values
    .filter((value) => typeof value === 'string' && value.trim())
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}
