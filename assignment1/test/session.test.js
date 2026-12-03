import test from 'node:test'
import assert from 'node:assert/strict'
import { SESSION_KEY, validateDisplayName, loadSession, saveSession, clearSession } from '../src/utils/session.js'

function memoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
}

test('display names are trimmed and support international text', () => {
  assert.equal(validateDisplayName('  سارة  '), 'سارة')
  assert.equal(validateDisplayName('Ada Lovelace'), 'Ada Lovelace')
})

test('invalid names are rejected before they can be saved', () => {
  for (const name of ['', '   ', null, 123, 'x'.repeat(41), 'A\nB', '\uD800']) {
    assert.throws(() => validateDisplayName(name), /display name/)
  }
})

test('a named demo session can be restored, with only display name and guest flag stored', () => {
  const storage = memoryStorage()
  const result = saveSession(' Ada ', false, storage)
  assert.equal(result.persisted, true)
  assert.deepEqual(loadSession(storage), { displayName: 'Ada', isGuest: false })
  assert.deepEqual(JSON.parse(storage.getItem(SESSION_KEY)), { displayName: 'Ada', isGuest: false })
})

test('guest sessions restore and logout removes only the application key', () => {
  const storage = memoryStorage()
  storage.setItem('unrelated', 'preserve')
  saveSession('Guest', true, storage)
  assert.deepEqual(loadSession(storage), { displayName: 'Guest', isGuest: true })
  assert.equal(clearSession(storage), true)
  assert.equal(loadSession(storage), null)
  assert.equal(storage.getItem('unrelated'), 'preserve')
})

test('corrupt and invalid stored session objects do not restore', () => {
  const storage = memoryStorage()
  for (const raw of ['{', 'null', '[]', '{}', '{"displayName":"", "isGuest":true}', '{"displayName":"Ada","isGuest":"yes"}']) {
    storage.setItem(SESSION_KEY, raw)
    assert.equal(loadSession(storage), null)
  }
})

test('unavailable storage permits an explicitly non-persistent demo and reports removal failure', () => {
  const denied = { getItem() { throw new Error('Denied') }, setItem() { throw new Error('Denied') }, removeItem() { throw new Error('Denied') } }
  assert.equal(loadSession(denied), null)
  assert.deepEqual(saveSession('Guest', true, denied), { session: { displayName: 'Guest', isGuest: true }, persisted: false })
  assert.equal(clearSession(denied), false)
})

test('markup-like names remain plain data rather than being interpreted or stripped', () => {
  const storage = memoryStorage()
  const name = '<img src=x onerror=alert(1)>'
  saveSession(name, false, storage)
  assert.equal(loadSession(storage).displayName, name)
})
