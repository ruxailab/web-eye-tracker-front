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
const sessionId = '1'.repeat(32);

function loadView(user) {
  const filename = path.resolve(__dirname, '../src/views/PostCalibration.vue');
  const source = compiler.parseComponent(fs.readFileSync(filename, 'utf8')).script.content;
  return loadModule(filename, source, {
    '@/components/calibration/PointModal.vue': {},
    '@/components/general/DraggableFloatingButton.vue': {},
    '@/components/calibration/ConfigModal.vue': {},
    '@/components/calibration/ModelComparisonPanel.vue': {},
    '@/services/postCalibrationSession': session,
    'firebase/app': { auth: () => ({ currentUser: user.current }) },
    'firebase/auth': {},
  }).default;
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
    if (name === 'setCalibValidationResult') store.state.predict.calibValidationResult = value;
    if (name === 'setIntegrationToken') store.state.calibration.integrationToken = value;
  };
  return store;
}

function calibration(fromDashboard = false) {
  return {
    calibName: 'example', userId: 'owner', studyId: 'study',
    fromDashboard, integrationToken: 'a'.repeat(64), calibrations: [{ id: 'excluded' }],
    runtime: {
      usedPattern: [{ x: 10, y: 20, predictionX: [12], predictionY: [22] }],
      circleIrisPoints: [{ left_iris_x: 0.1 }],
      calibPredictionPoints: [{ left_iris_x: 0.2 }],
      sourceScreen: { width: 100, height: 100 },
    },
  };
}

test('restores saved and unsaved standalone data only for the same signed-in user', () => {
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
    methods.persistSession.call(view);
    const saved = session.readPostCalibrationSession(sessionId);
    assert.equal(saved.uid, 'user-1');
    assert.equal(saved.integrationToken, null);
    assert.equal('calibrations' in saved.calibration, false);
    assert.equal('integrationToken' in saved.calibration, false);

    const restored = { $store: makeStore(), redirectingToRuxailab: false, sessionId };
    methods.restoreSession.call(restored);
    assert.deepEqual(restored.$store.state.calibration.runtime, original.runtime);
    assert.equal(restored.$store.state.calibration.fromDashboard, fromDashboard);
    assert.deepEqual(restored.$store.state.predict.calibValidationResult, result);
  }
  user.current = { uid: 'user-2', isAnonymous: false };
  assert.throws(() => methods.restoreSession.call({
    $store: makeStore(), redirectingToRuxailab: false, sessionId,
  }), /matching calibration session/);
  session.clearPostCalibrationSession();
  assert.equal(session.readPostCalibrationSession(sessionId), null);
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
    applyCalibResult: () => {}, initCanvas: () => {}, drawCalibPoints: () => {},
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
  assert.equal(session.readPostCalibrationSession(firstId).calibration.threshold, 300);
  assert.deepEqual(session.readPostCalibrationSession(firstId).calibration.mockPattern, [{ x: 10, y: 20 }]);
  const otherId = '2'.repeat(32);
  const other = calibration(true);
  other.calibName = 'another calibration';
  session.savePostCalibrationSession(otherId, {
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
  session.clearPostCalibrationSession();
  assert.equal(session.readPostCalibrationSession(firstId), null);
  assert.equal(session.readPostCalibrationSession(otherId), null);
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
    view.persistSession();
    await methods.sendCalibToRuxailab.call(view);
  } finally {
    global.window = oldWindow;
  }
  const snapshot = session.readPostCalibrationSession(sessionId);
  assert.equal(snapshot.integrationToken, 'a'.repeat(64));
  assert.equal(snapshot.sentToRuxailab, true);
  const restored = { $store: makeStore(), redirectingToRuxailab: true, sessionId };
  methods.restoreSession.call(restored);
  assert.equal(restored.sentToRuxailab, true);
  assert.deepEqual(restored.$store.state.calibration.runtime, state.runtime);
  assert.throws(() => methods.restoreSession.call({
    $store: makeStore(), redirectingToRuxailab: false, sessionId,
  }), /matching calibration session/);
});

test('router restores an integrated session before requiring standalone login', async () => {
  global.sessionStorage = memoryStorage();
  session.savePostCalibrationSession(sessionId, {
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
    'LandingPage.vue', 'Login', 'Dashboard', 'CalibrationCard', 'CameraConfiguration',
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

test('reports storage failure and never restores an older snapshot as a new calibration', () => {
  const data = memoryStorage();
  global.sessionStorage = data;
  session.savePostCalibrationSession(sessionId, {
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
  methods.persistSession.call(view);
  assert.match(view.sessionWarning, /lost on refresh/);
  assert.equal(session.readPostCalibrationSession(sessionId), null);
});

test('rejects missing and malformed snapshots instead of restoring blank data', () => {
  global.sessionStorage = memoryStorage();
  const methods = loadView({ current: { uid: 'user-1', isAnonymous: false } }).methods;
  assert.throws(() => methods.restoreSession.call({
    $store: makeStore(), redirectingToRuxailab: false, sessionId,
  }), /matching calibration session/);
  session.savePostCalibrationSession(sessionId, { version: 1, integrated: false, calibration: {} });
  assert.throws(() => session.readPostCalibrationSession(sessionId), /Invalid post-calibration session/);
});
