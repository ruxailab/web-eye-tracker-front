const STORAGE_PREFIX = 'eye-lab-post-calibration:'
const DB_NAME = 'eye-lab-post-calibration-db'
const STORE_NAME = 'sessions'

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
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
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
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).get(key)
    req.onsuccess = () => {
      db.close()
      try {
        resolve(req.result ? validateSnapshot(req.result) : null)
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
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const req = tx.objectStore(STORE_NAME).put(snapshot, key)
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
