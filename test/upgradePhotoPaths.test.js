import assert from 'node:assert/strict'
import test from 'node:test'
import { toUpgradePhotoPaths } from '../src/upgradePhotoPaths.js'

test('returns an empty array when no upgrade photos were added', () => {
  assert.deepEqual(toUpgradePhotoPaths({}), [])
  assert.deepEqual(toUpgradePhotoPaths(null), [])
  assert.deepEqual(toUpgradePhotoPaths({ 1: '' }), [])
})

test('keeps photo positions lined up with the recommendation index', () => {
  assert.deepEqual(
    toUpgradePhotoPaths({
      0: 'data:image/png;base64,aaa',
      2: 'data:image/png;base64,ccc',
    }),
    ['data:image/png;base64,aaa', '', 'data:image/png;base64,ccc']
  )
})

test('ignores non-string values and non-index keys', () => {
  assert.deepEqual(
    toUpgradePhotoPaths({
      1: 'data:image/png;base64,bbb',
      note: 'not a photo',
      3: { url: 'nope' },
    }),
    ['', 'data:image/png;base64,bbb']
  )
})
