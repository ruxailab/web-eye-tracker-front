import Vue from 'vue'
import VueRouter from 'vue-router'
import store from '@/store/index'
import firebase from 'firebase/app'
import 'firebase/auth'
import { envConfig } from '@/config/environment'
import { readPostCalibrationSession } from '@/services/postCalibrationSession'
import LandingPage from '@/views/LandingPage.vue'
import Login from '@/views/Login'
import Dashboard from '@/views/Dashboard'
import Calibration from '@/views/CalibrationCard'
import CameraConfig from '@/views/CameraConfiguration'
import DoubleCalibrationRecord from '@/views/DoubleCalibrationRecord'
import PostCalibration from '@/views/PostCalibration'
import CalibrationConfig from '@/views/CalibrationConfig'

Vue.use(VueRouter)

const routes = [
  {
    path: '/',
    name: 'LandingPage',
    component: LandingPage,
  },
  {
    path: '/login',
    name: 'Login',
    component: Login,
  },
  {
    path: '/dashboard',
    name: 'Dashboard',
    component: Dashboard,
  },
  {
    path: '/calibration',
    name: 'calibration',
    component: Calibration,
  },
  {
    path: '/calibration/camera',
    name: 'camera',
    component: CameraConfig,
  },
  {
    path: '/calibration/record',
    name: 'calibrationRecord',
    component: DoubleCalibrationRecord
  },
  {
    path: '/postCalibration',
    name: 'postCalibration',
    component: PostCalibration,
  },
  {
    path: '/calibration/configuration',
    name: 'calibrationConfig',
    component: CalibrationConfig
  },
]

const router = new VueRouter({
  mode: 'history',
  base: process.env.BASE_URL,
  routes
})

function waitForUser() {
  return new Promise((resolve, reject) => {
    const unsubscribe = firebase.auth().onAuthStateChanged((user) => {
      unsubscribe()
      resolve(user)
    }, reject)
  })
}

function receiveIntegrationToken() {
  return new Promise((resolve, reject) => {
    if (!window.opener || !envConfig.ruxailabAppUrl) {
      reject(new Error('RUXAILAB integration is not configured'))
      return
    }
    let origin
    try {
      origin = new URL(envConfig.ruxailabAppUrl).origin
    } catch (error) {
      reject(error)
      return
    }
    const cleanup = () => {
      clearInterval(interval)
      clearTimeout(timeout)
      window.removeEventListener('message', onMessage)
    }
    const onMessage = (event) => {
      if (event.origin !== origin || event.source !== window.opener ||
          event.data?.type !== 'EYE_LAB_AUTHORIZATION' ||
          !/^[a-f0-9]{64}$/.test(event.data.token)) return
      cleanup()
      resolve(event.data.token)
    }
    const ready = () => window.opener.postMessage({ type: 'EYE_LAB_READY' }, origin)
    window.addEventListener('message', onMessage)
    const interval = setInterval(ready, 500)
    const timeout = setTimeout(() => {
      cleanup()
      reject(new Error('RUXAILAB authorization timed out'))
    }, 30000)
    ready()
  })
}

router.beforeEach(async (to, from, next) => {
  if (to.path === '/' || to.path === '/login') return next()
  if (to.path === '/postCalibration' && to.query.redirectingToRuxailab === 'true' &&
      (to.query.session || !store.state.calibration.integrationToken)) {
    try {
      const snapshot = readPostCalibrationSession(to.query.session)
      if (!snapshot?.integrated || !/^[a-f0-9]{64}$/.test(snapshot.integrationToken || '')) {
        throw new Error('Integration session is unavailable')
      }
      store.commit('setIntegrationToken', snapshot.integrationToken)
    } catch (error) {
      console.error('Could not restore RUXAILAB calibration:', error)
      return next({ path: '/login', query: { error: 'integration' } })
    }
  }
  if (to.path === '/calibration/camera' && to.query.auth && to.query.test &&
      !store.state.calibration.integrationToken) {
    try {
      const token = await receiveIntegrationToken()
      store.commit('setIntegrationToken', token)
      return next()
    } catch (error) {
      console.error('RUXAILAB authorization failed:', error)
      return next({ path: '/login', query: { error: 'integration' } })
    }
  }
  if (store.state.calibration.integrationToken &&
      (['/calibration/camera', '/calibration/record'].includes(to.path) ||
       (to.path === '/postCalibration' && to.query.redirectingToRuxailab === 'true'))) return next()
  try {
    const user = await waitForUser()
    if (user && !user.isAnonymous) return next()
    return next({ path: '/login', query: { redirect: to.fullPath } })
  } catch (error) {
    console.error('Could not restore authentication:', error)
    return next({ path: '/login', query: { error: 'auth' } })
  }
})

export default router
