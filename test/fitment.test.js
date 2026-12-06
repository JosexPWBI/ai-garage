import assert from 'node:assert/strict'
import test from 'node:test'
import { annotateFitment } from '../src/fitment/annotate.js'
import {
  CONCEPT_ONLY_LABEL,
  FITS_BADGE,
  FITMENT_LATER_NOTE,
  MANUAL_FITMENT_NOTE,
  presentItemFitment,
  presentPageFitment,
} from '../src/fitment/presentation.js'
import {
  classifyCompatibility,
  compatibilityCacheKey,
  createCheckBudget,
  createCompatibilityCache,
  createSemaFitmentProvider,
  selectFitment,
} from '../src/fitment/providers.js'
import {
  CANONICAL_MODELS,
  LAUNCH_PLATFORMS,
  confirmFitmentSelection,
  ebayCompatibilityFilter,
  launchSpecChoices,
  matchCatalogTrim,
  normalizeVehicle,
  partsKeyword,
} from '../src/fitment/vehicles.js'

const item = {
  title: 'Fits 2004 Honda Accord exactly. Guaranteed fitment.',
  price: { value: '49.99', currency: 'USD' },
  condition: 'New',
  imageUrl: null,
  itemWebUrl: 'https://www.ebay.com/itm/1',
  seller: 'seller',
  shipping: 'Free shipping',
}

function row(id, title = item.title, compatibilityMatch = null) {
  return {
    item: { ...item, title, itemWebUrl: `https://www.ebay.com/itm/${id}` },
    itemId: id ? `v1|${id}|0` : null,
    compatibilityMatch,
  }
}

function accord(year = '2004') {
  return normalizeVehicle({ year, make: 'Honda', model: 'Accord' })
}

test('launch platforms are the six catalog families', () => {
  assert.deepEqual(
    LAUNCH_PLATFORMS.map((platform) => platform.id),
    [
      'honda-accord',
      'honda-civic',
      'mazda-mx-5',
      'toyota-86-family',
      'subaru-wrx',
      'nissan-z',
    ]
  )
  assert.deepEqual(
    CANONICAL_MODELS.map((entry) => `${entry.make} ${entry.model}`),
    [
      'Honda Accord',
      'Honda Civic',
      'Mazda MX-5 Miata',
      'Scion FR-S',
      'Toyota 86',
      'Toyota GR86',
      'Subaru BRZ',
      'Subaru WRX',
      'Nissan 350Z',
      'Nissan 370Z',
      'Nissan Z',
    ]
  )
})

test('vehicle text normalizes to a canonical launch-platform car', () => {
  const cases = [
    [{ year: '2004', make: 'HONDA', model: 'accord' }, 'Honda', 'Accord', null, null],
    [{ year: '2004', make: 'Honda', model: 'Accord EX-L' }, 'Honda', 'Accord', 'EX-L', null],
    [{ year: '2004', make: 'Honda', model: 'Accord EX V6' }, 'Honda', 'Accord', 'EX', null],
    [{ year: '2018', make: 'Honda', model: 'Civic Si Sedan' }, 'Honda', 'Civic', 'Si', 'Sedan'],
    [{ year: '2018', make: 'Honda', model: 'Civic Type-R' }, 'Honda', 'Civic', 'Type R', null],
    [{ year: '1994', make: 'Mazda', model: 'Miata' }, 'Mazda', 'MX-5 Miata', null, null],
    [{ year: '2016', make: 'Mazda', model: 'MX-5 Club RF' }, 'Mazda', 'MX-5 Miata', 'Club', 'RF'],
    [{ year: '2006', make: 'Mazda', model: 'MX5' }, 'Mazda', 'MX-5 Miata', null, null],
    [{ year: '2014', make: 'Scion', model: 'FR-S' }, 'Scion', 'FR-S', null, null],
    [{ year: '2014', make: 'Scion', model: 'FRS' }, 'Scion', 'FR-S', null, null],
    [{ year: '2015', make: 'Toyota', model: '86' }, 'Scion', 'FR-S', null, null],
    [{ year: '2018', make: 'Toyota', model: 'GT86' }, 'Toyota', '86', null, null],
    [{ year: '2024', make: 'Toyota', model: 'GR86' }, 'Toyota', 'GR86', null, null],
    [{ year: '2023', make: 'Toyota', model: '86' }, 'Toyota', 'GR86', null, null],
    [{ year: '2017', make: 'Subaru', model: 'BRZ' }, 'Subaru', 'BRZ', null, null],
    [{ year: '2024', make: 'Subaru', model: 'BRZ Limited' }, 'Subaru', 'BRZ', 'Limited', null],
    [{ year: '2015', make: 'Subaru', model: 'WRX STI' }, 'Subaru', 'WRX', 'STI', null],
    [{ year: '2006', make: 'Subaru', model: 'Impreza WRX' }, 'Subaru', 'WRX', null, null],
    [{ year: '2004', make: 'Nissan', model: '350Z' }, 'Nissan', '350Z', null, null],
    [{ year: '2005', make: 'Nissan', model: 'Z' }, 'Nissan', '350Z', null, null],
    [{ year: '2015', make: 'Nissan', model: '370-Z Nismo' }, 'Nissan', '370Z', 'Nismo', null],
    [{ year: '2016', make: 'Nissan', model: 'Z' }, 'Nissan', '370Z', null, null],
    [{ year: '2024', make: 'Nissan', model: 'Z' }, 'Nissan', 'Z', null, null],
    [{ year: '2004', make: 'Honda', model: 'Accord', trim: 'EX', bodyStyle: 'Coupe' }, 'Honda', 'Accord', 'EX', 'Coupe'],
  ]

  for (const [input, make, model, trim, bodyStyle] of cases) {
    const vehicle = normalizeVehicle(input)
    assert.equal(vehicle.launchPlatform, true, JSON.stringify(input))
    assert.equal(vehicle.resolved, true, JSON.stringify(input))
    assert.equal(vehicle.ambiguous, false, JSON.stringify(input))
    assert.equal(vehicle.make, make, JSON.stringify(input))
    assert.equal(vehicle.model, model, JSON.stringify(input))
    assert.equal(vehicle.trim, trim, JSON.stringify(input))
    assert.equal(vehicle.bodyStyle, bodyStyle, JSON.stringify(input))
    assert.equal(vehicle.year, input.year)
  }
})

