# Fetcher移行の回帰テスト

## 追補：実ブラウザ → ローカルRails → DB の検証

当初追加したフック・モックHTTPの試験だけでは、全変更経路を実画面から確認したことにならなかったため、`e2e/fetcher-real-paths.spec.ts` を追加した。以下は実際にログイン・入力・クリックし、Railsへの実リクエスト、実APIで読み直した保存値、再読込後の表示を確認する試験。フックを直接呼び出したり、Rails応答をモックしたりしない。

| 経路 | ブラウザで行う操作・保存内容 |
| --- | --- |
| 団体 | 団体名・企画名・企画内容を新規POST、団体名をPATCH。日本語・`& + ? =`とfalseを含めDBで照合。再読込後の表示は後述の既存不具合を再現 |
| 会場 | 重複しない希望3件と備考をPOST、備考をPATCHし、再読込した画面にも反映 |
| 物品 | 物品と個数をPOST、個数をPATCH、申請しないに切替えて既存行をDELETE、再申請時に未登録行を解除 |
| 従業員 | はいで従業員をPOST、氏名を編集・保存、再読込後の表示を照合。いいえへ切替え、従業員行の削除と未登録行の作成を照合 |
| 副代表 | 新規POST、氏名をPATCH、再読込後の表示、一人参加への切替で未登録POSTと副代表DELETE |
| 副代表の申請再開 | 一人参加として準備した専用団体でグループ参加へ変更。未登録DELETEが実際に204を返し、新規副代表のPOST・DB保存まで進む |
| ステージ | 開催日・晴雨の希望・準備/本番/片付け時間を入力しPOST×2。再読込後に本番時間を変更しPUT×2、DBで晴雨と分単位を照合 |
| ステージオプション | 4つのbooleanを選んでPOSTし、実DBでtrue/falseを照合。既存データをGETする問題により、更新画面では保存済み値が取得できないことを別に再現 |
| 販売品 | 実フォームで3行作成、再読込後に編集で2行を外して保存。外した行だけDELETEされ、残行だけupsertされる。最後に一覧から残行も削除 |
| 購入品 | 販売品・食材・購入場所・購入日を入力して単件POST、食材を単件PATCH、行追加して一括upsert。再読込後の表示も照合 |
| 広報 | 新規の画像をブラウザで選びPOST、画像差替えPATCH。別試験で既存画像を保持した文章・announceのPATCH、DBと再読込後の表示を照合 |
| 電力 | 新規PUT、使用しないへのPUT、未登録行と申請行の状態を照合し、再読込後にはいへ戻して再申請 |
| 火気 | 新規PUT、再読込後のカード表示、一覧からの削除PUT、使用しないへの切替による未登録行の作成 |

広報では外部Imgurと画像表示の取得だけを代替する。ファイル選択、ブラウザでの画像読取・正方形判定、その結果のURL・ファイル名をRailsに保存するところは実行する。実Imgurへのアップロードを保証する試験ではない。`NEXT_PUBLIC_IMGUR_CLIENT_ID=fetcher-e2e-mock-client` はこの代替サービス用の明示的な試験値であり、実サービスの認証情報ではない。

各試験は専用の `fetcher-browser-...@example.test` ユーザーと所有団体を作る。ローカルの受付設定を一時的に有効にし、終了時に戻す。既存seedユーザーの団体は操作しない。終了時にはブラウザを閉じ、専用団体の未登録行、団体と関連行、専用ユーザーを削除する。共有の受付設定を変更するので、同じDBで別の試験や手動操作を同時実行しない。

```sh
# リポジトリルート。既存Composeを使い、本番・stageには接続しない。
docker compose exec -T \
  -e PLAYWRIGHT_API_BASE_URL=http://api:3000 \
  -e NEXT_PUBLIC_IMGUR_CLIENT_ID=fetcher-e2e-mock-client \
  user pnpm exec playwright test e2e/fetcher-real-paths.spec.ts --workers=1

# 既存E2Eも含めた全件
docker compose exec -T \
  -e PLAYWRIGHT_API_BASE_URL=http://api:3000 \
  -e NEXT_PUBLIC_IMGUR_CLIENT_ID=fetcher-e2e-mock-client \
  user pnpm exec playwright test --workers=1

# 同じブラウザ試験を固定baseの旧実装でも実行する
python3 user/tests/fetcher/compare-base.py --real-paths
```

