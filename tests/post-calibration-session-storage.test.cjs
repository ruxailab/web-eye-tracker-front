const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');

function loadModule(filename, source) {
  const compiled = babel.transformSync(source, {
    filename, configFile: false, babelrc: false,
    plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const serviceFile = path.resolve(__dirname, '../src/services/postCalibrationSession.js');
const session = loadModule(serviceFile, fs.readFileSync(serviceFile, 'utf8'));
const DB_NAME = 'eye-lab-post-calibration-db';
const PREFIX = 'eye-lab-post-calibration:';
const TOKEN = 'a'.repeat(64);
const DAY = 24 * 60 * 60 * 1000;

function memoryStorage() {
  const entries = new Map();
  return {
    get length() { return entries.size; },
    key: (index) => Array.from(entries.keys())[index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key),
  };
}

// Minimal asynchronous IndexedDB: enough for open, get, put, delete, clear and cursors.
// Data lives outside any tab, like the browser's on-disk IndexedDB.
function memoryIndexedDB() {
  const databases = new Map();
  const later = (fn) => setTimeout(fn, 0);
  const fire = (req, type) => req[`on${type}`]?.({ target: req });

  function transaction(stores) {
    const tx = { oncomplete: null, onerror: null, error: null };
    let pending = 0;
    let done = false;
    const settle = () => later(() => {
      if (!pending && !done) { done = true; tx.oncomplete?.({ target: tx }); }
    });
    const run = (fn) => {
      const req = { result: undefined, error: null };
      pending++;
      later(() => {
        try { req.result = fn(); fire(req, 'success'); } catch (error) {
          req.error = error; fire(req, 'error');
        }
        pending--; settle();
      });
      return req;
    };
    tx.objectStore = (name) => {
      const store = stores.get(name);
      return {
        get: (key) => run(() => structuredClone(store.get(key))),
        put: (value, key) => run(() => { store.set(key, structuredClone(value)); return key; }),
        delete: (key) => run(() => { store.delete(key); }),
        clear: () => run(() => { store.clear(); }),
        openCursor: () => {
          const req = { result: null, error: null };
          const keys = Array.from(store.keys());
          let index = 0;
          pending++;
          const step = () => later(() => {
            if (index < keys.length) {
              const key = keys[index++];
              req.result = {
                key, value: structuredClone(store.get(key)),
                continue: step,
                delete: () => run(() => { store.delete(key); }),
              };
              fire(req, 'success');
            } else {
              req.result = null;
              fire(req, 'success');
              pending--; settle();
            }
          });
          step();
          return req;
        },
      };
    };
    settle();
    return tx;
  }

  return {
    open(name) {
      const req = { result: null, error: null };
      later(() => {
        const fresh = !databases.has(name);
        if (fresh) databases.set(name, new Map());
        const stores = databases.get(name);
        req.result = {
          objectStoreNames: { contains: (store) => stores.has(store) },
          createObjectStore: (store) => { stores.set(store, new Map()); },
          transaction: () => transaction(stores),
          close: () => {},
        };
        if (fresh) fire(req, 'upgradeneeded');
        fire(req, 'success');
      });
      return req;
    },
    records() {
      const stores = databases.get(DB_NAME);
      return stores?.get('sessions') ?? new Map();
    },
  };
}

function snapshot(overrides = {}) {
  return {
    version: 1, integrated: true, uid: null, integrationToken: TOKEN, sentToRuxailab: false,
    calibration: {
      calibName: 'example',
      runtime: {
        usedPattern: [{ x: 10, y: 20 }],
        circleIrisPoints: [{ left_iris_x: 0.1 }],
        calibPredictionPoints: [{ left_iris_x: 0.2 }],
      },
    },
    result: null,
    ...overrides,
  };
}

function freshBrowser() {
  const idb = memoryIndexedDB();
  global.indexedDB = idb;
  global.sessionStorage = memoryStorage();
  return idb;
}

// Closing the tab (or the browser) drops sessionStorage but keeps IndexedDB on disk.
function closeTab() {
  global.sessionStorage = memoryStorage();
}

test('the RUXAILAB token is never written to IndexedDB but survives a refresh in the same tab', async () => {
  const idb = freshBrowser();
  const id = '1'.repeat(32);
  await session.savePostCalibrationSession(id, snapshot());

  const stored = idb.records().get(PREFIX + id);
  assert.ok(stored, 'the snapshot is kept in IndexedDB');
  assert.equal(JSON.stringify(stored).includes(TOKEN), false);

  const restored = await session.readPostCalibrationSession(id);
  assert.equal(restored.integrationToken, TOKEN);
  assert.deepEqual(restored.calibration, snapshot().calibration);
});

test('a session cannot be reopened after its tab or the browser is closed', async () => {
  freshBrowser();
  const integrated = '2'.repeat(32);
  const standalone = '3'.repeat(32);
  await session.savePostCalibrationSession(integrated, snapshot());
  await session.savePostCalibrationSession(standalone, snapshot({
    integrated: false, uid: 'user-1', integrationToken: null,
  }));

  closeTab();

  assert.equal(await session.readPostCalibrationSession(integrated), null);
  assert.equal(await session.readPostCalibrationSession(standalone), null);
});

test('sessions older than a day, and ones stored without a save time, are deleted', async () => {
  const idb = freshBrowser();
  const now = Date.now();
  const recent = '4'.repeat(32);
  await session.savePostCalibrationSession(recent, snapshot());
  // Written directly, as earlier versions or long-closed tabs would have left them.
  idb.records().set(PREFIX + '5'.repeat(32), { ...snapshot(), savedAt: now - DAY - 1000 });
  idb.records().set(PREFIX + '6'.repeat(32), snapshot());
  idb.records().set(PREFIX + '7'.repeat(32), { ...snapshot(), savedAt: now - DAY + 60000 });

  await session.readPostCalibrationSession(recent);

  assert.deepEqual(Array.from(idb.records().keys()).sort(), [
    PREFIX + '4'.repeat(32), PREFIX + '7'.repeat(32),
  ]);
});

test('signing out still removes every stored session and token', async () => {
  const idb = freshBrowser();
  await session.savePostCalibrationSession('8'.repeat(32), snapshot());
  await session.savePostCalibrationSession('9'.repeat(32), snapshot());

  await session.clearPostCalibrationSession();

  assert.equal(idb.records().size, 0);
  assert.equal(global.sessionStorage.length, 0);
  assert.equal(await session.readPostCalibrationSession('8'.repeat(32)), null);
});

test('without IndexedDB the whole session stays in sessionStorage', async () => {
  global.indexedDB = undefined;
  global.sessionStorage = memoryStorage();
  const id = 'a'.repeat(32);
  await session.savePostCalibrationSession(id, snapshot());

  assert.equal((await session.readPostCalibrationSession(id)).integrationToken, TOKEN);
  closeTab();
  assert.equal(await session.readPostCalibrationSession(id), null);
});