test('vehicles outside the allowlist stay searchable without fitment', () => {
  const vehicle = normalizeVehicle({
    year: '2015',
    make: 'Ford',
    model: 'Mustang',
  })

  assert.equal(vehicle.launchPlatform, false)
  assert.equal(vehicle.resolved, false)
  assert.equal(vehicle.make, 'Ford')
  assert.equal(vehicle.model, 'Mustang')
  assert.equal(ebayCompatibilityFilter(vehicle), null)
  assert.equal(presentPageFitment(vehicle), FITMENT_LATER_NOTE)
})

test('ambiguous platform text does not pick a catalog identity', () => {
  const cases = [
    { year: '2009', make: 'Nissan', model: 'Z' },
    { year: '2021', make: 'Toyota', model: '86' },
    { year: '2019', make: 'Toyota', model: 'GR86' },
    { year: '2018', make: 'Scion', model: 'FR-S' },
    { year: '2004', make: 'Subaru', model: 'Impreza' },
    { year: '2012', make: 'Honda', model: 'Accord Crosstour' },
    { year: '2004', make: 'Honda', model: 'Accord EX', trim: 'LX' },
    { year: '1988', make: 'Mazda', model: 'Miata' },
  ]

  for (const input of cases) {
    const vehicle = normalizeVehicle(input)
    assert.equal(vehicle.resolved, false, JSON.stringify(input))
    assert.equal(ebayCompatibilityFilter(vehicle), null, JSON.stringify(input))
    if (input.model === 'Impreza') {
      assert.equal(vehicle.launchPlatform, false)
    } else {
      assert.equal(vehicle.launchPlatform, true, JSON.stringify(input))
      assert.equal(vehicle.ambiguous, true, JSON.stringify(input))
    }
  }
})

test('the eBay compatibility filter uses Year, Make, Model, Trim, and Engine', () => {
  const accord = normalizeVehicle({ year: '2004', make: 'Honda', model: 'Accord' })
  assert.equal(
    ebayCompatibilityFilter(accord),
    'Year:2004;Make:Honda;Model:Accord'
  )

  const ex = normalizeVehicle({ year: '2004', make: 'Honda', model: 'Accord EX' })
  assert.equal(
    ebayCompatibilityFilter(ex),
    'Year:2004;Make:Honda;Model:Accord;Trim:EX'
  )
  assert.equal(
    partsKeyword({ part: 'front brake rotors' }, ex),
    '2004 Honda Accord EX front brake rotors'
  )

  const engine = '2.4L 2354CC 144Cu. In. l4 GAS DOHC Naturally Aspirated'
  const confirmed = confirmFitmentSelection(
    normalizeVehicle({
      year: '2004',
      make: 'Honda',
      model: 'Accord',
      trim: 'ex',
      bodyStyle: 'Sedan',
      engine: engine.toLowerCase(),
    }),
    {
      trims: ['LX', 'EX'],
      engines: [engine],
      bodyStyles: ['Sedan', 'Coupe'],
      names: {
        year: 'Year',
        make: 'Make',
        model: 'Model',
        trim: 'Trim',
        engine: 'Engine',
        body: 'Body',
      },
    }
  )
  assert.equal(confirmed.engine, engine)
  assert.equal(confirmed.trim, 'EX')
  assert.equal(confirmed.bodyStyle, 'Sedan')
  assert.equal(
    ebayCompatibilityFilter(confirmed),
    `Year:2004;Make:Honda;Model:Accord;Trim:EX;Engine:${engine};Body:Sedan`
  )
  assert.equal(partsKeyword({ part: 'front brake rotors' }, confirmed).includes(engine), false)
})

