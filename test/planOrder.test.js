import assert from 'node:assert/strict'
import test from 'node:test'
import {
  planLineOrder,
  recommendationsForSave,
  recommendationsFromStored,
  recommendationsKeptFromSave,
  savedBuildsForBackup,
} from '../src/planOrder.js'
import { planPartFocus, planPartName } from '../src/vendorPart.js'

const NOTE = 'SCITOO front+rear kit, ordered Dec 9, arriving Dec 18'

test('an ordered plan line is struck through, badged, and can carry a note', () => {
  assert.deepEqual(
    planLineOrder({
      name: 'Sport suspension',
      ordered: true,
      orderedNote: `  ${NOTE}  `,
    }),
    {
      ordered: true,
      orderedNote: NOTE,
      badge: 'Ordered',
      nameClassName: 'plan-line-name plan-line-name-with-status',
    }
  )

  assert.deepEqual(planLineOrder({ name: 'Sport suspension', ordered: true }), {
    ordered: true,
    orderedNote: '',
    badge: 'Ordered',
    nameClassName: 'plan-line-name plan-line-name-with-status',
  })

  assert.equal(planLineOrder({ ordered: true, orderedNote: '   ' }).orderedNote, '')
  assert.equal(
    planLineOrder({ ordered: true, orderedNote: 12 }).orderedNote,
    ''
  )
})

test('lines without an ordered flag keep the plain plan-line name', () => {
  const plain = {
    ordered: false,
    orderedNote: '',
    badge: '',
    nameClassName: 'plan-line-name',
  }

  assert.deepEqual(planLineOrder({ name: 'Brake upgrade', percent: 15 }), plain)
  assert.deepEqual(
    planLineOrder({ name: 'Brake upgrade', ordered: false, orderedNote: NOTE }),
    plain
  )
  assert.deepEqual(planLineOrder({ name: 'Brake upgrade', ordered: 'true' }), plain)
  assert.deepEqual(planLineOrder({ name: 'Brake upgrade', ordered: 1 }), plain)
  assert.deepEqual(planLineOrder(null), plain)
})

test('ordering a line does not change the part name used for Find this part', () => {
  const recommendation = {
    name: ' Sport suspension ',
    budget: 250,
    percent: 25,
    reason: 'Handling',
    ordered: true,
    orderedNote: NOTE,
  }

  assert.equal(planPartName(recommendation), 'Sport suspension')
  assert.equal(
    planPartFocus(
      { year: '2004', make: 'Honda', model: 'Civic' },
      recommendation
    )?.part,
    'Sport suspension'
  )
})

test('saving a build keeps ordered fields and still stores the percent budget', () => {
  const saved = recommendationsForSave(
    [
      {
        name: 'Sport suspension',
        percent: 25,
        reason: 'Handling',
        ordered: true,
        orderedNote: NOTE,
      },
      {
        name: 'Brake upgrade',
        percent: 15,
        reason: 'Stopping',
        budget: 5,
      },
    ],
    1000
  )

  assert.deepEqual(saved, [
    {
      name: 'Sport suspension',
      percent: 25,
      reason: 'Handling',
      ordered: true,
      orderedNote: NOTE,
      budget: 250,
    },
    {
      name: 'Brake upgrade',
      percent: 15,
      reason: 'Stopping',
      budget: 150,
    },
  ])
  assert.equal('ordered' in saved[1], false)
  assert.equal('orderedNote' in saved[1], false)
})

test('a saved row that dropped order fields is restored from the payload that was sent', () => {
  const sent = recommendationsForSave(
    [
      {
        name: 'Sport suspension',
        percent: 25,
        reason: 'Handling',
        ordered: true,
        orderedNote: NOTE,
      },
    ],
    1000
  )
  const echoed = sent.map((item) => {
    const rest = { ...item }
    delete rest.ordered
    delete rest.orderedNote
    return rest
  })

  assert.deepEqual(recommendationsKeptFromSave(echoed, sent), sent)
  assert.deepEqual(recommendationsKeptFromSave(null, sent), sent)
  assert.deepEqual(recommendationsKeptFromSave(sent, echoed), sent)
})

test('loading stored recommendations and the local backup keep order fields', () => {
  const builds = [
    {
      id: 'b1',
      year: '2004',
      make: 'Honda',
      recommendations: [
        {
          name: 'Sport suspension',
          budget: 250,
          percent: 25,
          reason: 'Handling',
          ordered: true,
          orderedNote: NOTE,
        },
        {
          name: 'Brake upgrade',
          budget: 150,
          percent: 15,
          reason: 'Stopping',
        },
        null,
      ],
    },
    { id: 'b2', notes: 'no plan yet' },
  ]

  const loaded = recommendationsFromStored(builds[0].recommendations)
  assert.equal(loaded[0].ordered, true)
  assert.equal(loaded[0].orderedNote, NOTE)
  assert.equal('ordered' in loaded[1], false)
  assert.equal(loaded[2], null)
  assert.deepEqual(loaded[1], builds[0].recommendations[1])

  const backup = savedBuildsForBackup(builds)
  const stored = JSON.parse(JSON.stringify(backup))

  assert.equal(stored[0].recommendations[0].ordered, true)
  assert.equal(stored[0].recommendations[0].orderedNote, NOTE)
  assert.equal('ordered' in stored[0].recommendations[1], false)
  assert.equal('orderedNote' in stored[0].recommendations[1], false)
  assert.deepEqual(stored[1], builds[1])
  assert.equal(backup[1], builds[1])
  assert.equal(savedBuildsForBackup(null), null)
  assert.equal(recommendationsFromStored(null), null)
})
