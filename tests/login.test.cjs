const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');
const compiler = require('vue-template-compiler');
const Vue = require('vue');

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

const policyFile = path.resolve(__dirname, '../src/services/passwordPolicy.js');
const policy = loadModule(policyFile, fs.readFileSync(policyFile, 'utf8'));
const viewFile = path.resolve(__dirname, '../src/views/Login.vue');
const component = compiler.parseComponent(fs.readFileSync(viewFile, 'utf8'));

function createView(overrides = {}, query = {}) {
  const calls = [];
  const auth = {
    setPersistence: async (value) => calls.push(['persistence', value]),
    signInWithEmailAndPassword: async (...args) => calls.push(['signIn', ...args]),
    createUserWithEmailAndPassword: async (...args) => {
      calls.push(['register', ...args]);
      return {
        user: {
          uid: 'new-user',
          email: args[0],
          displayName: null,
          sendEmailVerification: async () => calls.push(['sendEmailVerification']),
        },
      };
    },
    signInWithPopup: async (provider) => calls.push(['google', provider]),
    ...overrides,
  };
  const userWrites = [];
  const firebase = {
    auth: () => auth,
    firestore: () => ({
      collection: (name) => ({
        doc: (uid) => ({
          set: async (data) => userWrites.push({ name, uid, data }),
        }),
      }),
    }),
  };
  firebase.auth.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session' } };
  firebase.auth.GoogleAuthProvider = class GoogleAuthProvider {};
  const options = loadModule(viewFile, component.script.content, {
    'firebase/app': firebase,
    'firebase/auth': {},
    'firebase/firestore': {},
    '@/components/general/Toolbar.vue': {},
    '@/services/passwordPolicy': policy,
  }).default;
  const vm = new Vue({
    ...options,
    beforeCreate() {
      this.$route = { query };
      this.$router = { push: async (target) => calls.push(['redirect', target]) };
    },
  });
  vm.$refs.form = {
    validate: () => [
      ...vm.emailRules.map((rule) => rule(vm.email)),
      ...vm.passwordRules.map((rule) => rule(vm.password)),
      ...(vm.register ? vm.confirmRules.map((rule) => rule(vm.confirmPassword)) : []),
    ].every((result) => result === true),
    resetValidation: () => {},
  };
  return { vm, calls, firebase, userWrites };
}

test('password policy matches RUXAILAB requirements, including email and number patterns', () => {
  const unmet = (password, email = 'person@example.com') =>
    policy.getPasswordRequirements(password, email).filter(({ met }) => !met).map(({ key }) => key);
  assert.deepEqual(unmet('CorrectHorse9!', 'researcher@example.com'), []);
  assert.ok(unmet('short').includes('length'));
  assert.ok(unmet('StrongPassword!').includes('number'));
  assert.ok(unmet('BOBStrong9!', 'bob.smith@example.com').includes('email'));
  assert.ok(unmet('test-word', 'prefix-testword55@example.com').includes('email'));
  assert.ok(!unmet('MailService9!', 'person@mail.com').includes('email'));
  for (const digits of ['111', '1234', '4321', '1212']) {
    assert.ok(unmet(`StrongPass${digits}!`).includes('pattern'), digits);
  }
  assert.ok(!unmet('StrongPass2026!').includes('pattern'));
});

test('signup validates confirmation and policy, while allowing old passwords on sign-in', async () => {
  const { vm, calls, userWrites } = createView();
  vm.email = ' PERSON@example.com ';
  vm.password = 'old';
  await vm.submit();
  assert.deepEqual(calls, [
    ['persistence', 'local'], ['signIn', 'person@example.com', 'old'], ['redirect', '/dashboard'],
  ]);
  calls.length = 0;
  vm.register = true;
  vm.confirmPassword = 'old';
  await vm.submit();
  assert.deepEqual(calls, []);
  vm.password = 'CorrectHorse9!';
  vm.confirmPassword = 'different';
  await vm.submit();
  assert.deepEqual(calls, []);
  vm.confirmPassword = vm.password;
  await vm.submit();
  assert.deepEqual(calls, [
    ['persistence', 'local'], ['register', 'person@example.com', 'CorrectHorse9!'], ['redirect', '/dashboard'],
  ]);
  assert.deepEqual(userWrites, [{
    name: 'users',
    uid: 'new-user',
    data: { displayName: '', email: 'person@example.com', accessLevel: 1 },
  }]);
  assert.ok(!calls.some(([name]) => name === 'sendEmailVerification'));
});

test('Google login shares the redirect and persistence and rejects concurrent attempts', async () => {
  let resolvePopup;
  const { vm, calls, firebase } = createView({
    signInWithPopup: (provider) => {
      calls.push(['google', provider]);
      return new Promise((resolve) => { resolvePopup = resolve; });
    },
  }, { redirect: '/calibration/camera' });
  vm.rememberMe = false;
  const pending = vm.signInWithGoogle();
  await Promise.resolve();
  await vm.signInWithGoogle();
  assert.equal(vm.loadingType, 'google');
  assert.deepEqual(calls[0], ['persistence', 'session']);
  assert.ok(calls[1][1] instanceof firebase.auth.GoogleAuthProvider);
  assert.equal(calls.length, 2);
  resolvePopup();
  await pending;
  assert.deepEqual(calls[2], ['redirect', '/calibration/camera']);
  assert.equal(vm.loadingType, '');
});

test('Google errors remain visible, and unsafe redirects fall back to the dashboard', async () => {
  const failure = createView({
    signInWithPopup: async () => { throw { code: 'auth/popup-blocked', message: 'Popup blocked' }; },
  });
  await failure.vm.signInWithGoogle();
  assert.equal(failure.vm.error, 'Popup blocked');
  assert.equal(failure.vm.loadingType, '');
  assert.ok(!failure.calls.some(([name]) => name === 'redirect'));

  const success = createView({}, { redirect: '//example.com' });
  await success.vm.signInWithGoogle();
  assert.deepEqual(success.calls[success.calls.length - 1], ['redirect', '/dashboard']);
});

test('login template compiles and preserves integration error messages', () => {
  assert.deepEqual(compiler.compile(component.template.content).errors, []);
  assert.match(createView({}, { error: 'integration' }).vm.error, /reopen it from RUXAILAB/);
  assert.match(createView({}, { error: 'auth' }).vm.error, /restore your session/);
});
