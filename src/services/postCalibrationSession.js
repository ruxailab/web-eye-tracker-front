const STORAGE_PREFIX = 'eye-lab-post-calibration:'
const DB_NAME = 'eye-lab-post-calibration-db'
const STORE_NAME = 'sessions'
// IndexedDB outlives the tab, so records from closed tabs are removed after this long.
const MAX_AGE_MS = 24 * 60 * 60 * 1000

function storageKey(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) {
    throw new Error('Invalid post-calibration session ID')
  }
  return STORAGE_PREFIX + id
}

function validateSnapshot(snapshot) {
  if (snapshot?.version !== 1 || typeof snapshot.integrated !== 'boolean' ||
      !snapshot.calibration || !Array.isArray(snapshot.calibration.runtime?.usedPattern) ||
      !snapshot.calibration.runtime.usedPattern.length ||
      !Array.isArray(snapshot.calibration.runtime.circleIrisPoints) ||
      !Array.isArray(snapshot.calibration.runtime.calibPredictionPoints)) {
    throw new Error('Invalid post-calibration session')
  }
  return snapshot
}

function openSessionDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => {
      const db = req.result
      removeExpiredSessions(db)
        .catch((error) => console.error('Could not remove expired calibration sessions:', error))
        .then(() => resolve(db))
    }
    req.onerror = () => reject(req.error)
  })
}

function removeExpiredSessions(db) {
  const cutoff = Date.now() - MAX_AGE_MS
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const req = tx.objectStore(STORE_NAME).openCursor()
    req.onsuccess = () => {
      const cursor = req.result
      if (!cursor) return
      if (!(Number.isFinite(cursor.value?.savedAt) && cursor.value.savedAt > cutoff)) cursor.delete()
      cursor.continue()
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export function createPostCalibrationSessionId() {
  const bytes = new Uint8Array(16)
  window.crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function readPostCalibrationSession(id) {
  const key = storageKey(id)
  const db = await openSessionDb()
  if (!db) {
    const raw = sessionStorage.getItem(key)
    return raw ? validateSnapshot(JSON.parse(raw)) : null
  }
  // The snapshot is only reachable from the tab that stored it, as with sessionStorage.
  const tab = sessionStorage.getItem(key)
  if (!tab) {
    db.close()
    return null
  }
  const { integrationToken = null } = JSON.parse(tab)
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).get(key)
    req.onsuccess = () => {
      db.close()
      try {
        resolve(req.result ? validateSnapshot({ ...req.result, integrationToken }) : null)
      } catch (err) {
        reject(err)
      }
    }
    req.onerror = () => {
      db.close()
      reject(req.error)
    }
  })
}

export async function savePostCalibrationSession(id, snapshot) {
  const key = storageKey(id)
  const db = await openSessionDb()
  if (!db) {
    sessionStorage.removeItem(key)
    sessionStorage.setItem(key, JSON.stringify(snapshot))
    return
  }
  // The token stays in sessionStorage so it is never written to disk and ends with the tab.
  const record = { ...snapshot, integrationToken: null, savedAt: Date.now() }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const req = tx.objectStore(STORE_NAME).put(record, key)
    req.onsuccess = () => {
      db.close()
      try {
        sessionStorage.setItem(key, JSON.stringify({ integrationToken: snapshot.integrationToken ?? null }))
        resolve()
      } catch (err) {
        reject(err)
      }
    }
    req.onerror = () => {
      db.close()
      reject(req.error)
    }
  })
}

export async function clearPostCalibrationSession() {
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const key = sessionStorage.key(i)
    if (key?.startsWith(STORAGE_PREFIX)) sessionStorage.removeItem(key)
  }
  const db = await openSessionDb()
  if (!db) return
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const req = tx.objectStore(STORE_NAME).clear()
    req.onsuccess = () => {
      db.close()
      resolve()
    }
    req.onerror = () => {
      db.close()
      reject(req.error)
    }
  })
}