`compare-base.py --real-paths` は既存の選択Vitestに加え、この実ブラウザ試験を実行する。通常終了・例外時に現在の `user/src` を復元する。同時に型チェックや別の試験を実行しないこと。旧実装でも正常フロー13件が通り、団体の再読込表示とオプション取得の2件が同じ expected failure になることを確認した。

追補の実E2Eは新旧とも正常フロー13件が成功し、既存不具合2件は expected failure として再現した。最終の全件実行（上記コマンド）は32件完了、内訳は通常成功30件と既存不具合のexpected failure 2件。Vitestは通常成功116件とexpected failure 3件、lint・型チェックも成功。expected failureは互換・正常動作が成功した件数に含めない。

既存の `resubmission-real-flow.spec.ts` も既定では専用ユーザーを作成・削除するように変更した。共有seedユーザーで全体試験中に認証とcleanupが401になったため、共有アカウントの端末・セッション状態に依存する準備を除いた。`PLAYWRIGHT_E2E_EMAIL` を明示した場合のみ、そのローカル試験アカウントを使って従来の復元処理を行う。認証401の内部原因までは断定していない。

初期試行で残った専用ユーザー143・団体35は未登録行を含め削除済み。共有seedで失敗した試行の団体1は、08:15の成功した復元リクエストの記録を根拠に、電力1を `nutfes-sample / 0W / nutfes / nutfes / https://nutfes.net` へ戻し、その試行で作った火気18を削除、電力・火気のstatusを元のunapprovedへ戻した。既存DB全体を初期化していない。最終実行後、今回の専用ユーザー・所有団体の残数が0であること、seed電力・火気・statusと受付設定が元に戻っていることもDBで確認した。

Playwrightレポートにはブラウザから送った実API mutationのメソッド・パス・HTTPステータスを `real-api-writes` として添付する。終了直前のHTMLと、失敗時の画面も添付する。認証トークンやパスワードはこの通信記録に含めない。

### 到達できない経路と残る問題

- 団体のPOST/PATCHとDB保存は成功する一方、再読込後に保存済みの団体名が表示されず、空の編集フォームになる。望ましい表示のassertionを expected failure として残す。
- ステージオプションはDBの個別GETには保存値があるが、group指定GETがnilを返す。画面上で編集を開いても既存値がなく、正しいPATCH経路に到達できない。これも望ましい取得結果のassertionを expected failure として残し、更新経路を実E2Eで成功したとは扱わない。
- 販売品の「作成直後に同じ画面で編集」は入力行が空になる現象を観測した。保存済みの行を再読込してから行を外す試験とは分ける。この即時編集の現象の分類・修正は未完了。
- 物品の登録後は申請行の保存に続いて申請ステータスの更新がある。実E2Eではその再取得応答を待ってから次の編集を始める。「保存HTTPが返った直後に次を押せる」ことまでは保証しない。
- 副代表の既存データを削除後、同一画面で再登録すると古いIDへPATCHする既存問題は残る。新しい申請再開試験は副代表が存在しない一人参加状態からの経路であり、その既存問題を修正・解消した証拠ではない。
- すべての入力、権限、失敗順序、連打の組合せを実Rails付きブラウザで総当たりしたものではない。HTTP異常・通信異常・並列応答・ガードの詳しい試験は従来のVitestとモックブラウザ試験を併用する。

以下は最初の引継ぎ時点の記録であり、実DB E2Eを既存4件に限っていた時点の結果。

## 2026-12-18 の引継ぎ結果

PR #2268 の `5247278e538ed2d1acf0ed91cb6b1d486084ce98` に、最新の `gm3/develop` (`b5a31ef26c03d5bc47aff10632e4ceac0d8628f8`) を取り込んで確認した。
PRの元の差分46ファイルを、変更されたAPI、呼出元フォーム、表示コンポーネント、共通hook、テスト設定まで見直した。今回の追加ではアプリ本体 (`user/src`) を変更していない。

