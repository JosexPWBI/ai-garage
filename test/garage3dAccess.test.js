import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_GARAGE_3D_OWNER_EMAILS,
  garage3dClosedTarget,
  garage3dOpenTarget,
  garage3dRequestedFromLocation,
  garage3dSavedOpen,
  isGarage3dOwner,
  parseGarage3dOwnerEmails,
  resolveGarage3dView,
} from '../src/garage3dAccess.js'

const JOSE = { email: 'jose@projectwebuiltit.com', app_metadata: {} }
const GMAIL = { email: 'projectwebuiltit@gmail.com', app_metadata: {} }

test('owner allowlist defaults to the two garage owner emails', () => {
  assert.deepEqual(parseGarage3dOwnerEmails(undefined), [
    'jose@projectwebuiltit.com',
    'projectwebuiltit@gmail.com',
  ])
  assert.deepEqual(parseGarage3dOwnerEmails(''), DEFAULT_GARAGE_3D_OWNER_EMAILS)
  assert.deepEqual(parseGarage3dOwnerEmails(' , , '), DEFAULT_GARAGE_3D_OWNER_EMAILS)
})

test('a comma-separated owner list replaces the defaults', () => {
  assert.deepEqual(
    parseGarage3dOwnerEmails(' Shop@Example.com, jose@projectwebuiltit.com '),
    ['shop@example.com', 'jose@projectwebuiltit.com']
  )
  assert.deepEqual(
    parseGarage3dOwnerEmails('not-an-email, shop@example.com'),
    ['shop@example.com']
  )
})

test('signed-in owner emails can open the 3D garage', () => {
  assert.equal(isGarage3dOwner(JOSE), true)
  assert.equal(isGarage3dOwner(GMAIL), true)
  assert.equal(isGarage3dOwner({ email: '  JOSE@ProjectWeBuiltIt.com ' }), true)
  assert.equal(isGarage3dOwner({ email: 'ProjectWeBuiltIt@Gmail.com' }), true)
})

test('guests and other accounts stay blocked', () => {
  assert.equal(isGarage3dOwner(null), false)
  assert.equal(isGarage3dOwner(undefined), false)
  assert.equal(isGarage3dOwner({}), false)
  assert.equal(isGarage3dOwner({ email: 'visitor@example.com' }), false)
  assert.equal(
    isGarage3dOwner({
      email: 'visitor@example.com',
      user_metadata: { role: 'owner' },
      app_metadata: { role: 'member' },
    }),
    false
  )
  assert.equal(
    isGarage3dOwner({ email: 'mechanic@example.com', app_metadata: { role: 'Owner' } }),
    false
  )
})

test('app_metadata.role owner is allowed and user_metadata.role is not', () => {
  assert.equal(
    isGarage3dOwner({
      email: 'mechanic@example.com',
      app_metadata: { role: 'owner' },
      user_metadata: { role: 'visitor' },
    }),
    true
  )
  assert.equal(
    isGarage3dOwner({
      app_metadata: { role: 'owner' },
    }),
    true
  )
  assert.equal(
    isGarage3dOwner({
      email: 'mechanic@example.com',
      user_metadata: { role: 'owner' },
    }),
    false
  )
})

test('a custom allowlist does not keep the default emails', () => {
  const emails = parseGarage3dOwnerEmails('shop@example.com')
  assert.equal(isGarage3dOwner(JOSE, emails), false)
  assert.equal(isGarage3dOwner({ email: 'shop@example.com' }, emails), true)
  assert.equal(
    isGarage3dOwner({ email: 'visitor@example.com', app_metadata: { role: 'owner' } }, emails),
    true
  )
})

test('direct viewer links and saved state resolve to construction unless the account is an owner', () => {
  assert.equal(resolveGarage3dView({ user: null, requested: true }), 'construction')
  assert.equal(
    resolveGarage3dView({ user: { email: 'visitor@example.com' }, requested: true }),
    'construction'
  )
  assert.equal(resolveGarage3dView({ user: JOSE, requested: true }), 'viewer')
  assert.equal(resolveGarage3dView({ user: GMAIL, requested: false }), 'available')
  assert.equal(resolveGarage3dView({ user: null, requested: false }), 'locked')
  assert.equal(
    resolveGarage3dView({
      user: { email: 'visitor@example.com', user_metadata: { role: 'owner' } },
      requested: true,
    }),
    'construction'
  )
})

test('viewer hashes and query params are recognized, and recovery links are not', () => {
  assert.equal(garage3dRequestedFromLocation({ hash: '#3d-garage', search: '' }), true)
  assert.equal(garage3dRequestedFromLocation({ hash: '#Garage-3D', search: '' }), true)
  assert.equal(garage3dRequestedFromLocation({ hash: '#viewer', search: '' }), true)
  assert.equal(garage3dRequestedFromLocation({ hash: '', search: '?view=3d' }), true)
  assert.equal(garage3dRequestedFromLocation({ hash: '', search: '?garage=garage3d' }), true)
  assert.equal(garage3dRequestedFromLocation({ hash: '', search: '?view=build' }), false)
  assert.equal(
    garage3dRequestedFromLocation({
      hash: '#access_token=abc&type=recovery',
      search: '',
    }),
    false
  )
  assert.equal(garage3dRequestedFromLocation(null), false)
})

test('saved viewer state is only the explicit open flag', () => {
  const saved = new Map([['pwbiGarage3dView', '1']])
  assert.equal(
    garage3dSavedOpen({ getItem: (key) => saved.get(key) ?? null }),
    true
  )
  assert.equal(
    garage3dSavedOpen({ getItem: () => '0' }),
    false
  )
  assert.equal(garage3dSavedOpen(null), false)
  assert.equal(
    garage3dSavedOpen({
      getItem() {
        throw new Error('blocked')
      },
    }),
    false
  )
})

test('viewer urls can be marked and cleared without dropping unrelated query params', () => {
  assert.equal(
    garage3dOpenTarget('https://ai-garage.onrender.com/build?tab=1'),
    '/build?tab=1#3d-garage'
  )
  assert.equal(garage3dClosedTarget('https://ai-garage.onrender.com/#3d-garage'), '/')
  assert.equal(
    garage3dClosedTarget('https://ai-garage.onrender.com/?view=viewer&year=2007'),
    '/?year=2007'
  )
  assert.equal(
    garage3dClosedTarget('https://ai-garage.onrender.com/#access_token=abc&type=recovery'),
    null
  )
  assert.equal(garage3dClosedTarget('https://ai-garage.onrender.com/'), null)
})
