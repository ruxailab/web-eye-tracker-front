const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');
const compiler = require('vue-template-compiler');

function loadModule(file, dependencies = {}) {
  const filename = path.resolve(__dirname, '../src', file);
  const content = fs.readFileSync(filename, 'utf8');
  const source = file.endsWith('.vue') ? compiler.parseComponent(content).script.content : content;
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

const service = loadModule('services/selectedRecalibration.js');
const calibrationStore = loadModule('store/calibration.js', {
  'firebase/app': {}, 'firebase/firestore': {}, '@/router': {},
}).default;
const record = loadModule('views/DoubleCalibrationRecord.vue', {
  '../config/environment': { envConfig: {} },
  '@/services/fullscreen': { isFullscreen: () => true, requestFullscreen: async () => {} },
  '@/services/selectedRecalibration': service,
  '@tensorflow-models/face-landmarks-detection': {},
  '@tensorflow/tfjs-backend-webgl': {},
}).default;

const copy = (value) => JSON.parse(JSON.stringify(value));
const targets = [[100, 100], [100, 500], [640, 360], [900, 100], [900, 500]];
const samplesPerPoint = 3;

function sample(value, target) {
  return {
    left_iris_x: value, left_iris_y: value, right_iris_x: value, right_iris_y: value,
    ...(target ? { point_x: target[0], point_y: target[1] } : {}),
  };
}

function recordedCalibration(selected) {
  const samples = (offset, withTarget) => targets.flatMap((target, i) =>
    Array.from({ length: samplesPerPoint }, (_, j) =>
      sample(offset + i * 10 + j, withTarget ? target : null)));
  const usedPattern = targets.map(([x, y]) => ({ x, y, accuracy: '9.00', predictionX: [x], predictionY: [y] }));
  return {
    ...calibrationStore.state,
    pointNumber: targets.length,
    samplePerPoint: 90,
    pattern: usedPattern,
    mockPattern: selected.map((i) => usedPattern[i]),
    runtime: {
      usedPattern,
      circleIrisPoints: samples(1000, true),
      calibPredictionPoints: samples(2000, false),
      sourceScreen: { width: 1000, height: 600 },
      finished: false,
    },
  };
}

async function recalibrate(calibration, respond, { cancelDuringRequest = false } = {}) {
  const state = { calibration, detect: { model: {} }, predict: { calibValidationResult: 'old result' } };
  const listeners = new Map();
  const recorded = [];
  const sent = [];
  const routes = [];
  const view = {
    ...record.data(),
    $route: { query: { points: 'selected' } },
    $router: { push: (to) => routes.push(to), replace: (to) => routes.push(to) },
    $store: {
      state,
      commit(name, value) {
        if (name === 'setCalibValidationResult') state.predict.calibValidationResult = value;
        else calibrationStore.mutations[name](state.calibration, value);
      },
      dispatch: async (name, payload) => {
        if (name !== 'sendData') return undefined;
        sent.push(copy(payload));
        if (cancelDuringRequest) await view.cancelSelected();
        return respond(payload);
      },
    },
    offset: 100,
    verifyFromRuxailab: async () => {},
    startWebCamCapture: async () => {},
    stopRecord: async () => {},
    triggerAnimation: async () => {},
    schedulePressPrompt() {},
    drawPoint() {},
    isFullscreen: () => true,
    extract: async (point) => {
      const count = record.computed.predByPointCount.call(view);
      recorded.push([view.currentStep, point.x, point.y]);
      point.data = Array.from({ length: count }, () => ({ leftIris: [7, 7], rightIris: [7, 7] }));
    },
  };
  for (const name of ['advance', 'nextStep', 'savePoint', 'generatePoints', 'refreshInitialPoints',
    'startTraining', 'startValidation', 'endCalib', 'matchesRecordedScreen', 'finishSelected', 'cancelSelected']) {
    if (record.methods[name]) view[name] = record.methods[name].bind(view);
  }
  const previous = { document: global.document, window: global.window, log: console.log, error: console.error };
  global.window = { innerWidth: 1000, innerHeight: 600 };
  global.document = {
    addEventListener: (name, handler) => listeners.set(name, handler),
    removeEventListener: (name, handler) => { if (listeners.get(name) === handler) listeners.delete(name); },
    getElementById: () => ({ getContext: () => ({ clearRect() {} }) }),
  };
  console.log = console.error = () => {};
  try {
    await record.created.call(view);
    if (view.recordingReady) {
      view.startTraining();
      while (view.currentStep === 1) await listeners.get('keydown')({ key: 's' });
      view.startValidation();
      while (listeners.has('keydown')) await listeners.get('keydown')({ key: 's' });
      if (view.finishSelected) await view.finishSelected();
    }
  } finally {
    Object.assign(global, { document: previous.document, window: previous.window });
    Object.assign(console, { log: previous.log, error: previous.error });
  }
  return { view, state, recorded, sent, routes };
}

const respond = () => Object.fromEntries([100, 640, 900].map((x) => [x, Object.fromEntries(
  [100, 360, 500].map((y) => [y, { Accuracy: 1, PrecisionSD: 2, predicted_x: [x], predicted_y: [y] }])
)]));

test('records only the selected points and keeps the samples of the others', async () => {
  const before = recordedCalibration([1, 3]);
  const old = copy(before.runtime);
  const { state, recorded, sent, routes } = await recalibrate(before, respond);

  assert.deepEqual(recorded, [[1, 100, 500], [1, 900, 100], [2, 100, 500], [2, 900, 100]]);
  const expected = (samples, withTarget) => samples.map((existing, i) => {
    const point = Math.floor(i / samplesPerPoint);
    return [1, 3].includes(point) ? sample(7, withTarget ? targets[point] : null) : existing;
  });
  const { runtime } = state.calibration;
  assert.deepEqual(copy(runtime.circleIrisPoints), expected(old.circleIrisPoints, true));
  assert.deepEqual(copy(runtime.calibPredictionPoints), expected(old.calibPredictionPoints, false));
  assert.deepEqual(sent.map((payload) => [payload.circleIrisPoints, payload.calibPredictionPoints]),
    [[copy(runtime.circleIrisPoints), copy(runtime.calibPredictionPoints)]]);
  assert.deepEqual(runtime.usedPattern.map(({ x, y, accuracy }) => [x, y, accuracy]),
    targets.map(([x, y]) => [x, y, '1.00']));
  assert.deepEqual(state.calibration.mockPattern, []);
  assert.deepEqual(routes, ['/postCalibration?redirectingToRuxailab=false']);
});

test('a failed, invalid or cancelled recalibration leaves the calibration unchanged', async () => {
  for (const [reply, options] of [
    [() => { throw new Error('Network Error'); }],
    [() => null],
    [() => '<!DOCTYPE html>'],
    [respond, { cancelDuringRequest: true }],
  ]) {
    const calibration = recordedCalibration([0]);
    const old = copy(calibration);
    const { view, state, sent, routes } = await recalibrate(calibration, reply, options);
    assert.equal(sent.length, 1);
    assert.deepEqual(copy({ ...state.calibration, index: old.index }), old);
    assert.equal(state.predict.calibValidationResult, 'old result');
    if (options) {
      assert.deepEqual(routes, ['/postCalibration']);
    } else {
      assert.match(view.selectionError, /has not changed/);
      assert.equal(view.finishingCalibration, false);
      assert.deepEqual(routes, []);
    }
  }
});

test('a response without a usable result for every selected point changes nothing', async () => {
  const withPoint = (result) => () => {
    const predictions = respond();
    if (result) predictions[900][100] = { ...predictions[900][100], ...result };
    else delete predictions[900][100];
    return predictions;
  };
  for (const reply of [
    () => ({}), () => [], () => ({ error: 'failed' }), () => '{}',
    withPoint(null), withPoint({ predicted_x: [] }), withPoint({ predicted_y: undefined }),
    withPoint({ predicted_x: [null] }), withPoint({ Accuracy: null }),
  ]) {
    const calibration = recordedCalibration([1, 3]);
    const old = copy(calibration);
    const { view, state, sent, routes } = await recalibrate(calibration, reply);
    assert.equal(sent.length, 1);
    assert.deepEqual(copy({ ...state.calibration, index: old.index }), old);
    assert.equal(state.predict.calibValidationResult, 'old result');
    assert.match(view.selectionError, /has not changed.*record them again/);
    assert.equal(view.finishingCalibration, false);
    assert.deepEqual(routes, []);
  }
});

test('a point that was not selected may be missing from the response', async () => {
  const { state, routes } = await recalibrate(recordedCalibration([1]), () => {
    const predictions = respond();
    delete predictions[900][500];
    return predictions;
  });
  assert.deepEqual(state.calibration.runtime.usedPattern.map((point) => point.accuracy),
    ['1.00', '1.00', '1.00', '1.00', null]);
  assert.deepEqual(routes, ['/postCalibration?redirectingToRuxailab=false']);
});

test('refuses samples that cannot be matched to the selected points', async () => {
  const plan = (change, selected = [0]) => {
    const { runtime, mockPattern } = recordedCalibration(selected);
    change(runtime);
    return service.planSelectedRecalibration(runtime, mockPattern);
  };
  assert.equal(plan(() => {}).samplesPerPoint, samplesPerPoint);
  assert.equal(plan(() => {}, []), null);
  assert.equal(plan((runtime) => { runtime.sourceScreen = null; }), null);
  assert.equal(plan((runtime) => { runtime.calibPredictionPoints.pop(); }), null);
  assert.equal(plan((runtime) => { runtime.circleIrisPoints.reverse(); }), null);
  assert.equal(service.planSelectedRecalibration({}, []), null);

  const { view, recorded, routes } = await recalibrate(recordedCalibration([]), respond);
  assert.equal(view.recordingReady, false);
  assert.deepEqual(recorded, []);
  assert.deepEqual(routes, ['/postCalibration']);
});

test('does not start on a screen that differs from the recorded one', () => {
  const calibration = recordedCalibration([0]);
  const view = {
    ...record.data(), recordingReady: true, isFullscreen: () => true,
    selection: service.planSelectedRecalibration(calibration.runtime, calibration.mockPattern),
  };
  view.matchesRecordedScreen = record.methods.matchesRecordedScreen.bind(view);
  const previousWindow = global.window;
  global.window = { innerWidth: 1000, innerHeight: 599 };
  try {
    record.methods.startTraining.call(view);
  } finally {
    global.window = previousWindow;
  }
  assert.equal(view.calibrationStarted, false);
  assert.match(view.selectionError, /1000 × 600 px screen/);
});

test('does not mix head features into a calibration recorded without them', () => {
  const { runtime, mockPattern } = recordedCalibration([0]);
  const plan = service.planSelectedRecalibration(runtime, mockPattern);
  const captured = Array.from({ length: samplesPerPoint }, () => ({ ...sample(7), head_yaw: 1 }));
  const merge = () => service.mergeSelectedRecalibration(runtime, {
    usedPattern: [{ data: [] }], circleIrisPoints: captured, calibPredictionPoints: captured,
  }, plan);
  assert.ok(merge().circleIrisPoints.every((point) => !('head_yaw' in point)));
  runtime.circleIrisPoints.forEach((point) => { point.head_yaw = 0; });
  assert.equal(merge().circleIrisPoints[0].head_yaw, 1);
  captured.pop();
  assert.throws(merge, /Unexpected number/);
});