**完全な挙動互換は未達。販売品削除の不正JSON時のエラー文言に回帰が1件ある。** 通常のVitest成功件数には、回帰1件と既存不具合2件の expected failure を含む。これを互換性の成功として数えない。

| 実行対象 | 結果 |
| --- | --- |
| Vitest全件 | 119件：通常成功116件、expected failure 3件（元の61件から58件追加） |
| モックAPIのPlaywright | 13/13成功 |
| 実Rails・MySQLの既存E2E | 4/4成功 |
| lint / type-check | 成功 |
| 旧実装を使う比較用Vitest | 選択16件：通常成功14件、既存不具合のexpected failure 2件（37件は対象外） |
| 旧実装を使う実Rails・MySQL E2E | 同じ4件すべて成功 |
| 新実装のstrict互換確認 | 意図どおり1件失敗：旧エラー文言との差を検出 |

CIを今回の変更に対して実行した結果ではなく、以下のローカルコマンドの結果。引継ぎ時点のGitHub Actions成功とは分けて扱う。

## 再実行

WSLのリポジトリルート `/home/hnhk/orca/workspaces/group-manager-2/gm3-develop` から実行する。`AGENTS.md` と `.agents/skills/gm3-write-tests/SKILL.md` のDocker方針に従う。
既存の `api/.env` とローカルseedデータが必要。不足する認証情報を推測して作らない。

```sh
docker compose ps
docker compose up -d db api user
docker compose exec -T user pnpm install --frozen-lockfile
# Chromiumがコンテナ内に未導入の場合だけ実行する
docker compose exec -T user pnpm exec playwright install chromium

docker compose exec -T user pnpm test:unit
docker compose exec -T user pnpm run type-check
docker compose exec -T user pnpm run lint

# 実API 4件とモックAPI 13件を一緒に実行する
docker compose exec -T -e PLAYWRIGHT_API_BASE_URL=http://api:3000 -e NEXT_PUBLIC_IMGUR_CLIENT_ID=fetcher-e2e-mock-client user pnpm exec playwright test --workers=1

# 実API 4件だけを再実行する
docker compose exec -T -e PLAYWRIGHT_API_BASE_URL=http://api:3000 user pnpm exec playwright test e2e/cooking-process-order.spec.ts e2e/resubmission-status.spec.ts e2e/resubmission-real-flow.spec.ts --workers=1
```

コンテナ内の `localhost:3000` はuser自身のNext.jsを指すため、**実API実行では `PLAYWRIGHT_API_BASE_URL=http://api:3000` が必須**。Playwrightが起動するNext.jsは同じuserコンテナ内の `127.0.0.1:3100`。ホストからの通常の入口はAPI `localhost:3000`、user `localhost:8003`。

今回使ったのはルート `compose.yml` の既存 `DB` / `API` / `GM3-USER` と既存volume。Rails 7.2.3.2 / Ruby 3.3.12 / MySQL 8.0.31、Rails環境は `development`、DBは `myapp_development`。独立した `RAILS_ENV=test` のDBではなく、ローカル開発DBを試験対象にした。DB初期化・seed再投入・migration・volume削除はしていない。本番・stageには接続していない。

### 旧実装との照合

期待値は上記固定baseのフォームの `onSubmit`、`legacyPostFetcher` / `legacyPatchFetcher` / `legacyDeleteFetcher`、`sendRequest` / `parseResponseData`、既存のRailsコントローラと既存E2Eに基づく。新しいFetcherの返却値から期待値を作っていない。

```sh
# Python標準ライブラリと既存Composeのみを使う
python3 user/tests/fetcher/compare-base.py --real-e2e
```

`compare-base.py` はテストコードを維持したまま、PRで変更した既存の `user/src` 33ファイルを固定baseへ一時的に戻し、上記の選択テストと実API E2Eを実行する。通常終了・例外時は `finally` で元の内容へ戻す。`user/src` に未コミットの変更がある場合は拒否する。同じcheckoutで別の作業やテストを同時に実行しない。強制終了後には `git diff -- user/src` を確認する。baseに存在しない `useSubmitGuard` はテストimport用に残るが、baseのアプリコードは参照しない。全119件を旧実装へ適用する試験ではない。

回帰を expected failure として扱わず、旧仕様の通常assertionとして実行するには：