const ACCORD_TRIMS = [
  'DX Sedan 4-Door',
  'EX Coupe 2-Door',
  'EX Sedan 4-Door',
  'LX Coupe 2-Door',
  'LX Sedan 4-Door',
]

test('eBay trim strings combine trim and body style', () => {
  assert.equal(matchCatalogTrim(ACCORD_TRIMS, 'EX', 'Sedan'), 'EX Sedan 4-Door')
  assert.equal(matchCatalogTrim(ACCORD_TRIMS, 'EX', 'Coupe'), 'EX Coupe 2-Door')
  assert.equal(matchCatalogTrim(ACCORD_TRIMS, 'EX Sedan 4-Door', 'Sedan'), 'EX Sedan 4-Door')
  assert.equal(matchCatalogTrim(ACCORD_TRIMS, 'EX'), null)
  assert.equal(matchCatalogTrim(ACCORD_TRIMS, 'EX Sedan 4-Door', 'Coupe'), null)

  const engine = '2.4L 2354CC 144Cu. In. l4 GAS DOHC Naturally Aspirated'
  const confirmed = confirmFitmentSelection(
    normalizeVehicle({
      year: '2004',
      make: 'Honda',
      model: 'Accord',
      trim: 'EX',
      bodyStyle: 'Sedan',
      engine,
    }),
    {
      trims: ACCORD_TRIMS,
      engines: [engine, '3.0L 2997CC V6 GAS SOHC Naturally Aspirated'],
      bodyStyles: null,
      names: { year: 'Year', make: 'Make', model: 'Model', trim: 'Trim', engine: 'Engine' },
    }
  )
  assert.equal(confirmed.resolved, true)
  assert.equal(confirmed.trim, 'EX Sedan 4-Door')
  assert.equal(confirmed.engine, engine)
  assert.equal(
    ebayCompatibilityFilter(confirmed),
    `Year:2004;Make:Honda;Model:Accord;Trim:EX Sedan 4-Door;Engine:${engine}`
  )
})

test('an engine that is not in the eBay list is omitted and the check still runs', () => {
  const checked = confirmFitmentSelection(
    normalizeVehicle({
      year: '2004',
      make: 'Honda',
      model: 'Accord',
      trim: 'EX',
      engine: '2.4L I4',
    }),
    {
      trims: ['EX', 'LX'],
      engines: ['3.0L 2998CC V6 GAS SOHC Naturally Aspirated'],
      bodyStyles: null,
      names: { year: 'Year', make: 'Make', model: 'Model', trim: 'Trim', engine: 'Engine' },
    }
  )

  assert.equal(checked.resolved, true)
  assert.equal(checked.engine, null)
  assert.equal(checked.trim, 'EX')
  assert.equal(
    ebayCompatibilityFilter(checked),
    'Year:2004;Make:Honda;Model:Accord;Trim:EX'
  )
})

test('a trim eBay does not list is not sent, and a parsed trim can be dropped', () => {
  const explicit = confirmFitmentSelection(
    normalizeVehicle({
      year: '2004',
      make: 'Honda',
      model: 'Accord',
      trim: 'Not A Trim',
    }),
    {
      trims: ['EX'],
      engines: [],
      names: { trim: 'Trim', engine: 'Engine' },
    }
  )
  assert.equal(explicit.resolved, true)
  assert.equal(explicit.trim, null)
  assert.equal(ebayCompatibilityFilter(explicit), 'Year:2004;Make:Honda;Model:Accord')

  const parsed = confirmFitmentSelection(
    normalizeVehicle({ year: '2004', make: 'Honda', model: 'Accord EX' }),
    {
      trims: ['LX'],
      engines: [],
      names: { year: 'Year', make: 'Make', model: 'Model', trim: 'Trim', engine: 'Engine' },
    }
  )
  assert.equal(parsed.resolved, true)
  assert.equal(parsed.trim, null)
  assert.equal(ebayCompatibilityFilter(parsed), 'Year:2004;Make:Honda;Model:Accord')
})

