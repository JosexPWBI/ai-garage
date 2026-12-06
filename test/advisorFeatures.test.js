import assert from 'node:assert/strict'
import test from 'node:test'
import {
  adviceForInsert,
  isMissingAdviceColumn,
  isMissingVehicleSpecColumn,
} from '../src/buildAdvice.js'
import {
  GUEST_ADVICE_LIMIT,
  GUEST_USES_KEY,
  countGuestUse,
  createGuestLimiter,
  guestUsesLeft,
} from '../src/guestAdviceLimit.js'
import { parseAdvisorAdvice } from '../src/parseAdvisorAdvice.js'
import vehicleData from '../src/VehicleData.js'
import { findVehicleProfile } from '../src/vehicleProfile.js'

test('horsepower assessment is its own section, not part of the last upgrade', () => {
  const parsed = parseAdvisorAdvice(`
### PWBI AI Garage Advisor

**Advisor Summary**

A practical daily plan.

**Recommended Upgrades**

1. Tires
- Better grip.
2. Brakes
- Shorter stops.
5. Appearance
- Last upgrade detail.
**Horsepower Assessment**

Requested 220 HP is realistic for this budget.
A realistic range is 180 to 210 HP.

**Modification to Wait On**

Wait on a turbo kit.
`)

  assert.deepEqual(
    parsed.upgradeCards.map((card) => card.title),
    ['1. Tires', '2. Brakes', '5. Appearance']
  )
  assert.deepEqual(parsed.upgradeCards[2].details, ['- Last upgrade detail.'])
  assert.deepEqual(parsed.horsepowerLines, [
    'Requested 220 HP is realistic for this budget.',
    'A realistic range is 180 to 210 HP.',
  ])
  assert.deepEqual(parsed.warningLines, ['Wait on a turbo kit.'])
  assert.deepEqual(parsed.summaryLines, ['A practical daily plan.'])
})

test('advice without a horsepower heading keeps the upgrade list intact', () => {
  const parsed = parseAdvisorAdvice(`
Advisor Summary
Summary line.
Recommended Upgrades
1. Tires
Grip.
Modification to Wait On
Wait on power.
`)

  assert.equal(parsed.horsepowerLines.length, 0)
  assert.deepEqual(parsed.upgradeCards[0].details, ['Grip.'])
  assert.deepEqual(parsed.warningLines, ['Wait on power.'])
})

test('saved advice is trimmed and a missing column is recognizable', () => {
  assert.equal(adviceForInsert('  Plan  '), 'Plan')
  assert.equal(adviceForInsert('   '), '')
  assert.equal(adviceForInsert(null), '')
  assert.equal(
    isMissingAdviceColumn({
      message: "Could not find the 'ai_advice' column of 'Builds' in the schema cache",
    }),
    true
  )
  assert.equal(isMissingAdviceColumn({ message: 'permission denied' }), false)
  assert.equal(
    isMissingVehicleSpecColumn({
      message: "Could not find the 'engine' column of 'Builds' in the schema cache",
    }),
    true
  )
  assert.equal(isMissingVehicleSpecColumn({ message: 'permission denied' }), false)
})

test('guests have five builds stored in the browser', () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }

  assert.equal(GUEST_ADVICE_LIMIT, 5)
  assert.equal(guestUsesLeft(storage), 5)
  countGuestUse(storage)
  assert.equal(values.get(GUEST_USES_KEY), '1')
  assert.equal(guestUsesLeft(storage), 4)
  assert.equal(
    guestUsesLeft({
      getItem() {
        throw new Error('blocked')
      },
    }),
    5
  )
})

test('the server guest limiter is five per visitor and does not reset inside the process', () => {
  const consume = createGuestLimiter({ limit: 5 })

  for (let i = 0; i < 5; i += 1) {
    assert.equal(consume('10.0.0.8').allowed, true)
  }

  assert.equal(consume('10.0.0.8').allowed, false)
  assert.equal(consume('10.0.0.9').allowed, true)
})

test('Accord EX uses the Accord profile, including Jose\'s 2004 car', () => {
  const profile = findVehicleProfile(vehicleData, {
    make: 'Honda',
    model: 'Accord EX',
  })

  assert.equal(profile.model, 'Accord')
  assert.deepEqual(profile.priorities['Daily Driver'], [
    'Maintenance refresh',
    'Quality tires',
    'Brake refresh',
    'Suspension bushings and mounts',
  ])
  assert.equal(
    findVehicleProfile(vehicleData, { make: 'Mazda', model: 'Miata' }).model,
    'Miata'
  )
})
