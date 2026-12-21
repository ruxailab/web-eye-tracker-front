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

function compactSnapshot(snapshot) {
  const models = snapshot?.predict?.calibValidationResult?.model_comparison?.models
  if (!Array.isArray(models)) return snapshot
  return {
    ...snapshot,
    predict: {
      ...snapshot.predict,
      calibValidationResult: {
        ...snapshot.predict.calibValidationResult,
        model_comparison: {
          ...snapshot.predict.calibValidationResult.model_comparison,
          models: models.map((m) => {
            const copy = { ...m }
            if (copy.stratified_80_20?.points_map) {
              const rest = { ...copy.stratified_80_20 }
              delete rest.points_map
              copy.stratified_80_20 = rest
            }
            if (copy.leave_one_point_out?.points_map) {
              const rest = { ...copy.leave_one_point_out }
              delete rest.points_map
              copy.leave_one_point_out = rest
            }
            return copy
          }),
        },
      },
    },
  }
}

export function savePostCalibrationSession(id, snapshot) {
  const key = storageKey(id)
  sessionStorage.removeItem(key)
  sessionStorage.setItem(key, JSON.stringify(compactSnapshot(snapshot)))
}

export function clearPostCalibrationSession() {
  for (let i = sessionStorage.length - 1; i >= 0; i--) {
    const key = sessionStorage.key(i)
    if (key?.startsWith(STORAGE_PREFIX)) sessionStorage.removeItem(key)
  }
}
