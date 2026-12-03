export const SESSION_KEY = 'dependencyguard.demo-session'

export function validateDisplayName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 40 ||
      !value.isWellFormed() || /[\x00-\x1f\x7f]/.test(value)) {
    throw new Error('Enter a display name of 1–40 characters, without control characters.')
  }
  return value.trim()
}

export function loadSession(storage) {
  try {
    const session = JSON.parse((storage ?? globalThis.sessionStorage).getItem(SESSION_KEY))
    if (!session || typeof session.isGuest !== 'boolean') return null
    return { displayName: validateDisplayName(session.displayName), isGuest: session.isGuest }
  } catch {
    return null
  }
}

export function saveSession(displayName, isGuest = false, storage) {
  const session = { displayName: validateDisplayName(displayName), isGuest: Boolean(isGuest) }
  try {
    (storage ?? globalThis.sessionStorage).setItem(SESSION_KEY, JSON.stringify(session))
    return { session, persisted: true }
  } catch {
    return { session, persisted: false }
  }
}

export function clearSession(storage) {
  try {
    (storage ?? globalThis.sessionStorage).removeItem(SESSION_KEY)
    return true
  } catch {
    return false
  }
}
