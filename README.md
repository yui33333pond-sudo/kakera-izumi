# 유리（YURI、旧 vitrine）

仕様と作る順番は [SPEC.md](SPEC.md)。学びを、透明な棚に並べて育てる書庫（前の「かけらの泉」を作り替えたもの）。

- 意味の近さは **端末の中で動く無料モデル**（multilingual-e5-small）で計算。外部の有料APIは使わない。
  初回だけモデル（約120MB）を Hugging Face から読み込み、以後はブラウザに保存されたものを使う。
- 保存先は Supabase（Free）。**ログインした本人の行しか読めない・書けない**（RLS）。新規登録は止める。
- 試すだけなら `?demo` を付けて開くと、ブラウザの中だけで動く（閉じると消える）。

## 1. Supabase の準備（ダッシュボードで。キーはどこにも貼らない）

1. **SQL Editor** → New query → `supabase/01_schema.sql` の中身を丸ごと貼って **Run**。
2. **Authentication → Users → Add user → Create new user**
   自分のメールアドレスと、**ログインに使うパスワード**（パスワード管理に保存しておく）を入れ、**Auto Confirm User** にチェック。
3. **Authentication → Sign In / Providers**（Settings）で **Allow new users to sign up をオフ**。
   これで自分以外はアカウントを作れない。

アプリにはメールアドレスとパスワードで入る（無料プランではログイン用メールの文面を変えられないため、メールのコード方式はやめた）。

## 2. config.js に鍵を入れる（自分のエディタで）

**Project Settings → API Keys**（または Data API）から次の2つを `config.js` に貼る。

- `supabaseUrl`：Project URL（`https://xxxx.supabase.co`）
- `supabaseKey`：**Publishable key**（`sb_publishable_…`）または旧 **anon public** キー

この2つは公開される前提の鍵で、RLS があるので他人には何も見えない。
**`service_role` / `secret` キーは絶対に入れない。**

## 3. 手元で試す

```bash
cd ~/Desktop/アプリ/KAKERA && python3 -m http.server 8765
```

ブラウザで http://localhost:8765 を開き、メールアドレスとパスワードで入る。

## 4. 公開（GitHub Pages・無料）

GitHub に **public** リポジトリ（例：`kakera-izumi`）を作ってこのフォルダを push し、
Settings → Pages → Branch: `main` / `(root)` で公開。PCでもスマホでも同じURLで開ける。
（無料の GitHub Pages は public リポジトリのみ。中に入っている鍵は上の公開用だけなので問題ない）

## 5. Gmail の見張り番（メルマガの自動取り込み）

### A. 取り込み専用の鍵を作る（Supabase）

1. **SQL Editor** で `supabase/02_ingest.sql` を丸ごと貼って **Run**
2. New query で次を実行（メールアドレスは泉にログインするときのもの）

   ```sql
   select kakera_private.issue_ingest_token('ログインに使うメールアドレス');
   ```

3. 下に出た長い英数字が **取り込み専用の鍵**。一度しか表示されないので、すぐ B-3 で使う
   （この鍵でできるのは泉にかけらを足すことだけ。読む・消すはできない）

### B. Apps Script を置く（メルマガ用の Gmail アカウントで）

1. メルマガが届く Google アカウントでログインして https://script.google.com → **新しいプロジェクト**
2. 中身を全部消して `gas/gmail-watcher.gs` を丸ごと貼り、💾 保存。名前は「泉の見張り番」など
3. 左の ⚙ **プロジェクトの設定** → 下の **スクリプト プロパティを追加** で5つ入れる

   | プロパティ | 値 |
   |---|---|
   | `SUPABASE_URL` | config.js と同じ Project URL |
   | `SUPABASE_KEY` | config.js と同じ Publishable key |
   | `INGEST_TOKEN` | A-3 の鍵 |
   | `SENDERS` | 取り込むメルマガの差出人。カンマ区切り。`@example.com` と書けばそのドメイン全部 |
   | `YAHOO_ADDRESS` | 自分の Yahoo メールのアドレス（ここからの転送だけ受け付ける） |

