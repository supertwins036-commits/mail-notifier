const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');

function load({ state = 'active', token = 'dummy', codes = {}, triggers = [] } = {}) {
  const calls = [];
  const live = triggers.map((name) => ({ getHandlerFunction: () => name }));
  const context = {
    console: { log() {}, warn() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => token }) },
    UrlFetchApp: {
      fetch(url, options) {
        const action = url.split('check-mail.yml')[1];
        calls.push(options.method + action);
        const code = codes[action] || (action === '' ? 200 : 204);
        return { getResponseCode: () => code, getContentText: () => JSON.stringify({ state }) };
      },
    },
    ScriptApp: {
      getProjectTriggers: () => live.slice(),
      deleteTrigger: (t) => live.splice(live.indexOf(t), 1),
      newTrigger: (name) => ({
        timeBased: () => ({
          everyMinutes: () => ({ create: () => live.push({ getHandlerFunction: () => name }) }),
        }),
      }),
    },
  };
  vm.runInNewContext(source, context);
  return { context, calls, names: () => live.map((t) => t.getHandlerFunction()) };
}

test('動いているときは実行を1回呼び出す', () => {
  const { context, calls } = load();
  context.tick();
  assert.deepStrictEqual(calls, ['get', 'post/dispatches']);
});

test('60日の休止は有効に戻してから呼び出す', () => {
  const { context, calls } = load({ state: 'disabled_inactivity' });
  context.tick();
  assert.deepStrictEqual(calls, ['get', 'put/enable', 'post/dispatches']);
});

test('手で止めたものは動かさない', () => {
  const { context, calls } = load({ state: 'disabled_manually' });
  context.tick();
  assert.deepStrictEqual(calls, ['get']);
});

test('失敗は例外になり、トークンは出さない', () => {
  const { context } = load({ token: 'SECRET', codes: { '/dispatches': 403 } });
  assert.throws(() => context.tick(), (e) => /403/.test(e.message) && !/SECRET/.test(e.message));
  assert.throws(() => load({ token: null }).context.tick(), /GITHUB_TOKEN/);
});

test('setup を繰り返してもトリガーは1つだけで、ほかのトリガーは残る', () => {
  const { context, names } = load({ triggers: ['other', 'tick'] });
  context.setup();
  context.setup();
  assert.deepStrictEqual(names(), ['other', 'tick']);
});

test('トークンが使えなければトリガーを作らない', () => {
  const { context, names } = load({ codes: { '': 401 } });
  assert.throws(() => context.setup(), /401/);
  assert.deepStrictEqual(names(), []);
});