test('a failed taxonomy lookup checks Year, Make, and Model only', () => {
  const vehicle = confirmFitmentSelection(
    normalizeVehicle({
      year: '2004',
      make: 'Honda',
      model: 'Accord',
      trim: 'EX',
      bodyStyle: 'Sedan',
      engine: '2.4L I4',
    }),
    null
  )
  assert.equal(vehicle.resolved, true)
  assert.equal(vehicle.trim, 'EX')
  assert.equal(vehicle.engine, null)
  assert.equal(
    ebayCompatibilityFilter(vehicle),
    'Year:2004;Make:Honda;Model:Accord'
  )

  const choices = launchSpecChoices(
    normalizeVehicle({ year: '2004', make: 'Honda', model: 'Accord' })
  )
  assert.equal(choices.trims.includes('EX'), true)
  assert.equal(choices.bodyStyles.includes('Sedan'), true)
})

test('badge text follows the compatibility state and fails closed', () => {
  assert.deepEqual(
    presentItemFitment({
      status: 'COMPATIBLE',
      source: 'ebay',
      launchPlatform: true,
    }),
    { badge: FITS_BADGE, note: null, include: true }
  )
  assert.equal(FITS_BADGE, 'Fits your car (eBay fitment)')

  assert.deepEqual(
    presentItemFitment({
      status: 'NOT_COMPATIBLE',
      source: 'ebay',
      launchPlatform: true,
    }),
    { badge: null, note: null, include: false }
  )

  assert.deepEqual(
    presentItemFitment({
      status: 'UNDETERMINED',
      source: 'ebay',
      launchPlatform: true,
    }),
    { badge: null, note: MANUAL_FITMENT_NOTE, include: true }
  )
  assert.equal(MANUAL_FITMENT_NOTE, 'Needs manual fitment verification')

  for (const status of [null, undefined, 'EXACT', 'POSSIBLE', 'MAYBE', 'COMPATIBLE']) {
    const presentation = presentItemFitment({
      status,
      source: status === 'COMPATIBLE' ? 'sema' : 'ebay',
      launchPlatform: true,
    })
    assert.equal(presentation.badge, null, String(status))
    assert.equal(presentation.note, MANUAL_FITMENT_NOTE, String(status))
    assert.equal(presentation.include, true)
  }

  assert.deepEqual(
    presentItemFitment({
      status: 'COMPATIBLE',
      source: 'ebay',
      launchPlatform: false,
    }),
    { badge: null, note: null, include: true }
  )
  assert.equal(
    presentPageFitment({ launchPlatform: false }),
    'Verified fitment coming later.'
  )
  assert.equal(presentPageFitment({ launchPlatform: true }), null)
  assert.equal(
    CONCEPT_ONLY_LABEL,
    'Concept Only - Visual preview, not verified fitment'
  )
})

test('selectFitment trusts only an eBay compatibility status', () => {
  assert.deepEqual(
    selectFitment([
      { source: 'sema', status: 'COMPATIBLE' },
      { source: 'ebay', status: 'UNDETERMINED' },
    ]),
    { status: 'UNDETERMINED', source: 'ebay' }
  )
  assert.deepEqual(
    selectFitment([{ source: 'ebay', status: 'COMPATIBLE', failed: true }]),
    { status: 'UNDETERMINED', source: 'ebay' }
  )
  assert.equal(classifyCompatibility('MAYBE'), 'UNDETERMINED')
  assert.equal(classifyCompatibility('NOT_COMPATIBLE'), 'NOT_COMPATIBLE')
})

test('a matching title or a failed check never becomes verified fitment', async () => {
  let calls = 0
  const result = await annotateFitment({
    vehicle: accord(),
    rows: [row('55', 'Fits 2004 Honda Accord exactly', 'EXACT')],
    checkCompatibility: async () => {
      calls += 1
      throw new Error('use the title')
    },
    cache: createCompatibilityCache(),
    budget: createCheckBudget(),
    providers: [createSemaFitmentProvider({ env: {} })],
  })

  assert.equal(calls, 1)
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].fitmentStatus, 'UNDETERMINED')
  assert.equal(result.items[0].fitmentSource, null)
  assert.equal(result.items[0].title.includes('Fits 2004 Honda Accord'), true)
  assert.equal(
    presentItemFitment({
      status: result.items[0].fitmentStatus,
      source: result.items[0].fitmentSource,
      launchPlatform: true,
    }).badge,
    null
  )
})

