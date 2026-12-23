# mail-notifier

お名前.com のメールボックスを GitHub Actions が5分おきに IMAP で確かめ、
指定した差出人からの新着メールを Discord に知らせる。PC を付けておく必要はない。

- メールは**読み取り専用**で開く(既読にならない・消さない)。本文は読まない。
- 通知の中身は「差出人・件名・日時」だけ。ログにもメールの内容は出さない。
- 初回は、いまあるメールを通知せず「ここから先」を見張る。
- どこまで知らせたかは `state.json`(最後に見たメールの番号)に記録し、Actions が書き戻す。
- 失敗したら Actions が赤になり、GitHub からメールで知らせが来る。

## 準備

1. **Discord の Webhook URL** を用意する(チャンネルの設定 → 連携サービス → ウェブフック)。
2. **IMAP の接続先**を確かめる。Webメールが `webmailXXXX.onamae.ne.jp` なら、受信サーバーは
   `mailXXXX.onamae.ne.jp`。
3. このフォルダを GitHub のリポジトリにして push する。定期実行は、Secrets を入れ終えるまで止めておく
   (設定がないまま動くと5分おきに失敗のメールが来るため)。
4. リポジトリの Settings → Secrets and variables → Actions → **New repository secret** で次を登録する。

| 名前 | 中身 | 必須 |
|---|---|---|
| `IMAP_HOST` | 受信サーバー名 | ○ |
| `IMAP_USER` | 見張るメールアドレス(ログイン名) | ○ |
| `IMAP_PASSWORD` | そのメールのパスワード | ○ |
| `WATCH_FROM` | 知らせてほしい差出人。複数はカンマ区切り(下の「差出人の書き方」) | ○ |
| `DISCORD_WEBHOOK_URL` | Discord の Webhook URL | ○ |
| `IMAP_PORT` | 993 以外のとき | |
| `IMAP_FOLDER` | INBOX 以外のとき | |

5. Actions のタブ → `check-mail` → **Enable workflow**(止めてあれば)→ **Run workflow** で一度手で動かす。
   1回目は「基準を UID ○○ にしました」と出れば成功(この回は通知しない)。
6. 見張る差出人から試しにメールを送り、次の回(最大で5〜十数分後)に Discord に届くか確かめる。

## 試しに送る

Actions のタブ → `check-mail` → **Run workflow** で、「試しに見本の通知を1通だけ送る」にチェックを入れて実行すると、
見本の通知が1通だけ Discord に届く。メールボックスは見ず、`state.json` も変わらない。

## 届く通知の中身

- 1行目: 「📧 <差出人のアドレス> からメールが届きました」
- 枠の中: 件名、差出人(表示名とアドレス)、日時(日本時間。例: `2026-11-13（金）14:05`)
- 本文は入らない。件名に `@everyone` があっても呼び出しは起きない。

## 差出人の書き方(`WATCH_FROM`)

`*` は「@ 以外の0文字以上」。大文字小文字は区別しない。カンマで区切って並べる。

| 書き方 | 一致するもの |
|---|---|
| `boss@x.jp` | その人だけ(`xboss@x.jp` は別) |
| `*@x.jp` | x.jp のすべて(サブドメイン `a@sub.x.jp` は含まない) |
| `*yamada*@*` | @ より前に yamada を含む人(ドメインは問わない) |

すべてに一致する `*@*` は、大量の通知を防ぐため無視する。

## 5分おきの呼び出し(Google Apps Script)

`gas/src/` を Apps Script に置き、5分おきに `check-mail` を呼び出す。

1. GitHub で fine-grained personal access token を作る。対象は `mail-notifier` だけ、権限は Actions の Read and write だけ。
2. Apps Script の「プロジェクトの設定」→「スクリプト プロパティ」に `GITHUB_TOKEN` として入れる。
3. エディタで `setup` を1回実行し、許可する。止めるときは `stop` を実行する。

トークンの期限が切れると呼び出しが止まり、Google から失敗のメールが届く。作り直して入れ替える。

## 注意

- **遅れ**: GitHub 自身の定期実行は大幅に間引かれる(2026-11〜12 の実測で中央値7.3時間おき)。そのため Apps Script から5分おきに呼び出す。
- **費用**: 公開リポジトリなら無料。非公開リポジトリは無料枠が月2000分で、5分おきだと超える
  (1回ごとに1分として数えられ、月に約8600回になる)。非公開にするなら、
  `.github/workflows/check-mail.yml` の cron を `*/30 * * * *`(30分おき)などにする。
- **公開リポジトリでも** Secrets の中身は見えず、ログにも伏せ字で出る。ただし、ほかの人に見えるのは
  コード・`state.json`(メールの番号だけ)・実行の記録。
- **60日の休止**: 公開リポジトリは、60日間動きがないと定期実行が止まる。Apps Script が見つけて有効に戻す(手で止めたものは戻さない)。
- **差出人の偽装**: 差出人の欄は書き換えられるので、なりすましのメールにも通知は来る(通知だけなので害は小さい)。

## 手元でのテスト

```bash
python -X utf8 -m unittest -v test_check_mail
```

```bash
node --test gas/test/main.test.js
```
