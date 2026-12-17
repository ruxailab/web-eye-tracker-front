const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const babel = require('@babel/core');
const compiler = require('vue-template-compiler');
const Vue = require('vue');

const filename = path.resolve(__dirname, '../src/components/general/Toolbar.vue');
const component = compiler.parseComponent(fs.readFileSync(filename, 'utf8'));
const source = babel.transformSync(component.script.content, {
  filename, configFile: false, babelrc: false,
  plugins: ['@babel/plugin-transform-modules-commonjs'],
}).code;

function createToolbar() {
  let notify;
  let unsubscribed = false;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (id) => {
    if (id === 'firebase/app') return { auth: () => ({
      onAuthStateChanged(callback) {
        notify = callback;
        return () => { unsubscribed = true; };
      },
    }) };
    if (id === 'firebase/auth') return {};
    if (id === '@/services/postCalibrationSession') return {};
    return require(id);
  };
  loaded._compile(source, filename);
  const vm = new Vue({
    ...loaded.exports.default,
    ...compiler.compileToFunctions(component.template.content),
    beforeCreate() { this.$route = { name: 'Dashboard' }; },
  });
  vm.$mount();
  return { vm, notify: (user) => notify(user), unsubscribed: () => unsubscribed };
}

function findEmail(vnode) {
  if (vnode.data?.staticClass === 'user-email') return vnode;
  for (const child of vnode.children || []) {
    const found = findEmail(child);
    if (found) return found;
  }
}

test('toolbar follows authentication changes and displays only identified users', () => {
  const { vm, notify, unsubscribed } = createToolbar();
  assert.equal(findEmail(vm._render()), undefined);

  notify({ email: 'person@example.com', isAnonymous: false });
  const email = findEmail(vm._render());
  assert.equal(email.children[0].text.trim(), 'person@example.com');
  const identity = vm._render().children.find((child) => child.data?.staticClass === 'user-identity');
  assert.equal(identity.data.attrs.title, 'Signed in as person@example.com');
  assert.equal(identity.data.attrs['aria-label'], 'Signed in as person@example.com');
  assert.ok(identity.children.some((child) => child.data?.staticClass === 'user-label' &&
    child.children[0].text === 'Signed in as:'));

  notify({ email: 'person@example.com', isAnonymous: true });
  assert.equal(findEmail(vm._render()), undefined);
  notify({ email: null, isAnonymous: false });
  assert.equal(findEmail(vm._render()), undefined);
  notify(null);
  assert.equal(findEmail(vm._render()), undefined);

  vm.$destroy();
  assert.equal(unsubscribed(), true);
});

test('dashboard button is available only to signed-in users outside the dashboard', () => {
  const { vm, notify } = createToolbar();
  const dashboardButton = () => vm._render().children.find((child) =>
    child.tag === 'v-btn' && child.children?.some((text) => text.text?.trim() === 'Dashboard'));

  vm.$route.name = 'calibration';
  assert.equal(dashboardButton(), undefined);
  notify({ isAnonymous: true });
  assert.equal(dashboardButton(), undefined);
  notify({ isAnonymous: false });
  assert.equal(dashboardButton().data.attrs.to, '/dashboard');
  const children = vm._render().children.filter((child) => child.tag);
  const dashboardIndex = children.indexOf(children.find((child) =>
    child.tag === 'v-btn' && child.data.attrs.to === '/dashboard'));
  assert.equal(children[dashboardIndex + 1].children[0].text.trim(), 'Logout');
  vm.$route.name = 'Dashboard';
  assert.equal(dashboardButton(), undefined);
  notify(null);
  vm.$route.name = 'Login';
  assert.equal(dashboardButton(), undefined);
  vm.$destroy();
});