```sh
docker compose exec -T -e FETCHER_STRICT_COMPAT=1 user pnpm test:unit tests/fetcher/food-product.test.tsx -t 既知の回帰
```

旧実装では成功、新実装では失敗することを確認済み。通常実行では `test.fails` として残すため、将来直ったときは「Expect test to fail」で検知される。修正時には通常の `test` に戻す。

## 差分とテストの対応

| 変更経路・ファイル群 | 再実行できる観測内容 | 主なテスト |
| --- | --- | --- |
| `api/api.ts`, `hooks/useApi.ts` | 認証、HTTPメソッド、queryとbody、snake/camel変換、422、通信失敗、空204、不正JSON | `api-contract`, `application-api`, `food-product` |
| `api/groupApi.ts` → 団体フォーム | 作成/更新の全項目、日本語・`& + ? =`のqueryエンコード、false/0保持、成功通知と再取得callback、失敗時に後続処理しない | `api-contract`, `form-consumers` |
| `api/publicRelationsApi.ts` → 広報フォーム | 作成/更新、既存画像保持、画像アップロード後のURL・ファイル名・announce、アップロード失敗時にRailsへ送らない、API失敗通知 | `api-contract`, `form-consumers` |
| `api/stageOptionApi.ts` → オプションフォーム | 作成/更新、4つのboolean（false含む）、通知、失敗処理 | `api-contract`, `form-consumers` |
| `api/viceRepresentativesApi.ts` → 副代表フォーム/hook | 新規/更新/削除、一人参加のPOST→DELETE、未登録DELETE 204→副代表POST、全入力queryとcallback、連打・失敗後再送、実ボタンdisabled | `api-contract`, `submission-guards`, `form-consumers`, `form-controls` |
| `api/powerApi.ts` → Power、本体・FormView・NegativeView・types・usePowerApplication | 使用あり/なしPUT、新規/再提出/締切、入力値表示、DB保存、連打・失敗後再送、実ボタンdisabledと解除 | `application-api`, `submission-guards`, `form-controls`, Playwright |
| `api/fireEquipmentApi.ts` → FireEquipment/hook | 新規/既存行/空配列PUT、並列操作片側失敗、不使用登録、再提出/締切、DB保存、実ボタンdisabled | `application-api`, `submission-guards`, `form-controls`, Playwright |
| `api/rentItemsApi.ts` → RentItemsForm/useRentItemsFormHooks | POST/PATCH、行減少DELETE、複数DELETE、失敗と残リクエスト待機、申請なし/戻し、実ボタンdisabled、失敗後の同一内容再送 | `application-api`, `submission-guards`, `form-controls` |
| `api/unRegisteredGroupApi.ts` | 種別1～4のPOSTと先頭1件DELETE、対象なし。物品側は別経路として全件DELETEと404を確認 | `application-api` |
| `api/stageApi.ts` → StageForm/useStageFormHooks | 晴雨POST×2 / PUT×2、分単位整形、晴れ失敗/雨待機・雨失敗/晴れ待機、エラー表示、連打、実ボタンdisabled | `application-api`, `submission-guards`, `form-controls` |
| `api/foodProductApi.ts` → FoodProduct/hook | 複数削除、先行失敗・後続成功、編集保存の複数DELETE→残行upsert、HTTP/通信エラー通知、不正JSONの回帰 | `api-contract`, `food-product` |
| Employees本体/hook | はい/いいえ、連打、正常申請のHTTP失敗後再送、実ボタンdisabled。未登録POST失敗の既存不具合を分離 | `submission-guards`, `form-controls` |
| PurchaseLists本体・Form・hook | 単件作成/更新/一括、連打、HTTP失敗後再送、期限前と再提出の実ボタンdisabled | `submission-guards`, `form-controls` |
| VenueApplicationForm本体/hook | 新規/更新、連打、失敗後再送、実ボタンdisabledと解除 | `submission-guards`, `form-controls` |
| `hooks/useSubmitGuard.ts` | 再描画前の連打抑止、応答中のbusy、失敗後の解除と再送 | `submission-guards` |
| workflow・package.json・lockfile・vitest設定・setup・fixture・既存テスト追加 | frozen-lockfile install、全Vitest、lint、type-checkの実行。CI workflowの実行結果は今回未確認 | 上記コマンド |