4. 左の `<>` エディタに戻り、上の関数選びで **tryIt** → ▶ 実行
   - 初回は権限の確認が出る。「このアプリは Google で確認されていません」と出たら
     **詳細 → 泉の見張り番（安全ではないページ）に移動 → 許可**（自分で書いたスクリプトなので大丈夫）
   - 下の実行ログに「沈む予定のメール」と各段落の頭が出る。まだ何も送っていない
5. 中身がよさそうなら、関数選びで **setup** → ▶ 実行。これで1時間ごとに動き出す

取り込んだメールのスレッドには `kakera-done` ラベルが付く（受け付けなかったメールにも「見た」印として付く）。

**メルマガが入ってこないとき**：関数選びで **listSenders** → ▶ 実行。最近14日の差出人が多い順に出る（✓ が取り込む差出人）。
取り込みたいアドレスを `SENDERS` に足してから **recheck** を実行すると、最近14日の「見た」印を外してもう一度見張る（同じメールは二度入らない）。
差出人を足したいときは `SENDERS` を書き換えるだけ。過去14日分までさかのぼって見る。
取り込んだかけらは、アプリを開いたときに端末で意味を計算する（それまで波紋・検索には出ない）。

## 6. 「泉行き」ラベルをまとめて取り込む（Gmail）

5 で置いた Apps Script に入っている。差出人は問わず、転送メールなら前置きを取る。

1. Apps Script のエディタで、いまの中身を全部消して最新の `gas/gmail-watcher.gs` を貼り直し、💾 保存
   （貼り直したら **setup** をもう一度実行する。1時間ごとの見張りが正しく取り込むようになる）
2. 関数選びで **tryFolder** → ▶ 実行。最初の5通ぶんの「何が沈むか」がログに出る（まだ送らない）
3. よければ **importFolder** → ▶ 実行。量が多いときは、6分の制限の手前で止まって1分後に自動で続きから動く
   - ログの最後に「全部終わった」と出たら完了
   - 取り込んだスレッドには `kakera-folder-done` ラベルが付く。あとで「泉行き」に足したメールは、もう一度 importFolder を実行すれば足した分だけ入る
   - ラベル名が違うときは、スクリプト プロパティに `FOLDER_LABEL` を足して名前を入れる
   - メルマガ用とは別の Gmail アカウントにラベルがあるときは、そのアカウントで同じように新しいプロジェクトを作り、
     スクリプト プロパティを入れて tryFolder / importFolder だけ使えばよい（setup は不要）

## 7. vitrine の表（SQL をもう1つ）

**SQL Editor** で `supabase/09_vitrine.sql` を丸ごと貼って **Run**（何度実行しても大丈夫）。

- 書庫の場所・監基報の節・原文の段落・カード（私語訳／科目の行／追記）・付箋・つながり の表ができる。どれも自分の行だけ（RLS）。
- 前の泉のかけら・柱・ページ・英単語は消さない。かけらは「前の泉」として探す欄に出て、「箱に納める」で箱の追記になる。
- 意味のモデルを替えたので、かけらの「意味」だけは一度空にして、アプリを開いたときに計算し直す（本文はそのまま）。
- 書庫の並び（監基報の番号、勘定科目の並び）は `library.js` に書いてあり、ログインしたときに足りない場所を足す。

## 8. 付箋（iPhone のショートカットで、アプリを開かずに）

### A. 付箋専用の鍵を作る（Supabase）

SQL Editor で次を実行（メールアドレスは vitrine にログインするもの）。出てきた長い英数字が **付箋専用の鍵**。一度しか表示されない。
この鍵でできるのは付箋を足すことだけ（読む・消すはできない）。**チャットには貼らない。**

```sql
select kakera_private.issue_ingest_token('ログインに使うメールアドレス', 'sticky');
```

### B. ショートカットを作る（iPhone）

ショートカット App → ＋ → 名前「付箋」

