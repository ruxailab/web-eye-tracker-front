const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');
const compiler = require('vue-template-compiler');
const Vue = require('vue');

const filename = path.resolve(__dirname, '../src/components/calibration/PointModal.vue');
const component = compiler.parseComponent(fs.readFileSync(filename, 'utf8'));
const source = babel.transformSync(component.script.content, {
  filename, configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-modules-commonjs'],
}).code;
const loaded = new Module(filename, module);
loaded.filename = filename;
loaded.paths = Module._nodeModulePaths(path.dirname(filename));
loaded._compile(source, filename);
const modal = loaded.exports.default;

function createModal(props, threshold = 50) {
  return new Vue({
    ...modal,
    ...compiler.compileToFunctions(component.template.content),
    propsData: props,
    beforeCreate() {
      this.$store = { state: { calibration: { threshold, pattern: [], mockPattern: [] } } };
    },
  });
}

test('displays real zero and missing or invalid metrics without quality colors', () => {
  const vm = createModal({ accuracy: 0, precision: '2.345' });
  assert.equal(vm.accuracyDisplay, '0.00 px');
  assert.equal(vm.precisionDisplay, '2.35 px');
  const renderText = (node) => [
    node.text || '',
    ...(node.children || []).flatMap(renderText),
  ];
  const rendered = renderText(vm._render()).join(' ');
  assert.match(rendered, /Mean error/);
  assert.match(rendered, /Spread \(SD\)/);
  assert.doesNotMatch(rendered, /mdi-circle/);

  for (const value of [null, undefined, '', '  ', 'NaN', NaN, Infinity, -1]) {
    assert.equal(modal.computed.accuracyDisplay.call({ accuracy: value }), 'Unavailable');
    assert.equal(modal.computed.precisionDisplay.call({ precision: value }), 'Unavailable');
  }
});

test('reports unavailable centroid when no samples are within the threshold', () => {
  const vm = createModal({ x: 0, y: 0, predictionX: [100], predictionY: [0] });
  assert.equal(vm.samplesWithinThreshold, 0);
  assert.equal(vm.centroidDistance, 'Unavailable');
});

test('shows the sample statistics together when predictions are present', () => {
  const vm = createModal({ x: 0, y: 0, predictionX: [0, 100], predictionY: [0, 0] });
  const renderText = (node) => [node.text || '', ...(node.children || []).flatMap(renderText)];
  const text = renderText(vm._render()).join(' ');
  assert.match(text, /Total Samples:.*2/);
  assert.match(text, /Within Threshold \(50 px\):.*1\/2 \(50\.0%\)/);
  assert.match(text, /Centroid Offset \(within threshold\):.*0\.00 px/);
  assert.match(text, /Distance Range:.*0\.00 - 100\.00 px/);

  const empty = createModal({});
  assert.doesNotMatch(renderText(empty._render()).join(' '), /Sample Statistics/);
});

test('shows position units and explains plot symbols', () => {
  const vm = createModal({ x: 10, y: 20, predictionX: [12], predictionY: [22] });
  const renderText = (node) => [node.text || '', ...(node.children || []).flatMap(renderText)];
  const text = renderText(vm._render()).join(' ');
  assert.match(text, /Position \(x, y\) in px/);
  assert.match(text, /\(10, 20\)/);
  assert.match(text, /Within:.*at or within the distance threshold/);
  assert.match(text, /Outside:.*beyond the distance threshold/);
  assert.match(text, /Centroid:.*Mean position of predictions within the threshold/);
  assert.match(text, /Target:.*calibration point/);
  assert.match(text, /Dashed circle:.*distance threshold around the target/);
});

test('plots both axes and the threshold circle at the same scale', () => {
  const vm = createModal({
    x: 0, y: 0, predictionX: [10, 0, 300], predictionY: [0, 10, 0],
  }, '50');
  const arcs = [];
  const ctx = {
    fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    setLineDash() {}, fill() {},
    arc(x, y, radius) { arcs.push({ x, y, radius }); },
  };
  vm.$refs.scatterCanvas = { width: 200, height: 200, getContext: () => ctx };
  vm.drawScatterPlot();
  const [circle, xPoint, yPoint] = arcs;
  assert.ok(Math.abs((xPoint.x - circle.x) - (yPoint.y - circle.y)) < 1e-10);
  assert.ok(Math.abs(circle.radius - (xPoint.x - circle.x) * 5) < 1e-10);
  assert.ok(circle.x - circle.radius >= 0 && circle.x + circle.radius <= 200);
  assert.ok(circle.y - circle.radius >= 0 && circle.y + circle.radius <= 200);

  const zero = createModal({ x: 0, y: 0, predictionX: [0], predictionY: [0] }, 0);
  arcs.length = 0;
  zero.$refs.scatterCanvas = vm.$refs.scatterCanvas;
  zero.drawScatterPlot();
  assert.deepEqual(arcs[0], { x: 100, y: 100, radius: 0 });
});
