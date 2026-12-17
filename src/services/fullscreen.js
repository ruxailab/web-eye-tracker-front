export function isFullscreen() {
  return !!(
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement
  )
}

export function requestFullscreen(element = document.documentElement) {
  if (element.requestFullscreen) return element.requestFullscreen()
  if (element.mozRequestFullScreen) return element.mozRequestFullScreen()
  if (element.webkitRequestFullscreen) return element.webkitRequestFullscreen()
  if (element.msRequestFullscreen) return element.msRequestFullscreen()
  return Promise.reject(new Error('Fullscreen API not supported'))
}