`form-controls` は実フォームと実Buttonを描画し、hookから渡すbusy・有効入力状態を制御する表示層の接続試験。APIやvalidationの試験とは分ける。`submission-guards` は実フォームhookからHTTPまでを通すが、ブラウザレイアウトやDB保存までは保証しない。

## 見つかった問題の分類

### 今回の回帰（未修正）

- 販売品DELETEにHTTP 200 + `{broken` が返ると、旧 `parseResponseData` は「レスポンスのJSONパースに失敗しました」を画面へ渡す。新 `request` の `SyntaxError` は `toDeleteErrorMessage` で通信失敗として扱われ、「ネットワークリクエストに失敗しました: Expected property name ...」になる。strictテストがこの文言差を検出する。互換という期待値は維持し、アプリ本体は今回変更していない。

### 旧実装でも再現した不具合（未修正）

- 従業員の「申請しない」と副代表の「一人参加」は、未登録POSTが422でも、返った `{success:false}` を呼出元が確認せず成功通知へ進む。両方とも旧source比較で再現。`submission-guards` の `既存不具合` 2件で、成功通知しないという望ましいassertionを expected failure として残した。不具合を正しい仕様として固定しない。
- PR本文にある副代表の再登録、ステージオプション既存データ取得、ステージ申請直後の再編集は別の既存不具合。今回はコード上の継続確認のみで、実DBで改めて再現していない。consumer試験で既存データを渡して成功しても、この取得・再取得の不具合が直ったという証拠にはならない。

### PR本文に明記された意図的変更

送信中の二度押し抑止、空204の成功扱い、ステージ/物品等で旧実装が失敗を成功と見せていた箇所のエラー化は、PR本文の受け入れ条件として試験する。これらは旧挙動との完全一致ではない。guardや並列失敗の試験を旧source比較の成功条件には含めない。

### 既存E2Eの準備・判定の修正

- 実APIへの接続自体は成功したが、団体作成/参照や調理工程等の準備リクエストに認証がなく401だった。認証済みのAPIRequestContextを作って準備・cleanupにも使うようにした。旧Railsにも認証があることを確認済み。
- 実画面フローの火気取得helperは、既存Railsが返す配列を「未登録」と扱っていた。空配列と先頭レコードを区別し、UI保存後の実データを正しく判定するようにした。アプリAPI仕様は変更していない。
- 再提出statusのspecが作ったユーザーは、団体cleanup後に認証APIで削除するようにした。

## ローカルデータと未検証範囲

- statusの2件は専用ユーザー・団体・申請・statusを作り、終了時に削除する。調理工程の1件は既定group 1へ試験行を追加し、終了時に追加行を削除する。
- 実画面フローは既存ローカルseedユーザー `nutfes-taro@email.com`（既定パスワード `gidaifes`）の団体を一時的に再提出状態へ変え、入力内容・状態を終了時に復元する。`PLAYWRIGHT_E2E_EMAIL` / `PLAYWRIGHT_E2E_PASSWORD` / 調理工程の `PLAYWRIGHT_E2E_GROUP_ID` を必要に応じて**ローカル試験用**の値で指定する。
- 準備処理が失敗した初期実行で残った今回作成のユーザーID 121～128は、作成時刻・試験email接頭辞・団体なしを確認し、ローカルDBから削除済み。既存データやDB全体は削除していない。
- mutationには `X-Skip-Slack-Notification: true` を使う。起動した3サービスはそのまま稼働中。元から起動していた別プロジェクトのコンテナには触れていない。
- Imgurは画像読取から保存queryまでモックで試験し、外部サービスへ実アップロードしていない。画像の実デコード・正方形判定をブラウザで試す範囲は未検証。
- 実DB E2Eが保証するのは既存4件。今回変更された全フォームについてブラウザ→実Rails→DBを通したE2Eがあるわけではない。上表のフック/API/表示試験と混同しない。
- 様々なローカル既存データ・多数行・別ユーザーロールでの実DB試験、production build、Storybook、変更後のGitHub Actionsは未実行。全ての任意入力/HTTP応答の組合せに対する完全互換までは証明していない。