test('NOT_COMPATIBLE listings are dropped and other providers cannot badge them', async () => {
  let semaCalls = 0
  const sema = {
    id: 'sema',
    isEnabled: () => true,
    async checkItem() {
      semaCalls += 1
      return { status: 'COMPATIBLE', source: 'sema' }
    },
  }
  const disabled = {
    id: 'other',
    isEnabled: () => false,
    async checkItem() {
      throw new Error('disabled provider was called')
    },
  }
  const result = await annotateFitment({
    vehicle: accord(),
    rows: [
      row('1', 'Fits your Accord'),
      row('2', 'Maybe a rotor'),
      row(null, 'No eBay item id'),
    ],
    checkCompatibility: async ({ itemId }) => ({
      status: itemId.endsWith('|1|0') ? 'NOT_COMPATIBLE' : 'UNDETERMINED',
      failed: false,
      cacheable: true,
    }),
    cache: createCompatibilityCache(),
    budget: createCheckBudget({ perSearch: 8 }),
    providers: [sema, disabled],
  })

  assert.equal(result.fitment.excluded, 1)
  assert.deepEqual(
    result.items.map((entry) => entry.fitmentStatus),
    ['UNDETERMINED', 'UNDETERMINED']
  )
  assert.equal(semaCalls, 1)
  assert.equal(result.items.every((entry) => entry.fitmentSource == null), true)
})

test('compatibility checks are cached and capped per search', async () => {
  let now = 1_000
  const cache = createCompatibilityCache({ now: () => now })
  const budget = createCheckBudget({
    now: () => now,
    perSearch: 2,
    perDay: 3,
  })
  let calls = 0
  const checkCompatibility = async () => {
    calls += 1
    return { status: 'COMPATIBLE', failed: false, cacheable: true }
  }
  const rows = [row('1'), row('2'), row('3')]

  const first = await annotateFitment({
    vehicle: accord(),
    rows,
    checkCompatibility,
    cache,
    budget,
    providers: [],
  })
  assert.equal(calls, 2)
  assert.deepEqual(
    first.items.map((entry) => entry.fitmentStatus),
    ['COMPATIBLE', 'COMPATIBLE', 'UNDETERMINED']
  )

  const second = await annotateFitment({
    vehicle: accord(),
    rows: [row('1'), row('2')],
    checkCompatibility,
    cache,
    budget,
    providers: [],
  })
  assert.equal(calls, 2)
  assert.equal(second.items[0].fitmentStatus, 'COMPATIBLE')
  assert.equal(second.items[0].fitmentSource, 'ebay')

  now += 24 * 60 * 60 * 1000
  await annotateFitment({
    vehicle: accord(),
    rows: [row('9')],
    checkCompatibility,
    cache,
    budget,
    providers: [],
  })
  assert.equal(calls, 3)
  assert.equal(
    compatibilityCacheKey(accord(), 'v1|1|0').includes('Honda'),
    true
  )
  const withEngine = { ...accord(), engine: '2.4L I4' }
  assert.notEqual(
    compatibilityCacheKey(withEngine, 'v1|1|0'),
    compatibilityCacheKey({ ...withEngine, engine: '3.0L V6' }, 'v1|1|0')
  )
})

test('the SEMA stub is disabled by default and never calls the network', async () => {
  const original = globalThis.fetch
  let fetches = 0
  globalThis.fetch = async () => {
    fetches += 1
    throw new Error('SEMA must not be called')
  }

  try {
    const missing = createSemaFitmentProvider({ env: {} })
    const blank = createSemaFitmentProvider({ env: { SEMA_API_KEY: '   ' } })
    const enabled = createSemaFitmentProvider({
      env: { SEMA_API_KEY: 'present', SEMA_API_BASE_URL: 'https://sema.example' },
    })

    assert.equal(missing.isEnabled(), false)
    assert.equal(blank.isEnabled(), false)
    assert.equal(enabled.isEnabled(), true)
    assert.equal(await missing.checkItem({ part: 'brake' }), null)
    assert.deepEqual(await enabled.checkItem({ part: 'brake' }), {
      status: 'UNDETERMINED',
      source: 'sema',
    })
    assert.equal(JSON.stringify(await enabled.checkItem()).includes('present'), false)
    assert.equal(fetches, 0)
  } finally {
    globalThis.fetch = original
  }
})
