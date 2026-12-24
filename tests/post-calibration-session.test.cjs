const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');
const compiler = require('vue-template-compiler');

function loadModule(filename, source, dependencies = {}) {
  const compiled = babel.transformSync(source, {
    filename, configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (id) => Object.prototype.hasOwnProperty.call(dependencies, id)
    ? dependencies[id] : require(id);
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const serviceFile = path.resolve(__dirname, '../src/services/postCalibrationSession.js');
const session = loadModule(serviceFile, fs.readFileSync(serviceFile, 'utf8'));
const boardFile = path.resolve(__dirname, '../src/services/calibrationBoard.js');
const board = loadModule(boardFile, fs.readFileSync(boardFile, 'utf8'));
const sessionId = '1'.repeat(32);

function loadView(user, fullscreen = { isFullscreen: () => true, requestFullscreen: async () => {} }) {
  const filename = path.resolve(__dirname, '../src/views/PostCalibration.vue');
  const source = compiler.parseComponent(fs.readFileSync(filename, 'utf8')).script.content;
  return loadModule(filename, source, {
    '@/components/calibration/PointModal.vue': {},
    '@/components/calibration/ConfigModal.vue': {},
    '@/components/calibration/ModelComparisonPanel.vue': {},
    '@/services/postCalibrationSession': session,
    '@/services/calibrationBoard': board,
    '@/services/fullscreen': fullscreen,
    'firebase/app': { auth: () => ({ currentUser: user.current }) },
    'firebase/auth': {},
  }).default;
}

function loadConfigModal() {
  const filename = path.resolve(__dirname, '../src/components/calibration/ConfigModal.vue');
  const component = compiler.parseComponent(fs.readFileSync(filename, 'utf8'));
  const options = loadModule(filename, component.script.content, {
    '@/components/general/Slider.vue': {},
  }).default;
  return { ...options, ...compiler.compileToFunctions(component.template.content) };
}

function memoryStorage() {
  const entries = new Map();
  return {
    get length() { return entries.size; },
    key: (index) => Array.from(entries.keys())[index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
}

function makeStore(calibration = {}) {
  const store = { state: { calibration, predict: {} } };
  store.commit = (name, value) => {
    if (name === 'setCalibrationConfig') Object.assign(store.state.calibration, value);
    if (name === 'setCalibName') store.state.calibration.calibName = value;
    if (name === 'setStudyId') store.state.calibration.studyId = value;
    if (name === 'setUserId') store.state.calibration.userId = value;
    if (name === 'setRuntimeData') store.state.calibration.runtime = value;
    if (name === 'setCalibrationPattern') store.state.calibration.runtime.usedPattern = value;
    if (name === 'setCalibValidationResult') store.state.predict.calibValidationResult = value;
    if (name === 'setIntegrationToken') store.state.calibration.integrationToken = value;
    if (name === 'setFromDashboard') store.state.calibration.fromDashboard = value;
  };
  return store;
}

function calibration(fromDashboard = false) {
  return {
    calibName: 'example', userId: 'owner', studyId: 'study',
    fromDashboard, integrationToken: 'a'.repeat(64), calibrations: [{ id: 'excluded' }],
    sourceCalibration: { id: 'original', source: 'standalone', userId: 'user-1', studyId: null },
    runtime: {
      usedPattern: [{ x: 10, y: 20, predictionX: [12], predictionY: [22] }],
      circleIrisPoints: [{ left_iris_x: 0.1 }],
      calibPredictionPoints: [{ left_iris_x: 0.2 }],
      sourceScreen: { width: 100, height: 100 },
    },
  };
}

test('restores saved and unsaved standalone data only for the same signed-in user', async () => {
  global.sessionStorage = memoryStorage();
  const user = { current: { uid: 'user-1', isAnonymous: false } };
  const methods = loadView(user).methods;
  for (const fromDashboard of [false, true]) {
    const original = calibration(fromDashboard);
    const result = { model_comparison: { models: ['model'] } };
    const view = {
      $store: makeStore(original), redirectingToRuxailab: false,
      calibValidationResult: result, sentToRuxailab: false, sessionId,
    };
    await methods.persistSession.call(view);
    const saved = await session.readPostCalibrationSession(sessionId);
    assert.equal(saved.uid, 'user-1');
    assert.equal(saved.integrationToken, null);
    assert.equal('calibrations' in saved.calibration, false);
    assert.equal('integrationToken' in saved.calibration, false);

    const restored = { $store: makeStore(), redirectingToRuxailab: false, sessionId };
    await methods.restoreSession.call(restored);
    assert.deepEqual(restored.$store.state.calibration.runtime, original.runtime);
    assert.equal(restored.$store.state.calibration.fromDashboard, fromDashboard);
    assert.deepEqual(restored.$store.state.calibration.sourceCalibration, original.sourceCalibration);
    assert.deepEqual(restored.$store.state.predict.calibValidationResult, result);
  }
  user.current = { uid: 'user-2', isAnonymous: false };
  await assert.rejects(() => methods.restoreSession.call({
    $store: makeStore(), redirectingToRuxailab: false, sessionId,
  }), /matching calibration session/);
  await session.clearPostCalibrationSession();
  assert.equal(await session.readPostCalibrationSession(sessionId), null);
});

test('legacy standalone sessions without origin cannot accidentally create a duplicate', async () => {
  global.sessionStorage = memoryStorage();
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  const oldCalibration = calibration();
  delete oldCalibration.sourceCalibration;
  await session.savePostCalibrationSession(sessionId, {
    version: 1, integrated: false, uid: 'user-1', integrationToken: null,
    sentToRuxailab: false, calibration: oldCalibration, result: null,
  });
  const store = makeStore();
  const view = {
    $store: store, redirectingToRuxailab: false, sessionId,
    savingCalib: false, fromDashboard: false,
    get sourceCalibration() { return this.$store.state.calibration.sourceCalibration; },
  };
  await methods.restoreSession.call(view);
  store.dispatch = () => { throw new Error('must not save'); };
  await methods.saveCalib.call(view);
  assert.match(view.saveError, /older session cannot be saved safely/);
});

test('saving standalone results prevents duplicates and retains saved status if navigation fails', async () => {
  global.sessionStorage = memoryStorage();
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  const store = makeStore(calibration());
  let resolveSave;
  let calls = 0;
  store.dispatch = () => {
    calls++;
    return new Promise((resolve) => { resolveSave = resolve; });
  };
  const view = {
    $store: store, redirectingToRuxailab: false, savingCalib: false, sessionId,
    calibValidationResult: null, sentToRuxailab: false, saveError: '',
    get fromDashboard() { return this.$store.state.calibration.fromDashboard; },
    $router: { push: async () => { throw new Error('navigation failed'); } },
  };
  view.persistSession = methods.persistSession.bind(view);
  const previousError = console.error;
  console.error = () => {};
  try {
    const saving = methods.saveCalib.call(view);
    await methods.saveCalib.call(view);
    assert.equal(calls, 1);
    resolveSave();
    await saving;
  } finally {
    console.error = previousError;
  }
  assert.equal(view.fromDashboard, true);
  assert.equal(view.savingCalib, false);
  assert.match(view.saveError, /Calibration saved/);
  assert.equal((await session.readPostCalibrationSession(sessionId)).calibration.fromDashboard, true);
  await methods.saveCalib.call(view);
  assert.equal(calls, 1);
});

test('a failed standalone save remains retryable and reports the error', async () => {
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  const view = {
    savingCalib: false, fromDashboard: false, redirectingToRuxailab: false, saveError: '',
    $store: { dispatch: async () => { throw new Error('save failed'); } },
  };
  const previousError = console.error;
  console.error = () => {};
  try {
    await methods.saveCalib.call(view);
  } finally {
    console.error = previousError;
  }
  assert.equal(view.savingCalib, false);
  assert.match(view.saveError, /Could not save calibration/);
  assert.equal(view.fromDashboard, false);
});

test('a successful standalone save opens My Calibrations', async () => {
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  const store = makeStore(calibration());
  let destination;
  store.dispatch = async (action) => assert.equal(action, 'saveCalib');
  const view = {
    $store: store, redirectingToRuxailab: false, savingCalib: false,
    get fromDashboard() { return this.$store.state.calibration.fromDashboard; },
    persistSession: () => true,
    $router: { push: async (path) => { destination = path; } },
  };
  await methods.saveCalib.call(view);
  assert.equal(destination, '/dashboard');
  assert.equal(view.fromDashboard, true);
  assert.equal(view.savingCalib, false);
});

test('recalibration opens recording regardless of navigation history', async () => {
  const Vue = require('vue');
  const Router = require('vue-router');
  Vue.use(Router);
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  for (const previous of [null, '/dashboard', '/calibration/record']) {
    const router = new Router({
      mode: 'abstract',
      routes: ['/dashboard', '/calibration/record', '/postCalibration']
        .map((path) => ({ path, component: {} })),
    });
    if (previous) await router.push(previous);
    await router.push('/postCalibration?session=abc');
    const view = {
      $router: router, $store: { state: { calibration: { pointNumber: 5 } } },
      savingCalib: false, recalibrating: false, recalibrationError: '',
    };
    await methods.recalibrate.call(view);
    assert.equal(router.currentRoute.path, '/calibration/record');
    assert.equal(view.recalibrationError, '');
    assert.equal(view.recalibrating, false);
  }
});

test('recalibration blocks study, foreign and unidentified saved calibrations', async () => {
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  let navigations = 0;
  const view = {
    fromDashboard: true, sourceCalibration: null,
    $router: { push: async () => { navigations++; } },
    $store: { state: { calibration: { pointNumber: 5 } } },
    savingCalib: false, recalibrating: false, recalibrationError: '',
  };
  await methods.recalibrate.call(view);
  assert.match(view.recalibrationError, /Reopen/);
  for (const source of [
    { id: 'study', source: 'study', studyId: 'study-1', userId: 'user-1' },
    { id: 'other', source: 'standalone', studyId: null, userId: 'user-2' },
  ]) {
    view.sourceCalibration = source;
    await methods.recalibrate.call(view);
    assert.match(view.recalibrationError, /Only your own standalone/);
  }
  assert.equal(navigations, 0);
  view.sourceCalibration = { id: 'original', source: 'standalone', studyId: null, userId: 'user-1' };
  await methods.recalibrate.call(view);
  assert.equal(navigations, 1);
});

test('recalibration reports invalid point counts or navigation failures', async () => {
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  let calls = 0;
  const view = {
    $store: { state: { calibration: { pointNumber: null } } },
    $router: { push: async () => { calls++; throw new Error('navigation failed'); } },
    savingCalib: false, recalibrating: false, recalibrationError: '',
  };
  await methods.recalibrate.call(view);
  assert.equal(calls, 0);
  assert.match(view.recalibrationError, /supported point count/);
  view.$store.state.calibration.pointNumber = '5';
  const previousError = console.error;
  console.error = () => {};
  try {
    await methods.recalibrate.call(view);
  } finally {
    console.error = previousError;
  }
  assert.equal(calls, 1);
  assert.match(view.recalibrationError, /Could not start recalibration/);
  assert.equal(view.recalibrating, false);
});

test('recalibration requests fullscreen before navigating and reports denial', async () => {
  let fullscreen = false;
  let deny = false;
  const actions = [];
  const methods = loadView({ current: null }, {
    isFullscreen: () => fullscreen,
    requestFullscreen: () => {
      actions.push('fullscreen');
      if (deny) return Promise.reject(new Error('blocked'));
      fullscreen = true;
      return Promise.resolve();
    },
  }).methods;
  const view = {
    $store: { state: { calibration: { pointNumber: 5 } } },
    $router: { push: async () => { actions.push('navigate'); } },
    savingCalib: false, recalibrating: false, recalibrationError: '',
  };
  const starting = methods.recalibrate.call(view);
  assert.deepEqual(actions, ['fullscreen']);
  await starting;
  assert.deepEqual(actions, ['fullscreen', 'navigate']);

  actions.length = 0;
  fullscreen = false;
  deny = true;
  const previousError = console.error;
  console.error = () => {};
  try {
    await methods.recalibrate.call(view);
  } finally {
    console.error = previousError;
  }
  assert.deepEqual(actions, ['fullscreen']);
  assert.match(view.recalibrationError, /Could not enter fullscreen/);
  assert.equal(view.recalibrating, false);
});

test('fullscreen helper handles standard and prefixed browser APIs', async () => {
  const filename = path.resolve(__dirname, '../src/services/fullscreen.js');
  const fullscreen = loadModule(filename, fs.readFileSync(filename, 'utf8'));
  const previousDocument = global.document;
  let calls = 0;
  global.document = {
    fullscreenElement: null,
    documentElement: { requestFullscreen: async () => { calls++; } },
  };
  try {
    assert.equal(fullscreen.isFullscreen(), false);
    await fullscreen.requestFullscreen();
    global.document = {
      webkitFullscreenElement: {},
      documentElement: { webkitRequestFullscreen: async () => { calls++; } },
    };
    assert.equal(fullscreen.isFullscreen(), true);
    await fullscreen.requestFullscreen();
    assert.equal(calls, 2);
    global.document = { documentElement: {} };
    await assert.rejects(fullscreen.requestFullscreen(), /not supported/);
  } finally {
    global.document = previousDocument;
  }
});

test('opens, refreshes and restores the correct calibration for each URL', async () => {
  global.sessionStorage = memoryStorage();
  const component = loadView({ current: { uid: 'user-1', isAnonymous: false } });
  const methods = component.methods;
  const store = makeStore(calibration(true));
  store.state.predict.calibValidationResult = { model_comparison: { models: [] } };
  const view = {
    $store: store, $route: { query: {} }, sessionId: null,
    $router: { replace: async ({ query }) => { view.$route.query = query; } },
    $nextTick: async () => {},
    applyCalibResult: () => {}, fitBoard: () => {}, drawCalibPoints: () => {},
    sentToRuxailab: false, redirectingToRuxailab: false,
    get pattern() { return this.$store.state.calibration.runtime.usedPattern; },
    get calibValidationResult() { return this.$store.state.predict.calibValidationResult; },
    get modelComparison() { return this.calibValidationResult?.model_comparison; },
  };
  view.verifyFromRuxailab = methods.verifyFromRuxailab.bind(view);
  view.persistSession = methods.persistSession.bind(view);
  view.restoreSession = methods.restoreSession.bind(view);
  const oldWindow = global.window;
  global.window = { crypto: { getRandomValues: (bytes) => bytes.fill(1) } };
  try {
    await methods.initializeSession.call(view);
  } finally {
    global.window = oldWindow;
  }
  const firstId = view.$route.query.session;
  assert.equal(firstId, '01'.repeat(16));
  assert.deepEqual(Object.keys(view.$route.query), ['session']);
  store.state.calibration.threshold = 300;
  store.state.calibration.mockPattern = [{ x: 10, y: 20 }];
  component.watch.threshold.call(view);
  assert.equal((await session.readPostCalibrationSession(firstId)).calibration.threshold, 300);
  assert.deepEqual((await session.readPostCalibrationSession(firstId)).calibration.mockPattern, [{ x: 10, y: 20 }]);
  const otherId = '2'.repeat(32);
  const other = calibration(true);
  other.calibName = 'another calibration';
  await session.savePostCalibrationSession(otherId, {
    version: 1, integrated: false, uid: 'user-1', calibration: other, result: null,
  });
  view.$store = makeStore({ runtime: { usedPattern: [] } });
  view.$route.query = { session: firstId };
  await methods.initializeSession.call(view);
  assert.equal(view.$store.state.calibration.calibName, 'example');
  assert.deepEqual(view.originalPattern, calibration(true).runtime.usedPattern);
  view.$route.query = { session: otherId };
  await methods.initializeSession.call(view);
  assert.equal(view.$store.state.calibration.calibName, 'another calibration');
  global.sessionStorage.setItem('unrelated', 'preserve');
  await session.clearPostCalibrationSession();
  assert.equal(await session.readPostCalibrationSession(firstId), null);
  assert.equal(await session.readPostCalibrationSession(otherId), null);
  assert.equal(global.sessionStorage.getItem('unrelated'), 'preserve');
});

test('restores integration authorization and remembers successful submission', async () => {
  global.sessionStorage = memoryStorage();
  const user = { current: null };
  const methods = loadView(user).methods;
  const state = calibration();
  const store = makeStore(state);
  store.dispatch = async (name, payload) => {
    assert.equal(name, 'sendData');
    assert.equal(payload.fromRuxailab, true);
  };
  const view = {
    $store: store, redirectingToRuxailab: true, calibValidationResult: {},
    circleIrisPoints: state.runtime.circleIrisPoints,
    calibPredictionPoints: state.runtime.calibPredictionPoints,
    sentToRuxailab: false, threshold: 200, sessionId,
  };
  view.persistSession = methods.persistSession.bind(view);
  const oldWindow = global.window;
  global.window = { screen: { height: 100, width: 100 } };
  try {
    await view.persistSession();
    await methods.sendCalibToRuxailab.call(view);
  } finally {
    global.window = oldWindow;
  }
  const snapshot = await session.readPostCalibrationSession(sessionId);
  assert.equal(snapshot.integrationToken, 'a'.repeat(64));
  assert.equal(snapshot.sentToRuxailab, true);
  const restored = { $store: makeStore(), redirectingToRuxailab: true, sessionId };
  await methods.restoreSession.call(restored);
  assert.equal(restored.sentToRuxailab, true);
  assert.deepEqual(restored.$store.state.calibration.runtime, state.runtime);
  await assert.rejects(() => methods.restoreSession.call({
    $store: makeStore(), redirectingToRuxailab: false, sessionId,
  }), /matching calibration session/);
});

test('initializes integrated mode before rendering and preserves standalone wheel zoom', () => {
  const component = loadView({ current: null });
  assert.equal(component.data.call({ $route: { query: { redirectingToRuxailab: 'true' } } }).redirectingToRuxailab, true);
  assert.equal(component.data.call({ $route: { query: {} } }).redirectingToRuxailab, false);

  let prevented = false;
  let zoom;
  component.methods.zoomWithWheel.call({
    zoomBoard: (x, y, factor) => { zoom = { x, y, factor }; },
  }, {
    preventDefault: () => { prevented = true; },
    currentTarget: { getBoundingClientRect: () => ({ left: 10, top: 20 }) },
    clientX: 40, clientY: 60, deltaY: 100,
  });
  assert.equal(prevented, true);
  assert.deepEqual(zoom, { x: 30, y: 40, factor: Math.exp(-0.15) });
});

test('router restores an integrated session before requiring standalone login', async () => {
  global.sessionStorage = memoryStorage();
  await session.savePostCalibrationSession(sessionId, {
    version: 1, integrated: true, integrationToken: 'a'.repeat(64), calibration: calibration(),
  });
  let guard;
  class Router {
    beforeEach(handler) { guard = handler; }
  }
  const store = makeStore({ integrationToken: null });
  const filename = path.resolve(__dirname, '../src/router/index.js');
  const dependencies = {
    vue: { use: () => {} }, 'vue-router': Router, '@/store/index': store,
    'firebase/app': { auth: () => { throw new Error('must not request standalone login'); } },
    'firebase/auth': {}, '@/config/environment': { envConfig: {} },
    '@/services/postCalibrationSession': session,
  };
  for (const name of [
    'Login', 'Dashboard', 'CalibrationCard', 'CameraConfiguration',
    'DoubleCalibrationRecord', 'PostCalibration', 'CalibrationConfig',
  ]) dependencies[`@/views/${name}`] = {};
  loadModule(filename, fs.readFileSync(filename, 'utf8'), dependencies);
  let destination = 'not-called';
  await guard({
    path: '/postCalibration', query: { redirectingToRuxailab: 'true', session: sessionId },
  }, {}, (value) => { destination = value; });
  assert.equal(destination, undefined);
  assert.equal(store.state.calibration.integrationToken, 'a'.repeat(64));
});

test('root redirects to dashboard or login based on authentication', async () => {
  const filename = path.resolve(__dirname, '../src/router/index.js');
  const dependencies = {
    '@/store/index': makeStore(),
    'firebase/auth': {},
    '@/config/environment': { envConfig: {} },
    '@/services/postCalibrationSession': session,
  };
  for (const name of [
    'Login', 'Dashboard', 'CalibrationCard', 'CameraConfiguration',
    'DoubleCalibrationRecord', 'PostCalibration', 'CalibrationConfig',
  ]) dependencies[`@/views/${name}`] = {};

  for (const [user, expectedPath] of [
    [{ isAnonymous: false }, '/dashboard'],
    [null, '/login'],
    [{ isAnonymous: true }, '/login'],
  ]) {
    dependencies['firebase/app'] = {
      auth: () => ({
        onAuthStateChanged(callback) {
          queueMicrotask(() => callback(user));
          return () => {};
        },
      }),
    };
    const router = loadModule(filename, fs.readFileSync(filename, 'utf8'), dependencies).default;
    await new Promise((resolve, reject) => {
      router.afterEach(resolve);
      router.push('/').catch((error) => {
        const { isNavigationFailure, NavigationFailureType } = require('vue-router');
        if (!isNavigationFailure(error, NavigationFailureType.redirected)) reject(error);
      });
    });
    assert.equal(router.currentRoute.path, expectedPath);
    if (expectedPath === '/login') {
      assert.equal(router.currentRoute.query.redirect, '/dashboard');
    }
  }
});

test('reports storage failure and never restores an older snapshot as a new calibration', async () => {
  const data = memoryStorage();
  global.sessionStorage = data;
  await session.savePostCalibrationSession(sessionId, {
    version: 1, integrated: false, calibration: calibration(),
  });
  global.sessionStorage = {
    ...data,
    setItem: () => { throw new Error('quota exceeded'); },
  };
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  const view = {
    $store: makeStore(calibration()), redirectingToRuxailab: false,
    calibValidationResult: {}, sentToRuxailab: false, sessionId,
  };
  await methods.persistSession.call(view);
  assert.match(view.sessionWarning, /lost on refresh/);
  assert.equal(await session.readPostCalibrationSession(sessionId), null);
});

test('rejects missing and malformed snapshots instead of restoring blank data', async () => {
  global.sessionStorage = memoryStorage();
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  await assert.rejects(() => methods.restoreSession.call({
    $store: makeStore(), redirectingToRuxailab: false, sessionId,
  }), /matching calibration session/);
  await session.savePostCalibrationSession(sessionId, { version: 1, integrated: false, calibration: {} });
  await assert.rejects(() => session.readPostCalibrationSession(sessionId), /Invalid post-calibration session/);
});

test('settings distinguish all-point recalibration from unavailable selected-point recalibration', () => {
  const Vue = require('vue');
  const find = (node, className) => {
    if (!node) return null;
    if ((node.data?.staticClass || '').split(' ').includes(className)) return node;
    for (const child of node.children || []) {
      const match = find(child, className);
      if (match) return match;
    }
    return null;
  };
  const text = (node) => (node?.text || '') + (node?.children || []).map(text).join('');
  const oldWindow = global.window;
  global.window = { removeEventListener() {} };
  try {
    for (const [fromDashboard, integrated, saving, selected] of [
      [false, false, false, 0], [true, false, false, 0], [false, true, false, 0],
      [false, false, true, 0], [false, false, false, 1],
    ]) {
      const vm = new Vue({
        ...loadConfigModal(),
        propsData: { integrated, saving, saveError: 'Save failed' },
        beforeCreate() {
          this.$store = {
            state: { calibration: { threshold: 200, mockPattern: Array(selected).fill({}), fromDashboard } },
          };
        },
      });
      const rendered = vm._render();
      const recalibrate = find(rendered, 'recalibrate-all-button');
      const selectedButton = find(rendered, 'recalibrate-selected-button');
      const save = find(rendered, 'save-calibration-button');
      assert.ok(recalibrate);
      assert.equal(recalibrate.data.attrs.disabled, saving);
      assert.ok('disabled' in selectedButton.data.attrs);
      assert.ok(text(rendered).includes(`${selected} selected.`));
      assert.ok(text(rendered).includes('Recalibrating only selected points is not available yet'));
      assert.equal(Boolean(save), !fromDashboard);
      if (save) assert.equal(save.data.attrs.disabled, saving);
      assert.ok(text(rendered).includes('Save failed'));
      if (!saving) {
        let recalibrated = false;
        vm.$on('recalib', () => { recalibrated = true; });
        recalibrate.data.on.click();
        assert.equal(recalibrated, true);
        if (save) {
          let saved = false;
          vm.$on('save', () => { saved = true; });
          save.data.on.click();
          assert.equal(saved, true);
        }
      }
      vm.$destroy();
    }
  } finally {
    global.window = oldWindow;
  }
});

test('fits the reference frame and every off-screen prediction, including comparison points', () => {
  const pattern = [{ x: 100, y: 200, predictionX: [-500, 1400], predictionY: [250, 800] }];
  const overlay = [{ x: 100, y: 200, predictionX: [50], predictionY: [-300] }];
  const bounds = board.calibrationBounds(pattern, overlay, { width: 800, height: 600 });
  const view = board.fitCalibrationBounds(bounds, 600, 300);
  for (const [x, y] of [[0, 0], [800, 600], [100, 200], [-500, 250], [1400, 800], [50, -300]]) {
    assert.ok(x * view.zoom + view.x >= 24 && x * view.zoom + view.x <= 576);
    assert.ok(y * view.zoom + view.y >= 24 && y * view.zoom + view.y <= 276);
  }
  assert.equal(board.calibrationBounds([], [], null), null);
  const anchor = { x: 125, y: 70 };
  const before = board.calibrationWorldPoint(view, anchor.x, anchor.y);
  const after = board.zoomCalibrationView(view, anchor.x, anchor.y, view.zoom * 2);
  const afterAnchor = board.calibrationWorldPoint(after, anchor.x, anchor.y);
  assert.ok(Math.abs(afterAnchor.x - before.x) < 1e-9);
  assert.ok(Math.abs(afterAnchor.y - before.y) < 1e-9);
});

test('uses saved screen dimensions and falls back to comparison dimensions', () => {
  const referenceFrame = loadView({ current: null }).computed.referenceFrame;
  const view = {
    $store: { state: { calibration: { runtime: { sourceScreen: { width: 800, height: 600 } } } } },
    modelComparison: { dataset: { screen_width: 1920, screen_height: 1080 } },
  };
  assert.deepEqual(referenceFrame.call(view), { width: 800, height: 600 });
  view.$store.state.calibration.runtime.sourceScreen = null;
  assert.deepEqual(referenceFrame.call(view), { width: 1920, height: 1080 });
  view.modelComparison.dataset.screen_height = 0;
  assert.equal(referenceFrame.call(view), null);
});

test('labels the recorded screen dimensions above its frame and omits the label without dimensions', () => {
  const methods = loadView({ current: null }).methods;
  const labels = [];
  const context = {
    setTransform() {}, fillRect() {}, strokeRect() {}, save() {}, restore() {},
    measureText: (text) => ({ width: text.length * 8 }),
    fillText: (...args) => labels.push(args),
  };
  const canvas = {
    getBoundingClientRect: () => ({ width: 300, height: 200 }),
    getContext: () => context,
  };
  const view = {
    $refs: { calibrationCanvas: canvas }, boardView: { zoom: 0.5, x: 270, y: 30 },
    referenceFrame: { width: 800, height: 600 }, backgroundColor: '#fff',
  };
  const oldWindow = global.window;
  global.window = { devicePixelRatio: 2 };
  try {
    methods.initCanvas.call(view);
    const label = 'Screen (800 × 600 px)';
    assert.deepEqual(labels, [[label, 300 - label.length * 8, 24]]);
    view.referenceFrame = null;
    methods.initCanvas.call(view);
    assert.equal(labels.length, 1);
  } finally {
    global.window = oldWindow;
  }
});

test('pans and zooms without opening a point, then selects the correct point in transformed coordinates', () => {
  const methods = loadView({ current: null }).methods;
  const rect = { left: 20, top: 30, width: 600, height: 300 };
  let captured = false;
  const canvas = {
    getBoundingClientRect: () => rect,
    setPointerCapture: () => { captured = true; },
    hasPointerCapture: () => captured,
    releasePointerCapture: () => { captured = false; },
  };
  let opened = null;
  const view = {
    $refs: { calibrationCanvas: canvas },
    pattern: [{ x: 100, y: 200, predictionX: [-100], predictionY: [300] }],
    comparePatternOverlay: [], referenceFrame: { width: 800, height: 600 },
    boardView: { zoom: 1, x: 0, y: 0 }, boardFitZoom: 1, panGesture: null,
    drawCalibPoints: () => {},
    callModal: (point, index) => { opened = { point, index }; },
    euclidianDistance: methods.euclidianDistance,
  };
  view.handleCanvasClick = methods.handleCanvasClick.bind(view);
  methods.fitBoard.call(view);
  const before = board.calibrationWorldPoint(view.boardView, 300, 150);
  methods.zoomBoard.call(view, 300, 150, 1.25);
  const after = board.calibrationWorldPoint(view.boardView, 300, 150);
  assert.ok(Math.abs(after.x - before.x) < 1e-9);
  assert.ok(Math.abs(after.y - before.y) < 1e-9);
  const event = { button: 0, pointerId: 1, clientX: 100, clientY: 100, currentTarget: canvas };
  const startX = view.boardView.x;
  methods.startPan.call(view, event);
  methods.movePan.call(view, { ...event, clientX: 140, clientY: 120 });
  methods.endPan.call(view, { ...event, clientX: 140, clientY: 120 });
  assert.equal(view.boardView.x, startX + 40);
  assert.equal(opened, null);
  const target = {
    ...event,
    clientX: rect.left + view.boardView.x + 100 * view.boardView.zoom,
    clientY: rect.top + view.boardView.y + 200 * view.boardView.zoom,
  };
  methods.startPan.call(view, target);
  methods.endPan.call(view, target);
  assert.equal(opened.index, 0);
  assert.equal(opened.point, view.pattern[0]);
});

test('shows an error instead of an empty board when the session cannot be restored', async () => {
  global.sessionStorage = memoryStorage();
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  const view = {
    $store: makeStore({ runtime: { usedPattern: [] } }), $route: { query: { session: sessionId } },
    sessionId: null, restoreError: '', redirectingToRuxailab: false, canvasReady: false,
    fitBoard: () => { throw new Error('must not draw'); },
  };
  view.verifyFromRuxailab = methods.verifyFromRuxailab.bind(view);
  view.restoreSession = methods.restoreSession.bind(view);
  const previousError = console.error;
  console.error = () => {};
  try {
    await methods.initializeSession.call(view);
  } finally {
    console.error = previousError;
  }
  assert.match(view.restoreError, /Could not restore this calibration/);
  assert.equal(view.canvasReady, false);
});

test('restores legacy scaled points to original coordinates before applying predictions', async () => {
  global.sessionStorage = memoryStorage();
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  const saved = calibration(true);
  saved.runtime.usedPattern = [{ x: 50, y: 25, rawX: 100, rawY: 50 }];
  const result = { '100': { '50': { predicted_x: [120], predicted_y: [60], Accuracy: 4, PrecisionSD: 2 } } };
  await session.savePostCalibrationSession(sessionId, {
    version: 1, integrated: false, uid: 'user-1', calibration: saved, result,
  });
  const store = makeStore({ runtime: { usedPattern: [] } });
  const view = {
    $store: store, $route: { query: { session: sessionId } }, sessionId: null,
    $nextTick: async () => {}, redirectingToRuxailab: false, useComparisonCanvas: false,
    compareModel: null, activeCanvasModel: null, originalPattern: [],
    fitBoard: () => {},
    get pattern() { return this.$store.state.calibration.runtime.usedPattern; },
    get calibValidationResult() { return this.$store.state.predict.calibValidationResult; },
    get modelComparison() { return this.calibValidationResult?.model_comparison; },
  };
  view.verifyFromRuxailab = methods.verifyFromRuxailab.bind(view);
  view.restoreSession = methods.restoreSession.bind(view);
  view.extractPointsFromMap = methods.extractPointsFromMap.bind(view);
  view.applyCalibResult = methods.applyCalibResult.bind(view);
  await methods.initializeSession.call(view);
  assert.equal(view.pattern[0].x, 100);
  assert.equal(view.pattern[0].y, 50);
  assert.deepEqual(view.pattern[0].predictionX, [120]);
  assert.deepEqual(view.pattern[0].predictionY, [60]);
});
