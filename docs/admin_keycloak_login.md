# 管理画面の共通認証（Keycloak）ログイン

管理画面（`admin_view`）に、NUTMEG 共通認証（Keycloak、realm `nutfes`）でログインするための仕組みと設定。
ユーザー画面（`user`）は参加団体が使うため対象外で、`devise_token_auth` のログインのまま。

## 設定（api の環境変数）

| 名前 | 値 |
|---|---|
| `ADMIN_OIDC_LOGIN_ENABLED` | `true` のときだけ有効。それ以外では `/auth/admin/*` は 404 になり、今のログインだけが動く |
| `KC_PUBLIC_URL` | ブラウザから見た Keycloak の URL |
| `KC_INTERNAL_URL` | API から見た Keycloak の URL。`KC_PUBLIC_URL` と同じなら不要 |
| `KC_REALM` | 既定は `nutfes` |
| `APP_URL` | **管理画面**の URL（API の URL ではない） |
| `GM2_ADMIN_CLIENT_SECRET` | client `gm2-admin` のシークレット。リポジトリには書かない |

## 設定（admin_view の環境変数）

| 名前 | 値 |
|---|---|
| `ADMIN_OIDC_LOGIN_ENABLED` | `true` のときだけ共通認証のログイン画面になる |
| `APP_URL` | 管理画面の URL。api と同じ値にする |
| `VUE_APP_API_URL` | Nuxt のサーバーから見た API の URL。中継先になる |

どちらも、有効なのに必要な値がないと起動に失敗する。

## 切り替え

フラグは api と admin_view の**両方**にあり、必ず揃える。起動時に読むので、環境変数を変えて再起動すれば切り替わる
（再ビルドは不要）。戻すときも同じ。

有効にすると、管理画面はパスワードでは入れない。API も、パスワードログインのトークンには管理者向けの権限を認めない
（manager・staff でも一般ユーザーと同じ扱い）。

## Keycloak 側の設定

Keycloak 側の client `gm2-admin`（confidential）には次を登録する。`APP_URL` へのアクセスは管理画面が API へ中継する。

- redirect URI: `APP_URL/auth/admin/callback`
- post logout redirect URI: `APP_URL/auth/admin/logged_out`
- Back-Channel Logout URL: `APP_URL/auth/admin/backchannel_logout`（Keycloak のサーバーから届く URL にする）

API は `config.hosts` にない Host のリクエストを 403 で拒否する。中継するときは、許可済みの Host（本番は
`group-manager-api.nutfes.net`、ローカルは `api` など）で API に届くようにする。

## 仕組み

- ブラウザが持つのは、暗号化した HttpOnly Cookie のセッション ID だけ。トークンは `app_sessions` に暗号化して置く
- `authenticate_api_user!` と `current_api_user` は、この Cookie があれば共通認証のセッションで、なければ `devise_token_auth` で判断する
- アクセストークンの期限（5 分）が近いリクエストで更新する
- 管理画面のブラウザは API を直接呼ばない。Nuxt が `/gm-api/*`（接頭辞を外す）と `/auth/admin/*` を API へ中継し、
  Cookie を管理画面のオリジンだけで扱う。SSR は `VUE_APP_API_URL` を直接呼び、届いた Cookie を引き継ぐ
- 管理画面を使えるのは manager（role_id 1）と staff（role_id 2）だけ。それ以外の人には権限がない案内を出す

| 状況 | API の応答 |
|---|---|
| Keycloak が更新を拒否（無効化・ログアウト・期限切れ） | 401。セッションを終える |
| Keycloak に届かない | 503。セッションは残す |
| 管理画面以外の Origin からの書き込み | 403（CSRF 対策） |

ログインに失敗すると、管理画面へ `?auth_error=` を付けて戻す: `refused`（拒否された）、`expired`（時間切れ）、
`account_conflict`（紐付けできない）、`unavailable`（Keycloak に届かない）。

ログアウトは、先に Keycloak へ届くか確かめる。届かなければセッションを残し、`/dashboard?auth_error=unavailable` に
戻してログアウトできなかったことを表示する。

## ユーザーとの紐付け

1. `(iss, sub)` が一致する行があれば、その行を使う
2. なければ確認済みのメールアドレスで照合し、一致した行に `iss`・`sub` を書き込む。`role_id` はそのまま引き継ぐ
3. どちらもなければ user（role_id 3）で作る。管理者向けの権限は manager が付ける

メールアドレスが一致しても、別の Keycloak アカウントに紐付いている行には紐付けない（`account_conflict`）。
Keycloak のアカウントを作り直した人は、`users` の `oidc_issuer`・`oidc_subject` を NULL に戻すとログインし直せる。