1. **入力を要求**（テキスト。問い：付箋）… 声で入れたいときは、キーボードのマイクで話す
2. **URLの内容を取得**
   - URL：`config.js` の Project URL のうしろに `/rest/v1/rpc/add_sticky`
   - 方法：POST
   - ヘッダ：`apikey` に `config.js` と同じ Publishable key、`Content-Type` に `application/json`
   - 本文：JSON。`token`（テキスト）に A の鍵、`body`（テキスト）に 1 の「入力されたテキスト」
3. **辞書の値を取得**：キー `box`（2 の結果から）
4. **もし**「辞書の値」に値がある
   - **通知を表示**：「近い答え：（辞書の値）」… 押してすぐ開きたいときは、ここを **URLを開く** にする：
     公開URLのうしろに `#/n/`、続けて 2 の結果の `box_id`
5. **それ以外**：通知を表示「貼った」

背面タップで動かす：設定 → アクセシビリティ → タッチ → 背面タップ → ダブルタップ →「付箋」。
「Hey Siri、付箋」でも動く。

近い答えは、貼った瞬間は **言葉の重なり**（2文字ずつ）で探す。アプリで付箋を開くと、意味でも探して近い箱を出す。

## 9. 原文・私語訳・科目の行を入れる

APIは使わない。Claude Code が `content/` に取り込み用のファイル（`.json`）を書き出し、
アプリの下の「取り込む」でそのファイルを選んで「入れる」。SQL はいらない。
何度入れても同じ結果になり、納得・次に埋めたい・追記は消えない（形は `import.js` の先頭）。

- 監基報の原文PDFは `content/` に置く（`.gitignore` 済み。公開リポジトリには入れない）。
  Claude Code が段落に分け、節（地図のマス：構え／見つける／対応／締める）に振り分けてファイルにする。
- 私語訳と図は、節ごとに Claude と壁打ちして作る（一括では作らない）。箱の「私語訳の材料をコピー」で原文がまとまる。
  箱では原文の段落ごとに私語訳が対で並ぶ。段落の「＋ 私語訳」「直す」で、アプリから直接書ける。アプリで書いた・直した行は、あとでファイルを取り込んでも上書きされない。
- 原文は、なぞって選ぶと「マーカーを引く」が出る。引いたところを押すと消せる（箱ごとに `kv` の `marks:<箱>` に残る）。
- 勘定科目は、Notion の科目メモを貼れば、アサーション軸（実在性／網羅性／期間帰属／評価／表示＋統制）と
  ラベル（危ない／確かめる／範囲／現場）に振り分け直してファイルにする。
- 入れたものの「意味」は、アプリを開いたときに端末で計算する。

## 10. バックアップ（週に1回、Google ドライブへ）

`gas/backup.gs` を使う。自分としてログインして読むだけなので、見えるのは自分のものだけ。

1. script.google.com →「新しいプロジェクト」に `gas/backup.gs` の中身を貼る
2. 「プロジェクトの設定 → スクリプト プロパティ」に入れる（チャットには貼らない）
   - `SUPABASE_URL` と `SUPABASE_KEY`：config.js と同じもの
   - `YURI_EMAIL` と `YURI_PASSWORD`：유리に入るときのもの
3. `tryIt` を実行 → ドライブの「유리バックアップ」に `yuri-日付.json` ができる。ログに表ごとの件数
4. `setup` を実行 → 毎週日曜の朝4時ごろに自動で。古いものは12個を超えたらゴミ箱へ

## 11. 作り直し（第1弾）：基準を場面・疑問・地図から引く

画面は `index.html` + `yuri.js` / `data.js` / `api.js` / `yuri.css` だけ（起動を軽く）。前の棚・私語訳は `old.html`（「しまったもの」）にそのまま残る。

**最初に1回だけ（本人）**
1. Supabase の SQL Editor で `supabase/10_yuri.sql` を実行する。
2. `yuri-login.example` をコピーして `.yuri-login` を作り、自分のメールとパスワードを書く（チャットには貼らない。`.gitignore` 済み）。
3. GitHub のリポジトリ → Settings → Secrets and variables → Actions に `YURI_EMAIL` と `YURI_PASSWORD` を入れる（毎週の改正チェック用）。

