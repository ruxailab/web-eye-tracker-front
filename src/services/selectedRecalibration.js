const headFields = [
  'norm_lx', 'norm_ly', 'norm_rx', 'norm_ry', 'head_yaw', 'head_pitch', 'head_roll',
]

// Training and validation samples are stored in pattern order with the same number of samples
// per point. Validation samples carry no target, so their point is known only by that position.
export function planSelectedRecalibration(runtime, selection) {
  const pattern = runtime?.usedPattern
  const training = runtime?.circleIrisPoints
  const validation = runtime?.calibPredictionPoints
  const screen = runtime?.sourceScreen
  if (![pattern, training, validation, selection].every(Array.isArray) || !pattern.length) return null
  if (!(screen?.width > 0) || !(screen?.height > 0)) return null

  const samplesPerPoint = training.length / pattern.length
  if (!Number.isInteger(samplesPerPoint) || samplesPerPoint < 1 ||
      validation.length !== training.length) return null
  const inPatternOrder = training.every((sample, i) => {
    const point = pattern[Math.floor(i / samplesPerPoint)]
    return sample?.point_x === point.x && sample.point_y === point.y
  })
  if (!inPatternOrder) return null

  const indexes = pattern.map((_, i) => i).filter((i) =>
    selection.some((point) => point.x === pattern[i].x && point.y === pattern[i].y)
  )
  if (!indexes.length) return null
  return {
    indexes,
    samplesPerPoint,
    screen: { width: screen.width, height: screen.height },
    points: indexes.map((i) => ({ x: pattern[i].x, y: pattern[i].y })),
  }
}

// The backend leaves a point out of a successful response when it has no prediction left for it.
export function hasUsablePredictions(predictions, points) {
  const key = (value) => value.toString().split('.')[0]
  const usable = (values) => Array.isArray(values) && values.length > 0 && values.every(Number.isFinite)
  return points.every(({ x, y }) => {
    const result = predictions[key(x)]?.[key(y)]
    return usable(result?.predicted_x) && usable(result.predicted_y) && Number.isFinite(result.Accuracy)
  })
}

function replaceSamples(existing, captured, { indexes, samplesPerPoint }) {
  if (captured.length !== indexes.length * samplesPerPoint) {
    throw new Error('Unexpected number of recalibrated samples')
  }
  const kept = existing.filter((_, i) => !indexes.includes(Math.floor(i / samplesPerPoint)))
  // Older calibrations have no head features, and a model cannot be trained on a mix of both.
  const missing = headFields.filter((field) => kept.some((sample) => sample[field] === undefined))
  return existing.map((sample, i) => {
    const position = indexes.indexOf(Math.floor(i / samplesPerPoint))
    if (position === -1) return { ...sample }
    const replacement = { ...captured[position * samplesPerPoint + i % samplesPerPoint] }
    missing.forEach((field) => delete replacement[field])
    return replacement
  })
}

export function mergeSelectedRecalibration(runtime, captured, plan) {
  return {
    usedPattern: runtime.usedPattern.map((point, i) => {
      const position = plan.indexes.indexOf(i)
      return position === -1 ? { ...point } : { ...point, data: captured.usedPattern[position].data }
    }),
    circleIrisPoints: replaceSamples(runtime.circleIrisPoints, captured.circleIrisPoints, plan),
    calibPredictionPoints: replaceSamples(
      runtime.calibPredictionPoints, captured.calibPredictionPoints, plan
    ),
  }
}
