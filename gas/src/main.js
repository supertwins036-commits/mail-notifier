/**
 * GitHub Actions の check-mail を5分おきに呼び出す(GitHub 自身の定期実行は数時間おきに間引かれるため)。
 *
 * 準備: プロジェクトの設定 → スクリプト プロパティに GITHUB_TOKEN を入れ、setup を1回実行する。
 * GITHUB_TOKEN は、mail-notifier だけを対象に Actions を Read and write にした fine-grained token。
 * 止めるときは stop を実行する。
 */
var WORKFLOW_API = 'https://api.github.com/repos/supertwins036-commits/mail-notifier/actions/workflows/check-mail.yml';
var INTERVAL_MINUTES = 5;

/** 最初に1回だけ実行する。トークンを確かめてから、5分おきのトリガーを1つだけ作る。 */
function setup() {
  tick();
  stop();
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(INTERVAL_MINUTES).create();
  console.log(INTERVAL_MINUTES + '分おきの呼び出しを始めました');
}

/** 5分おきの呼び出しを止める。 */
function stop() {
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(trigger);
  });
}

/** トリガーから呼ばれる本体。失敗は例外にして、Google からの失敗のメールで気づけるようにする。 */
function tick() {
  var state = JSON.parse(callGitHub('get', '', null, [200])).state;
  if (state === 'disabled_inactivity') {
    // 60日間動きがないと GitHub が止める。これだけは自動で有効に戻す
    callGitHub('put', '/enable', null, [204]);
  } else if (state !== 'active') {
    // 本人が手で止めたものなどは、勝手に動かさない
    console.warn('check-mail が止まっているので呼び出しません: ' + state);
    return;
  }
  callGitHub('post', '/dispatches', { ref: 'main' }, [200, 204]);
}

function callGitHub(method, path, body, expectedCodes) {
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token || !token.trim()) throw new Error('スクリプト プロパティに GITHUB_TOKEN がありません');
  var options = {
    method: method,
    headers: { Authorization: 'Bearer ' + token.trim(), Accept: 'application/vnd.github+json' },
    muteHttpExceptions: true
  };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  var response = UrlFetchApp.fetch(WORKFLOW_API + path, options);
  var code = response.getResponseCode();
  if (expectedCodes.indexOf(code) < 0) {
    var hint = code === 401 ? '(トークンの期限切れか、写し間違い)'
      : code === 403 || code === 404 ? '(トークンの対象リポジトリか、Actions の権限が足りない)' : '';
    throw new Error('GitHub の呼び出しに失敗しました: HTTP ' + code + hint);
  }
  return response.getContentText();
}
