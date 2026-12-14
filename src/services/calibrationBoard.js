export function calibrationBounds(pattern, overlay, frame) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const include = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  if (frame && Number.isFinite(frame.width) && frame.width > 0 &&
      Number.isFinite(frame.height) && frame.height > 0) {
    include(0, 0)
    include(frame.width, frame.height)
  }
  for (const point of [...pattern, ...overlay]) {
    include(point.x, point.y)
    const xs = point.predictionX || []
    const ys = point.predictionY || []
    for (let i = 0; i < Math.min(xs.length, ys.length); i++) include(xs[i], ys[i])
  }
  if (!Number.isFinite(minX)) return null
  return { minX: minX - 30, minY: minY - 30, maxX: maxX + 30, maxY: maxY + 30 }
}

export function fitCalibrationBounds(bounds, width, height) {
  if (!bounds || width <= 0 || height <= 0) return null
  const padding = Math.min(24, width / 4, height / 4)
  const zoom = Math.min((width - 2 * padding) / (bounds.maxX - bounds.minX),
    (height - 2 * padding) / (bounds.maxY - bounds.minY))
  return {
    zoom,
    x: (width - (bounds.minX + bounds.maxX) * zoom) / 2,
    y: (height - (bounds.minY + bounds.maxY) * zoom) / 2,
  }
}

export function zoomCalibrationView(view, x, y, zoom) {
  return {
    zoom,
    x: x - (x - view.x) * zoom / view.zoom,
    y: y - (y - view.y) * zoom / view.zoom,
  }
}

export function calibrationWorldPoint(view, x, y) {
  return { x: (x - view.x) / view.zoom, y: (y - view.y) / view.zoom }
}
