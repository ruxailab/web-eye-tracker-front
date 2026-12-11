const STORAGE_PREFIX = 'eye-lab-post-calibration:'

function storageKey(id) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) {
    throw new Error('Invalid post-calibration session ID')
  }
  return STORAGE_PREFIX + id
}

export function createPostCalibrationSessionId() {
  const bytes = new Uint8Array(16)
  window.crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function readPostCalibrationSession(id) {
  const raw = sessionStorage.getItem(storageKey(id))
  if (!raw) return null
  const snapshot = JSON.parse(raw)
  if (snapshot?.version !== 1 || typeof snapshot.integrated !== 'boolean' ||
      !snapshot.calibration || !Array.isArray(snapshot.calibration.runtime?.usedPattern) ||
      !snapshot.calibration.runtime.usedPattern.length ||
      !Array.isArray(snapshot.calibration.runtime.circleIrisPoints) ||
      !Array.isArray(snapshot.calibration.runtime.calibPredictionPoints)) {
    throw new Error('Invalid post-calibration session')
  }
  return snapshot
}

export function savePostCalibrationSession(id, snapshot) {
  const key = storageKey(id)
  sessionStorage.removeItem(key)
  sessionStorage.setItem(key, JSON.stringify(snapshot))
}

export function clearPostCalibrationSession() {
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const key = sessionStorage.key(i)
    if (key?.startsWith(STORAGE_PREFIX)) sessionStorage.removeItem(key)
  }
}