**取り込み（Claude Code に頼む）**：「続きをやって」で `tools/ingest.py next` を順に進める。
- `python3 tools/ingest.py setup` … ルールブック・場面・骨組み
- `python3 tools/ingest.py next 3` … 流れの順（`tools/scenes.json` の order。240 は最後）
- `python3 tools/ingest.py status` … どこまで終わったか（`content/kanki/progress.json`）
- 場面の振り分けと1行の要約の下書きは `content/kanki/<番号>/draft.json`（Claude Code が書く）。確定・直した要約は上書きしない。
- 改正：アプリで「入れる」を押したあと「改正を入れて」と頼む → `python3 tools/ingest.py 315 --from 2027-04-01`。要約は同じ項番号へ引き継ぎ、本文が変わった確定の項は「注意」。適用日までは前の版が表。

**改正の検知**：`.github/workflows/detect.yml` が毎週月曜 6:00 に `tools/detect.py` を動かす（確定した改正だけ）。結果は `checks` に残り、10日以上成功がないとホームに「最近チェックできていません」。

**お試し**：`?demo`（`demo-yuri.json`。作り直しは `python3 tools/make_demo.py`）。

## 図の書き方

私語訳と一緒に、節ごとに1つ。形は5つ。色は意味で固定（含む＝緑 `in`、含まない＝橙 `out`、付箋＝黄 `note`）。書き方は `diagram.js` の先頭。

## 調整つまみ

`app.js` の先頭。multilingual-e5-small は、関係ない文どうしでも 0.80 前後になる。近い話は 0.83〜0.9。

| 名前 | 意味 | 初期値 |
|---|---|---|
| `SEARCH_MIN` | 探すときに出す近さ（キーワードが入っていれば常に出す） | 0.825 |
| `SEARCH_BAND` | いちばん近いものから、これ以上離れたものは出さない | 0.05 |
| `NEAR_BOX` | 箱どうしを点線でつなぐ近さ（近い3組の平均） | 0.91 |
| `STICKY_NEAR` | 付箋に近い箱を出す近さ | 0.84 |

付箋の受け口（`add_sticky`）で近い箱とみなす言葉の重なりは 0.45（`09_vitrine.sql`）。

## 中身

| ファイル | 役割 |
|---|---|
| `index.html` / `yuri.js` / `data.js` / `api.js` / `yuri.css` | 画面（作り直し後） |
| `old.html` / `app.js` / `style.css` | しまったもの（前の画面） |
| `app.js` | ダッシュボード・棚・箱・予習・探す・付箋・前の泉の納め直し |
| `library.js` | 書庫の並び（棚・階層・箱）、アサーション軸、ラベル、地図の4段 |
| `diagram.js` | 図を描く |
| `import.js` | 取り込む（Claude Code が書き出したファイルを箱に入れる） |
| `demo.js` | `?demo` の見本（本物の原文ではない） |
| `store.js` | Supabase とのやりとり（`?demo` のときはメモリ） |
| `embed-worker.js` | 端末内の埋め込みモデル |
| `supabase/09_vitrine.sql` | vitrine の表・検索・付箋の受け口 |
| `supabase/01〜08` | 前の泉の表（そのまま残す） |
| `photo.js` / `book.js` / `dict.js` | 写真の文字読み取り・本の検索・英和辞書（順番3の棚で使う） |
| `gas/gmail-watcher.gs` | Gmail の見張り番（順番2で英語の棚へつなぎ直す） |

### 開示（注記）
- `python3 tools/ingest.py kaiji`：財規・連結財規・会社計算規則を e-Gov 法令API（content/kaiji/*.json）から条ごとに取り込む
- `python3 tools/kaiji_topics.py`：論点ごとの条の対応と「省略できるとき」の文を data/kaiji.json に書き出す（アプリの「開示（注記）」が読む）
- 会社の形（上場・連結・会計監査人・公開会社）で、計算規則98条2項と財規127条・各条の省略規定から出し分ける

### 公開のしかた
`python3 tools/bump.py` を実行してから commit・push（部品に版の印をつけ、古い部品が混ざらないようにする）
