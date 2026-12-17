# Fetcher移行の回帰テスト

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
docker compose exec -T -e PLAYWRIGHT_API_BASE_URL=http://api:3000 user pnpm exec playwright test --workers=1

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
