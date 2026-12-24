const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');

function loadStore(documents, overrides = {}) {
  const filename = path.resolve(__dirname, '../src/store/calibration.js');
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = babel.transformSync(source, {
    filename,
    configFile: false,
    babelrc: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const whereCalls = [];
  const user = { uid: 'user-1', isAnonymous: false };
  const firebase = {
    auth: () => ({ currentUser: user }),
    firestore: () => ({
      collection: (name) => {
        assert.ok(['calibrations', 'tests'].includes(name));
        return {
          add: overrides.add,
          doc: overrides.doc,
          where: (...args) => {
            whereCalls.push(args);
            return { get: async () => {
              if (overrides.getQuery) return overrides.getQuery(name, args);
              if (name === 'tests') return { docs: overrides.studies || [] };
              return { docs: args[0] === 'userId' ? documents : (overrides.studyDocuments?.[args[2]] || []) };
            } };
          },
        };
      },
    }),
  };
  firebase.firestore.FieldValue = { serverTimestamp: () => overrides.serverTimestamp };
  const storeModule = new Module(filename, module);
  storeModule.filename = filename;
  storeModule.paths = Module._nodeModulePaths(path.dirname(filename));
  storeModule.require = (id) => {
    if (id === 'firebase/app') return firebase;
    if (id === 'firebase/firestore') return {};
    if (id === '@/router') return overrides.router || {};
    if (id === 'axios' && overrides.axios) return overrides.axios;
    return require(id);
  };
  storeModule._compile(compiled, filename);
  return {
    store: storeModule.exports.default,
    canRecalculateCalibration: storeModule.exports.canRecalculateCalibration,
    whereCalls,
    user,
  };
}

function loadTable() {
  const { canRecalculateCalibration } = loadStore([]);
  const filename = path.resolve(__dirname, '../src/components/general/CalibTable.vue');
  const component = require('vue-template-compiler').parseComponent(fs.readFileSync(filename, 'utf8'));
  const compiled = babel.transformSync(component.script.content, {
    filename, configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const tableModule = new Module(filename, module);
  tableModule.filename = filename;
  tableModule.paths = Module._nodeModulePaths(path.dirname(filename));
  tableModule.require = (id) => {
    if (id === 'firebase/app' || id === 'firebase/auth') return {};
    if (id === '@/store/calibration') return { canRecalculateCalibration };
    return require(id);
  };
  tableModule._compile(compiled, filename);
  return { table: tableModule.exports.default, component };
}

test('finishing calibration preserves zero and marks absent point metrics unavailable', async () => {
  const { store } = loadStore([]);
  const usedPattern = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
  const state = {
    runtime: { usedPattern, circleIrisPoints: [], calibPredictionPoints: [] },
    fromDashboard: false,
  };
  const previousWindow = global.window;
  global.window = { screen: { height: 100, width: 100 } };
  try {
    await store.actions.finishCalibration({
      state,
      dispatch: async () => ({
        '1': { '1': { Accuracy: 0, PrecisionSD: 0 } },
        '2': { '2': { Accuracy: null } },
      }),
    });
  } finally {
    global.window = previousWindow;
  }
  assert.equal(usedPattern[0].accuracy, '0.00');
  assert.equal(usedPattern[0].precision, '0.00');
  assert.equal(usedPattern[1].accuracy, null);
  assert.equal(usedPattern[1].precision, null);
  assert.equal(usedPattern[2].accuracy, null);
  assert.equal(usedPattern[2].precision, null);
});

function loadRecord() {
  const filename = path.resolve(__dirname, '../src/views/DoubleCalibrationRecord.vue');
  const source = require('vue-template-compiler').parseComponent(fs.readFileSync(filename, 'utf8')).script.content;
  const compiled = babel.transformSync(source, {
    filename, configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (id) => {
    if (id === '../config/environment') return { envConfig: {} };
    if (id === '@/services/fullscreen') return { isFullscreen: () => true, requestFullscreen: async () => {} };
    if (id === '@tensorflow-models/face-landmarks-detection' || id === '@tensorflow/tfjs-backend-webgl') return {};
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports.default;
}

test('recorded calibration preserves zero and missing point metrics', async () => {
  const record = loadRecord();
  const usedPattern = [{ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
  const commits = [];
  const view = {
    usedPattern, circleIrisPoints: [], calibPredictionPoints: [], fromRuxailab: false,
    $store: {
      state: { calibration: {} },
      commit(name, value) { commits.push([name, value]); },
      dispatch: async (name) => name === 'sendData' ? {
        '1': { '1': { Accuracy: 0, PrecisionSD: 0 } },
        '2': { '2': { Accuracy: null } },
      } : undefined,
    },
    stopRecord: async () => {},
    $router: { push() {} },
  };
  const previousWindow = global.window;
  global.window = { innerHeight: 100, innerWidth: 100 };
  try {
    await record.methods.endCalib.call(view);
  } finally {
    global.window = previousWindow;
  }
  assert.equal(usedPattern[0].accuracy, '0.00');
  assert.equal(usedPattern[0].precision, '0.00');
  assert.equal(usedPattern[1].accuracy, null);
  assert.equal(usedPattern[1].precision, null);
  assert.equal(usedPattern[2].accuracy, null);
  assert.equal(usedPattern[2].precision, null);
  assert.ok(commits.some(([name, value]) => name === 'setFromDashboard' && value === false));
  assert.ok(commits.some(([name, value]) => name === 'setMockPattern' && value.length === 0));
});

test('a failed calibration request keeps the samples and can be retried', async () => {
  const record = loadRecord();
  const responses = [
    () => { throw new Error('Network Error'); },
    () => 'not json',
    () => null,
    () => '{"1":{"1":{"Accuracy":2,"PrecisionSD":NaN}}}',
  ];
  const sent = [];
  const commits = [];
  const routes = [];
  let stopped = 0;
  const view = {
    ...record.data(),
    usedPattern: [{ x: 1, y: 1 }],
    circleIrisPoints: [{ left_iris_x: 1, point_x: 1, point_y: 1 }],
    calibPredictionPoints: [{ left_iris_x: 2, point_x: 1, point_y: 1 }],
    $store: {
      state: { calibration: {} },
      commit(name) { commits.push(name); },
      dispatch: async (name, payload) => {
        if (name !== 'sendData') return undefined;
        sent.push([payload.circleIrisPoints.length, payload.calibPredictionPoints.length]);
        return responses[sent.length - 1]();
      },
    },
    stopRecord: async () => { stopped++; },
    $router: { push: (path) => routes.push(path) },
  };
  const previousWindow = global.window;
  const previousError = console.error;
  global.window = { innerHeight: 100, innerWidth: 100 };
  console.error = () => {};
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      await record.methods.endCalib.call(view);
      assert.match(view.finishError, /please try again/);
      assert.equal(view.finishingCalibration, false);
      assert.equal(view.calibFinished, false);
    }
    assert.deepEqual([commits, routes, stopped], [[], [], 0]);
    await record.methods.endCalib.call(view);
  } finally {
    global.window = previousWindow;
    console.error = previousError;
  }
  assert.deepEqual(sent, [[1, 1], [1, 1], [1, 1], [1, 1]]);
  assert.equal(view.finishError, '');
  assert.equal(view.usedPattern[0].accuracy, '2.00');
  assert.equal(stopped, 1);
  assert.deepEqual(routes, ['/postCalibration?redirectingToRuxailab=false']);
});

test('a new recording starts with all configured points in both phases', async () => {
  const record = loadRecord();
  const state = { calibration: { pointNumber: '5' }, detect: { model: {} } };
  const advances = [];
  const view = {
    ...record.data(), offset: 100, mockPattern: [{ x: 100, y: 100 }],
    $store: { state, commit() {} },
    verifyFromRuxailab: async () => {},
    startWebCamCapture: async () => {},
    drawPoint() {},
    advance: (...args) => advances.push(args),
  };
  view.generatePoints = record.methods.generatePoints.bind(view);
  const previousWindow = global.window;
  const previousLog = console.log;
  global.window = { innerWidth: 1280, innerHeight: 720 };
  console.log = () => {};
  try {
    for (let count = 2; count <= 9; count++) {
      state.calibration.pointNumber = count;
      assert.equal(view.generatePoints().length, count);
    }
    state.calibration.pointNumber = '5';
    await record.created.call(view);
    record.methods.nextStep.call(view);
  } finally {
    global.window = previousWindow;
    console.log = previousLog;
  }
  assert.equal(view.usedPattern.length, 5);
  assert.equal(advances.length, 2);
  assert.equal(advances[0][0], view.usedPattern);
  assert.equal(advances[0][1], view.circleIrisPoints);
  assert.equal(advances[1][0], view.usedPattern);
  assert.equal(advances[1][1], view.calibPredictionPoints);
  assert.deepEqual(view.circleIrisPoints, []);
  assert.deepEqual(view.calibPredictionPoints, []);
  assert.equal(view.recordingReady, true);
});

test('training refreshes points in place using fullscreen dimensions', () => {
  const record = loadRecord();
  const previousWindow = global.window;
  global.window = { innerWidth: 1280, innerHeight: 720 };
  const originalPattern = [{ x: 100, y: 380 }, { x: 700, y: 100 }];
  const view = {
    ...record.data(), usedPattern: originalPattern, offset: 100, recordingReady: true,
    $store: { state: { calibration: { pointNumber: 2 } } },
    isFullscreen: () => true,
    drawPoint() {},
    schedulePressPrompt() {},
  };
  view.generatePoints = record.methods.generatePoints.bind(view);
  view.refreshInitialPoints = record.methods.refreshInitialPoints.bind(view);
  try {
    record.methods.onFullscreenChange.call(view);
    assert.deepEqual(view.usedPattern, [{ x: 100, y: 620 }, { x: 1180, y: 100 }]);
    global.window.innerWidth = 1920;
    global.window.innerHeight = 1080;
    record.methods.startTraining.call(view);
    global.window.innerWidth = 2560;
    record.methods.onFullscreenChange.call(view);
  } finally {
    global.window = previousWindow;
  }
  assert.equal(view.usedPattern, originalPattern);
  assert.deepEqual(view.usedPattern, [{ x: 100, y: 980 }, { x: 1820, y: 100 }]);
  assert.equal(view.calibrationStarted, true);
});

test('training and validation collect every configured point despite a partial selection', async () => {
  const record = loadRecord();
  const listeners = new Map();
  const previousDocument = global.document;
  const previousLog = console.log;
  global.document = {
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name, handler) => {
      if (listeners.get(name) === handler) listeners.delete(name);
    },
    getElementById: () => ({ width: 100, height: 100, getContext: () => ({ clearRect() {} }) }),
  };
  console.log = () => {};
  const points = Array.from({ length: 5 }, (_, i) => ({ x: i * 10, y: i * 20 }));
  const view = {
    ...record.data(), usedPattern: points, mockPattern: [points[0]], showStepper: false,
    $store: { commit() {} },
    isFullscreen: () => true,
    extract: async (point) => { point.data = [{ leftIris: [1, 2], rightIris: [3, 4] }]; },
    triggerAnimation: async () => {},
    schedulePressPrompt() {},
    drawPoint() {},
  };
  view.advance = record.methods.advance.bind(view);
  view.nextStep = record.methods.nextStep.bind(view);
  view.savePoint = record.methods.savePoint.bind(view);
  try {
    view.advance(points, view.circleIrisPoints, 1);
    for (let i = 0; i < points.length; i++) await listeners.get('keydown')({ key: 's' });
    assert.equal(view.currentStep, 2);
    view.showStepper = false;
    for (let i = 0; i < points.length; i++) await listeners.get('keydown')({ key: 's' });
  } finally {
    global.document = previousDocument;
    console.log = previousLog;
  }
  const positions = (samples) => samples.map(({ point_x, point_y }) => [point_x, point_y]);
  const expected = points.map(({ x, y }) => [x, y]);
  assert.deepEqual(positions(view.circleIrisPoints), expected);
  assert.deepEqual(positions(view.calibPredictionPoints), expected);
  assert.equal(view.stepperStep, 4);
});

test('lists standalone and study calibrations without inventing metrics', async () => {
  const documents = [
    { id: 'standalone', data: () => ({
      calibName: 'Personal', pointNumber: 2, models: 'Ridge',
      pattern: [{ accuracy: '2', precision: '4' }, { accuracy: '4', precision: '6' }],
    }) },
    { id: 'study', data: () => ({
      sessionId: 'session-1', k: 9, model: 'Linear Regression', fixedPoints: [],
    }) },
    { id: 'empty', data: () => ({ pattern: [] }) },
    ...Array.from({ length: 22 }, (_, index) => ({
      id: `study-${index}`,
      data: () => ({ sessionId: `session-${index + 2}`, k: 5, model: 'Ridge' }),
    })),
  ];
  const { store, whereCalls } = loadStore(documents);
  let result;
  await store.actions.getAllCalibs({
    commit: (name, value) => {
      assert.equal(name, 'setCalibrations');
      result = value;
    },
  });

  assert.deepEqual(whereCalls, [['userId', '==', 'user-1'], ['testAdmin.userDocId', '==', 'user-1']]);
  assert.equal(result.length, 25);
  assert.equal(result[0].averageAccuracy, 3);
  assert.equal(result[0].averagePrecision, 5);
  assert.equal(result[1].calibName, 'session-1');
  assert.equal(result[1].pointNumber, 9);
  assert.equal(result[1].model, 'Linear Regression');
  assert.equal(result[1].averageAccuracy, null);
  assert.equal(result[1].averagePrecision, null);
  assert.equal(result[2].averageAccuracy, null);
});

test('merges own and owned-study calibrations without duplicates and identifies participants', async () => {
  const timestamp = (millis) => ({ toMillis: () => millis });
  const mine = { id: 'mine', data: () => ({ userId: 'user-1', studyId: 'study-1', createdAt: timestamp(100) }) };
  const participant = { id: 'participant', data: () => ({ userId: 'participant-1', studyId: 'study-1', createdAt: timestamp(300) }) };
  const unknown = { id: 'unknown', data: () => ({ studyId: 'study-2', createdAt: timestamp(200) }) };
  const { store, whereCalls } = loadStore([mine], {
    studies: [{ id: 'study-1' }, { id: 'study-2' }],
    studyDocuments: { 'study-1': [mine, participant], 'study-2': [unknown] },
  });
  let result;
  await store.actions.getAllCalibs({ commit: (name, value) => { result = value; } });
  assert.deepEqual(whereCalls, [
    ['userId', '==', 'user-1'], ['testAdmin.userDocId', '==', 'user-1'],
    ['studyId', '==', 'study-1'], ['studyId', '==', 'study-2'],
  ]);
  assert.deepEqual(result.map(({ id, ownership }) => ({ id, ownership })), [
    { id: 'participant', ownership: 'Participant' },
    { id: 'unknown', ownership: null },
    { id: 'mine', ownership: 'Mine' },
  ]);
});

test('reports study query failures and does not commit incomplete results', async () => {
  const { store } = loadStore([], {
    getQuery: async (collection, args) => {
      if (collection === 'tests') return { docs: [{ id: 'study-1' }] };
      if (args[0] === 'studyId') throw new Error('study query failed');
      return { docs: [] };
    },
  });
  let committed = false;
  await assert.rejects(store.actions.getAllCalibs({ commit: () => { committed = true; } }), /study query failed/);
  assert.equal(committed, false);
});

test('does not expose results when the signed-in user changes during loading', async () => {
  let resolveStudyQuery;
  const { store, user } = loadStore([], {
    getQuery: (collection) => collection === 'tests'
      ? new Promise((resolve) => { resolveStudyQuery = resolve; })
      : Promise.resolve({ docs: [] }),
  });
  let committed = false;
  const loading = store.actions.getAllCalibs({ commit: () => { committed = true; } });
  user.uid = 'different-user';
  resolveStudyQuery({ docs: [] });
  await assert.rejects(loading, /Authentication changed/);
  assert.equal(committed, false);
});

test('lists newest calibrations first without excluding records without a creation date', async () => {
  const timestamp = (millis) => ({ toMillis: () => millis });
  const documents = [
    { id: 'missing', data: () => ({}) },
    { id: 'older', data: () => ({ createdAt: timestamp(1000) }) },
    { id: 'newest', data: () => ({ createdAt: timestamp(3000) }) },
    { id: 'middle', data: () => ({ createdAt: timestamp(2000) }) },
    { id: 'invalid', data: () => ({ createdAt: timestamp(NaN) }) },
  ];
  const { store } = loadStore(documents);
  let result;
  await store.actions.getAllCalibs({ commit: (name, value) => { result = value; } });
  assert.deepEqual(result.map((calibration) => calibration.id), [
    'newest', 'middle', 'older', 'missing', 'invalid',
  ]);
});

  test('recalculates study samples with their original dimensions without resending to RUXAILAB', async () => {
    const result = {
      '100': { '50': { predicted_x: [102], predicted_y: [51], Accuracy: 2, PrecisionSD: 1 } },
      '200': { '150': { predicted_x: [202], predicted_y: [151], Accuracy: 3, PrecisionSD: 2 } },
      model_comparison: { selected_model: 'Ridge', models: [] },
    };
    let posted;
    const router = { push: async (route) => { assert.equal(route, '/postCalibration'); } };
    const axios = { post: async (url, data) => {
      posted = { url, data };
      return { data: result };
    } };
    const { store, canRecalculateCalibration } = loadStore([], { axios, router });
    const iris = { left_iris_x: 0.1, left_iris_y: 0.2, right_iris_x: 0.3, right_iris_y: 0.4 };
    const calibration = {
      id: 'study', calibName: 'session', model: 'Ridge', k: 2,
      pointNumber: 2, screenWidth: 1000, screenHeight: 500,
      fixedPoints: [
        { ...iris, point_x: 100, point_y: 50, screen_width: 1000 },
        { ...iris, point_x: 100, point_y: 50 },
        { ...iris, point_x: 200, point_y: 150 },
      ],
      calibPoints: [iris],
    };
    assert.equal(canRecalculateCalibration(calibration), true);
    const state = store.state;
    const committed = {};
    const context = {
      state,
      commit: (name, value) => {
        committed[name] = value;
        if (store.mutations[name]) store.mutations[name](state, value);
      },
    };
    context.dispatch = (name, payload) => store.actions[name](context, payload);
    const previousWindow = global.window;
    global.window = { innerWidth: 500, innerHeight: 250 };
    try {
      await store.actions.selectCalib(context, calibration);
    } finally {
      global.window = previousWindow;
    }

    assert.equal(posted.url, '/api/session/calib_validation');
    assert.equal(posted.data.get('from_ruxailab'), 'false');
    assert.equal(posted.data.get('model'), '"Ridge"');
    assert.equal(posted.data.get('screen_width'), '1000');
    assert.equal(posted.data.get('screen_height'), '500');
    assert.equal(posted.data.get('user_id'), 'null');
    assert.equal(posted.data.get('study_id'), 'null');
    assert.equal(JSON.parse(posted.data.get('fixed_circle_iris_points'))[0].screen_width, undefined);
    assert.equal(committed.setCalibValidationResult, result);
    assert.deepEqual(state.runtime.sourceScreen, { width: 1000, height: 500 });
    assert.deepEqual(state.runtime.usedPattern.map(({ x, y, rawX, rawY }) => ({ x, y, rawX, rawY })), [
      { x: 100, y: 50, rawX: 100, rawY: 50 },
      { x: 200, y: 150, rawX: 200, rawY: 150 },
    ]);
  });

  test('rejects incomplete or failed recalculations without replacing the displayed data', async () => {
    const { store, canRecalculateCalibration } = loadStore([], {
      router: { push: () => { throw new Error('must not navigate'); } },
    });
    const calibration = { fixedPoints: [], calibPoints: [], k: 9 };
    assert.equal(canRecalculateCalibration(calibration), false);
    const commits = [];
    await assert.rejects(
      store.actions.selectCalib({ commit: (...args) => commits.push(args) }, calibration),
      /incomplete/
    );
    assert.deepEqual(commits, []);

    const iris = { left_iris_x: 0.1, left_iris_y: 0.2, right_iris_x: 0.3, right_iris_y: 0.4 };
    const valid = {
      fixedPoints: [{ ...iris, point_x: 10, point_y: 20 }],
      calibPoints: [iris], screenWidth: 100, screenHeight: 100, k: 1, model: 'Ridge',
    };
    await assert.rejects(
      store.actions.selectCalib({
        commit: (...args) => commits.push(args),
        dispatch: async () => { throw new Error('API unavailable'); },
      }, valid),
      /API unavailable/
    );
    assert.deepEqual(commits, []);
  });

test('opens an existing pattern without recalculating and clears stale results', async () => {
  let destination;
  const { store } = loadStore([], {
    router: { push: async (route) => { destination = route; } },
  });
  const state = store.state;
  let predictionResult = 'stale';
  const pattern = [{ x: 10, y: 20, accuracy: 3, precision: 4 }];
  await store.actions.selectCalib({
    commit: (name, value) => {
      if (name === 'setCalibValidationResult') predictionResult = value;
      if (store.mutations[name]) store.mutations[name](state, value);
    },
    dispatch: () => { throw new Error('must not recalculate'); },
  }, { calibName: 'saved', pointNumber: 1, models: 'Ridge', pattern });
  assert.equal(destination, '/postCalibration');
  assert.equal(predictionResult, null);
  assert.equal(state.runtime.usedPattern, pattern);
  assert.deepEqual(state.mockPattern, []);
});

test('preserves top-level screen dimensions when opening an existing pattern', async () => {
  const { store } = loadStore([], { router: { push: async () => {} } });
  let runtime;
  await store.actions.selectCalib({
    commit: (name, value) => { if (name === 'setRuntimeData') runtime = value; },
    dispatch: () => { throw new Error('must not recalculate'); },
  }, {
    pattern: [{ x: 10, y: 20 }], screenWidth: 1920, screenHeight: 1080,
  });
  assert.deepEqual(runtime.sourceScreen, { width: 1920, height: 1080 });
});

test('saves and restores the Firestore comparison without leaking the integration token', async () => {
  let saved;
  const comparison = { selected_model: 'Ridge', models: [] };
  const serverTimestamp = {};
  const { store } = loadStore([], {
    add: async (data) => { saved = data; return { id: 'new-id' }; },
    router: { push: async () => {} },
    serverTimestamp,
  });
  const state = { ...store.state, integrationToken: 'secret' };
  let source;
  await store.actions.saveCalib({
    state, rootState: { predict: { calibValidationResult: { model_comparison: comparison } } },
    commit: (name, value) => { if (name === 'setSourceCalibration') source = value; },
    dispatch: async () => { throw new Error('dashboard reloads the list after navigation'); },
  });
  assert.equal(saved.modelComparison, comparison);
  assert.equal(saved.createdAt, serverTimestamp);
  assert.equal('integrationToken' in saved, false);
  assert.equal('sourceCalibration' in saved, false);
  assert.deepEqual(source, { id: 'new-id', source: 'standalone', studyId: null, userId: 'user-1' });

  let result;
  let selectedSource;
  const pattern = [{ x: 10, y: 20, predictionX: [12], predictionY: [22] }];
  await store.actions.selectCalib({
    commit: (name, value) => {
      if (name === 'setCalibValidationResult') result = value;
      if (name === 'setSourceCalibration') selectedSource = value;
    },
    dispatch: () => { throw new Error('must use the saved comparison'); },
  }, { pattern, modelComparison: comparison, ...source });
  assert.deepEqual(result, { model_comparison: comparison });
  assert.deepEqual(selectedSource, source);
  store.mutations.setCalibrationConfig(state, { sourceCalibration: selectedSource });
  assert.deepEqual(state.sourceCalibration, source);
  store.mutations.resetAll(state);
  assert.equal(state.sourceCalibration, null);
});

test('recalibration updates the original standalone document without creating another', async () => {
  let updated;
  let updatedId;
  const timestamp = {};
  const { store } = loadStore([], {
    add: () => { throw new Error('must not create a calibration'); },
    doc: (id) => ({
      update: async (data) => { updatedId = id; updated = data; },
    }),
    serverTimestamp: timestamp,
  });
  const state = {
    ...store.state,
    pattern: [{ x: 10, y: 20 }],
    sourceCalibration: { id: 'original', source: 'standalone', userId: 'user-1', studyId: null },
  };
  await store.actions.saveCalib({ state, rootState: { predict: { calibValidationResult: null } } });
  assert.equal(updatedId, 'original');
  assert.deepEqual(updated.pattern, state.pattern);
  assert.equal(updated.updatedAt, timestamp);
  assert.equal(updated.modelComparison, null);
  assert.equal('createdAt' in updated, false);
  assert.equal('userId' in updated, false);
  assert.equal('source' in updated, false);
  assert.equal('studyId' in updated, false);
  assert.equal('sourceCalibration' in updated, false);
});

test('saving never creates a copy when the original cannot be updated', async () => {
  const { store } = loadStore([], {
    add: () => { throw new Error('must not create a calibration'); },
    doc: () => ({ update: async () => { throw new Error('permission denied'); } }),
  });
  const context = {
    state: {
      ...store.state,
      sourceCalibration: { id: 'original', source: 'standalone', userId: 'user-1', studyId: null },
    },
    rootState: { predict: {} },
  };
  const previousError = console.error;
  console.error = () => {};
  try {
    await assert.rejects(store.actions.saveCalib(context), /permission denied/);
    context.state.sourceCalibration.userId = 'other-user';
    await assert.rejects(store.actions.saveCalib(context), /own standalone/);
  } finally {
    console.error = previousError;
  }
});

test('recalculates missing comparisons from saved standalone samples and dimensions', async () => {
  const { store } = loadStore([], { router: { push: async () => {} } });
  const iris = { left_iris_x: 0.1, left_iris_y: 0.2, right_iris_x: 0.3, right_iris_y: 0.4 };
  const comparison = { selected_model: 'Ridge', models: [] };
  const pattern = [{ x: 10, y: 20, predictionX: [12], predictionY: [22] }];
  const calibration = {
    pattern, models: 'Ridge', pointNumber: 1,
    runtime: {
      circleIrisPoints: [{ ...iris, point_x: 10, point_y: 20 }],
      calibPredictionPoints: [iris],
      sourceScreen: { width: 100, height: 200 },
    },
  };
  let payload;
  const commits = {};
  await store.actions.selectCalib({
    commit: (name, value) => { commits[name] = value; },
    dispatch: async (name, value) => {
      assert.equal(name, 'sendData');
      payload = value;
      return { model_comparison: comparison };
    },
  }, calibration);
  assert.equal(payload.model, 'Ridge');
  assert.equal(payload.k, 1);
  assert.equal(payload.screenWidth, 100);
  assert.equal(payload.screenHeight, 200);
  assert.equal(commits.setCalibrationPattern, pattern);
  assert.deepEqual(commits.setCalibValidationResult, { model_comparison: comparison });
  assert.deepEqual(commits.setRuntimeData.sourceScreen, calibration.runtime.sourceScreen);
});

test('preserves saved comparison when missing points must be recalculated', async () => {
  const { store } = loadStore([], { router: { push: async () => {} } });
  const iris = { left_iris_x: 0.1, left_iris_y: 0.2, right_iris_x: 0.3, right_iris_y: 0.4 };
  const comparison = { selected_model: 'saved', models: [] };
  const prediction = { predicted_x: [12], predicted_y: [22] };
  let result;
  const previousWindow = global.window;
  global.window = { innerWidth: 100, innerHeight: 100 };
  try {
    await store.actions.selectCalib({
      commit: (name, value) => { if (name === 'setCalibValidationResult') result = value; },
      dispatch: async () => ({
        '10': { '20': prediction },
        model_comparison: { selected_model: 'recalculated', models: [] },
      }),
    }, {
      modelComparison: comparison, fixedPoints: [{ ...iris, point_x: 10, point_y: 20 }],
      calibPoints: [iris], screenWidth: 100, screenHeight: 100, k: 1, model: 'Ridge',
    });
  } finally {
    global.window = previousWindow;
  }
  assert.equal(result.model_comparison, comparison);
  assert.equal(result['10']['20'], prediction);
});

test('keeps saved canvas points when only a model comparison is restored', () => {
  const filename = path.resolve(__dirname, '../src/views/PostCalibration.vue');
  const component = require('vue-template-compiler').parseComponent(fs.readFileSync(filename, 'utf8'));
  const compiled = babel.transformSync(component.script.content, {
    filename, configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const viewModule = new Module(filename, module);
  viewModule.filename = filename;
  viewModule.paths = Module._nodeModulePaths(path.dirname(filename));
  viewModule.require = (id) => id.startsWith('@/components/') || id.startsWith('@/services/') ? {} : require(id);
  viewModule._compile(compiled, filename);
  const methods = viewModule.exports.default.methods;
  const originalPattern = [{ x: 10, y: 20, predictionX: [12], predictionY: [22] }];
  const pointsMap = { '10': { '20': { predicted_x: [14], predicted_y: [24], Accuracy: 4, PrecisionSD: 2 } } };
  const comparison = { selected_model: 'Ridge', models: [
    { model_name: 'Ridge', leave_one_point_out: { points_map: pointsMap } },
  ] };
  let displayed;
  const view = {
    originalPattern, pattern: originalPattern, modelComparison: comparison,
    calibValidationResult: { model_comparison: comparison },
    useComparisonCanvas: false, compareModel: null, activeCanvasModel: 'Ridge',
    activeSplit: 'leave_one_point_out',
    getViewportScale: () => ({ sx: 1, sy: 1 }),
    $store: {
      state: { calibration: { runtime: { sourceScreen: null } } },
      commit: (name, value) => { displayed = value; view.pattern = value; },
    },
  };
  view.getModelPointsMap = methods.getModelPointsMap.bind(view);
  view.extractPointsFromMap = methods.extractPointsFromMap.bind(view);
  methods.applyCalibResult.call(view);
  assert.deepEqual(displayed, originalPattern);
  view.useComparisonCanvas = true;
  methods.applyCalibResult.call(view);
  assert.deepEqual(displayed[0].predictionX, [14]);
  view.useComparisonCanvas = false;
  methods.applyCalibResult.call(view);
  assert.deepEqual(displayed, originalPattern);
  assert.match(component.template.content, /fromDashboard && !modelComparison/);
});

test('limits RUXAILAB post-calibration to sending the result while preserving standalone controls', () => {
  const Vue = require('vue');
  const filename = path.resolve(__dirname, '../src/views/PostCalibration.vue');
  const { template } = require('vue-template-compiler').parseComponent(fs.readFileSync(filename, 'utf8'));
  const compiled = require('vue-template-compiler').compileToFunctions(template.content);
  const findAll = (node, predicate) => {
    if (!node) return [];
    return [
      ...(predicate(node) ? [node] : []),
      ...(node.children || []).flatMap((child) => findAll(child, predicate)),
    ];
  };
  const render = (redirecting, fromDashboard = false, savingCalib = false, canvasReady = true) => {
    const vm = new Vue({
      data: () => ({
        modelComparison: { models: [] }, saveError: '', restoreError: '', sessionWarning: '', fromDashboard,
        sourceCalibration: null,
        redirectingToRuxailab: redirecting, x: 0, y: 0, precision: 0,
        accuracy: 0, dialog: false, pointNumber: 0, predictionX: [],
        predictionY: [], configDialog: false, savingCalib, canvasReady,
        recalibrating: false, recalibrationError: '',
        sentToRuxailab: false, activeCanvasModel: null, compareModel: null,
        boardView: { zoom: 1 }, referenceFrame: null,
      }),
      methods: Object.fromEntries([
        'handleCanvasClick', 'dialogCancel', 'select', 'configDialogCancel',
        'recalibrate', 'saveCalib', 'callConfigModal', 'sendCalibToRuxailab',
        'startPan', 'movePan', 'endPan', 'cancelPan', 'zoomWithWheel', 'fitBoard',
        'handleChangeCanvasModel', 'handleChangeCompareModel', 'handleChangeSplit', 'handleResetToSelected',
      ].map((name) => [name, () => {}])),
      beforeCreate() { this.$route = { query: { redirectingToRuxailab: String(redirecting) } }; },
      render: compiled.render,
      staticRenderFns: compiled.staticRenderFns,
    });
    return vm._render();
  };
  const standalone = render(false);
  const integrated = render(true);
  const byTag = (tag) => (node) => node.tag?.toLowerCase() === tag;
  const byClass = (name) => (node) => node.data?.staticClass === name;
  const standaloneReturn = findAll(standalone, byClass('back-to-calibrations'))[0];
  assert.equal(standaloneReturn.data.attrs.to, '/dashboard');
  assert.ok('outlined' in standaloneReturn.data.attrs);
  assert.equal(findAll(integrated, byClass('back-to-calibrations')).length, 0);
  const standaloneSave = findAll(standalone, byClass('save-calibration-button'))[0];
  assert.ok(standaloneSave.data.on.click);
  const header = findAll(standalone, byClass('post-header'))[0].children.filter((child) => child.tag);
  assert.equal(header.indexOf(standaloneSave), header.indexOf(standaloneReturn) + 1);
  assert.equal(findAll(integrated, byClass('save-calibration-button')).length, 0);
  assert.equal(findAll(render(false, true), byClass('save-calibration-button')).length, 0);
  assert.equal(findAll(render(false, false, false, false), byClass('save-calibration-button')).length, 0);
  const saving = render(false, false, true);
  assert.equal(findAll(saving, byClass('save-calibration-button'))[0].data.attrs.disabled, true);
  assert.equal(findAll(saving, byClass('back-to-calibrations'))[0].data.attrs.disabled, true);

  const integratedButtons = findAll(integrated, byTag('v-btn'));
  assert.equal(integratedButtons.length, 1);
  assert.match(integratedButtons[0].children[0].text, /Send calibration and return to\s+RUXAILAB/);
  assert.ok(integratedButtons[0].data.on.click);
  for (const tag of ['pointmodal', 'configmodal', 'modelcomparisonpanel']) {
    assert.equal(findAll(integrated, byTag(tag)).length, 0, tag);
    assert.equal(findAll(standalone, byTag(tag)).length, 1, tag);
  }
  assert.equal(findAll(integrated, byClass('board-toolbar')).length, 0);
  assert.equal(findAll(standalone, byClass('board-toolbar')).length, 1);
  const integratedCanvas = findAll(integrated, byTag('canvas'))[0];
  const standaloneCanvas = findAll(standalone, byTag('canvas'))[0];
  assert.deepEqual(integratedCanvas.data.on || {}, {});
  assert.ok(standaloneCanvas.data.on.pointerdown);
  assert.ok(standaloneCanvas.data.on.wheel);
});

test('marks saved, recalculable and incomplete records in the table', () => {
  const { table, component } = loadTable();
  const { canView, detailStatus, formatCreatedAt, formatTableValue, calibrationOrigin } = table.methods;
  const iris = { left_iris_x: 0.1, left_iris_y: 0.2, right_iris_x: 0.3, right_iris_y: 0.4 };
  const recalculable = {
    fixedPoints: [{ ...iris, point_x: 10, point_y: 20 }],
    calibPoints: [iris], screenWidth: 100, screenHeight: 100, k: 1, model: 'Ridge',
  };
  assert.equal(detailStatus({ pattern: [{}] }), 'Saved');
  assert.equal(detailStatus(recalculable), 'Recalculated on view');
  assert.equal(canView(recalculable), true);
  assert.equal(detailStatus({}), 'Insufficient data');
  assert.equal(canView({}), false);
  assert.ok(table.data().headers.some((header) => header.value === 'createdAt'));
  assert.match(component.template.content, /formatCreatedAt\(item\.createdAt\)/);
  const date = new Date(2024, 0, 2, 13, 4, 5);
  assert.equal(formatCreatedAt({ toDate: () => date }), '02/01/2024, 13:04:05');
  assert.equal(formatCreatedAt(undefined), '-');
  assert.equal(formatCreatedAt({ toDate: () => new Date('invalid') }), '-');
  assert.ok(table.data().headers.some((header) => header.value === 'studyId'));
  assert.equal(formatTableValue(null, 'studyId'), '-');
  assert.equal(formatTableValue(undefined, 'model'), '-');
  assert.equal(formatTableValue('  ', 'calibName'), '-');
  assert.equal(formatTableValue('00123', 'studyId'), '00123');
  assert.equal(formatTableValue(0, 'averageAccuracy'), '0.00');
  assert.equal(calibrationOrigin({ source: 'standalone' }), 'Eye Lab');
  assert.equal(calibrationOrigin({ sessionId: 'session', studyId: 'study' }), 'RUXAILAB');
  assert.equal(calibrationOrigin({ source: 'ruxailab' }), 'RUXAILAB');
  assert.equal(calibrationOrigin({ source: 'other', sessionId: 'session', studyId: 'study' }), 'Unknown');
  assert.equal(calibrationOrigin({}), 'Unknown');
  assert.ok(table.data().headers.some((header) => header.value === 'ownership' && header.text === 'Participant'));
  assert.equal(formatTableValue('Mine', 'ownership'), 'Mine');
  assert.equal(formatTableValue('Participant', 'ownership'), 'Participant');
  assert.equal(formatTableValue(null, 'ownership'), '-');
  assert.match(component.template.content, /item\.source === 'standalone' && item\.ownership === 'Mine'/);
  const integrated = { sessionId: 'session', studyId: 'study' };
  assert.deepEqual(table.computed.filteredCalibrations.call({
    search: 'ruxailab', calibrations: [{ source: 'standalone' }, integrated], calibrationOrigin,
    filterValue: table.methods.filterValue, filters: table.data().filters, invalidDateRange: false,
  }), [integrated]);
  assert.ok(table.data().headers.some((header) => header.value === 'origin'));
  assert.match(component.template.content, /<v-chip v-else-if="header\.value === 'origin'"/);
  assert.ok(table.data().headers.some((header) =>
    header.value === 'actions' && header.text === 'Actions' && !header.sortable));
  assert.match(component.template.content, /v-if="header\.value === 'actions'"/);
});

test('combines search, origin, model, point count, study, details and inclusive local dates', () => {
  const { table } = loadTable();
  const timestamp = (day, hour = 12) => ({ toDate: () => new Date(2026, 11, day, hour) });
  const records = [
    { source: 'ruxailab', model: 'Ridge', pointNumber: 9, studyId: '001', pattern: [{}], createdAt: timestamp(11, 23) },
    { source: 'ruxailab', model: 'Ridge', pointNumber: 9, studyId: '002', pattern: [{}], createdAt: timestamp(11) },
    { source: 'standalone', model: 'Ridge', pointNumber: 9, studyId: '001', pattern: [{}], createdAt: timestamp(11) },
    { source: 'ruxailab', model: 'Ridge', pointNumber: 9, studyId: '001', pattern: [{}], createdAt: timestamp(12) },
    { source: 'ruxailab', model: 'Ridge', pointNumber: 9, studyId: '001', pattern: [{}] },
  ];
  const context = { ...table.data(), ...table.methods, calibrations: records };
  Object.defineProperties(context, {
    invalidDateRange: { get: () => table.computed.invalidDateRange.call(context) },
    filterOptions: { get: () => table.computed.filterOptions.call(context) },
    filtered: { get: () => table.computed.filteredCalibrations.call(context) },
  });
  assert.equal(context.filtered.length, 5);
  context.search = 'ridge';
  Object.assign(context.filters, {
    origin: JSON.stringify('RUXAILAB'), model: JSON.stringify('Ridge'),
    pointNumber: JSON.stringify('9'), studyId: JSON.stringify('001'),
    details: JSON.stringify('Saved'), fromDate: '2026-12-11', toDate: '2026-12-11',
  });
  assert.deepEqual(context.filtered, [records[0]]);
  context.filters.toDate = '2026-12-10';
  assert.equal(context.invalidDateRange, true);
  assert.deepEqual(context.filtered, []);
  context.clearFilters();
  assert.equal(context.search, '');
  assert.equal(context.filtered.length, 5);
});

test('offers missing-field filters without confusing a literal dash with missing data', () => {
  const { table } = loadTable();
  const records = [
    { studyId: null, model: '', pointNumber: null },
    { studyId: '-', model: 'Ridge', pointNumber: 0 },
  ];
  const context = { ...table.data(), ...table.methods, calibrations: records };
  Object.defineProperty(context, 'invalidDateRange', { get: () => table.computed.invalidDateRange.call(context) });
  const options = table.computed.filterOptions.call(context);
  assert.deepEqual(options.studyId, [
    { text: '-', value: '"-"' }, { text: 'No data', value: 'null' },
  ]);
  context.filters.studyId = 'null';
  assert.deepEqual(table.computed.filteredCalibrations.call(context), [records[0]]);
  context.filters.studyId = '"-"';
  assert.deepEqual(table.computed.filteredCalibrations.call(context), [records[1]]);
  context.filters.studyId = null;
  context.filters.pointNumber = '"0"';
  assert.deepEqual(table.computed.filteredCalibrations.call(context), [records[1]]);
});

test('sorts timestamps and numeric columns in both directions, including zeros and missing values', () => {
  const { table } = loadTable();
  const { sortItems } = require('vuetify/es5/util/helpers');
  const headers = table.data().headers;
  const sorters = Object.fromEntries(headers.filter((header) => header.sort).map((header) => [header.value, header.sort]));
  const timestamp = (millis) => ({ toMillis: () => millis });
  const records = [
    { id: 'large', createdAt: timestamp(3000), pointNumber: 10, averageAccuracy: 10, averagePrecision: 10 },
    { id: 'missing', createdAt: null, pointNumber: '', averageAccuracy: null, averagePrecision: ' ' },
    { id: 'zero', createdAt: timestamp(1000), pointNumber: 0, averageAccuracy: 0, averagePrecision: 0 },
    { id: 'small', createdAt: timestamp(2000), pointNumber: '2', averageAccuracy: 2, averagePrecision: 2 },
  ];
  for (const field of ['createdAt', 'pointNumber', 'averageAccuracy', 'averagePrecision']) {
    const header = headers.find((entry) => entry.value === field);
    assert.notEqual(header.sortable, false);
    assert.deepEqual(sortItems([...records], [field], [false], 'en', sorters).map((row) => row.id),
      ['missing', 'zero', 'small', 'large']);
    assert.deepEqual(sortItems([...records], [field], [true], 'en', sorters).map((row) => row.id),
      ['large', 'small', 'zero', 'missing']);
  }
  assert.match(headers.find((header) => header.value === 'averageAccuracy').text, /\(px\)/);
  assert.match(headers.find((header) => header.value === 'averagePrecision').text, /\(px\)/);
});

