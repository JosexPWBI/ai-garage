import assert from 'node:assert/strict'
import test from 'node:test'
import {
  clearedPartFocus,
  partsSearchParams,
  planPartFocus,
  planPartName,
  recommendationBudget,
  showingPartLabel,
} from '../src/vendorPart.js'

test('a build plan line keeps the part name and the saved car for search', () => {
  const focus = planPartFocus(
    {
      year: 2004,
      make: ' Honda ',
      model: 'Civic',
      trim: 'EX',
      body_style: 'Sedan',
      engine: '1.7L 1668CC l4 GAS SOHC Naturally Aspirated',
    },
    {
      name: ' Sport suspension ',
      budget: 1250,
      reason: 'Approved handling upgrades',
    }
  )

  assert.deepEqual(focus, {
    part: 'Sport suspension',
    car: {
      year: '2004',
      make: 'Honda',
      model: 'Civic',
      trim: 'EX',
      bodyStyle: 'Sedan',
      engine: '1.7L 1668CC l4 GAS SOHC Naturally Aspirated',
    },
  })

  const params = partsSearchParams({
    part: focus.part,
    ...focus.car,
  })

  assert.equal(params.get('part'), 'Sport suspension')
  assert.equal(params.get('year'), '2004')
  assert.equal(params.get('make'), 'Honda')
  assert.equal(params.get('model'), 'Civic')
  assert.equal(params.get('trim'), 'EX')
  assert.equal(params.get('bodyStyle'), 'Sedan')
  assert.equal(
    params.get('engine'),
    '1.7L 1668CC l4 GAS SOHC Naturally Aspirated'
  )
  assert.equal(showingPartLabel(focus.part), 'Showing: Sport suspension')
})

test('estimated budget uses the saved amount, then the plan percent', () => {
  assert.equal(
    recommendationBudget(
      { name: 'Sport suspension upgrade', percent: 25 },
      5000
    ),
    1250
  )
  assert.equal(
    recommendationBudget(
      { name: 'Sport suspension upgrade', budget: 1250, percent: 10 },
      9000
    ),
    1250
  )
  assert.equal(recommendationBudget({ percent: 25 }, 0), 0)
  assert.equal(recommendationBudget(null, 5000), 0)
})

test('a line without a part name does not open a search', () => {
  assert.equal(planPartName({ reason: 'Approved handling upgrades' }), '')
  assert.equal(
    planPartFocus(
      { year: '2004', make: 'Honda', model: 'Civic' },
      { budget: 1250, reason: 'Approved handling upgrades' }
    ),
    null
  )
  assert.equal(planPartName({ name: '1. Sport suspension' }), 'Sport suspension')
  assert.equal(showingPartLabel('  '), '')
})

test('parts search omits blank fitment fields and clearing drops the filter', () => {
  const params = partsSearchParams({
    year: '2004',
    make: 'Honda',
    model: 'Civic',
    part: 'brake pads',
    trim: ' ',
    bodyStyle: '',
    engine: '',
  })

  assert.equal(params.get('part'), 'brake pads')
  assert.equal(params.get('trim'), null)
  assert.equal(params.get('bodyStyle'), null)
  assert.equal(params.get('engine'), null)
  assert.deepEqual(clearedPartFocus(), {
    showingPart: '',
    partTerm: '',
    partsResults: null,
    partsError: '',
    fitmentNotice: '',
    fitmentVehicle: '',
    excludedCount: 0,
    launchPlatform: false,
  })
})

test('a long part name is capped at the search field length', () => {
  const name = planPartName({ name: `coilover ${'kit '.repeat(40)}` })
  assert.equal(name.length, 80)
  assert.equal(name.startsWith('coilover kit'), true)
})
