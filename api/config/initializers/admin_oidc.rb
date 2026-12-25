# frozen_string_literal: true

# 管理画面の共通認証（Keycloak）ログインの設定。詳しくは docs/admin_keycloak_login.md。
#
# ADMIN_OIDC_LOGIN_ENABLED が true のときだけ有効になる（フィーチャーフラグ）。
# 有効なのに設定が欠けていれば、ログインできないまま動き出さないよう起動時に失敗させる。
enabled = ENV['ADMIN_OIDC_LOGIN_ENABLED'] == 'true'
required = lambda do |name|
  ENV[name].presence || (enabled ? raise("ADMIN_OIDC_LOGIN_ENABLED=true には #{name} が必要です") : nil)
end
public_url = required.call('KC_PUBLIC_URL')

Rails.application.config.x.admin_oidc = {
  enabled: enabled,
  public_url: public_url,
  # APIからKeycloakを呼ぶURL。Dockerなどでブラウザと届き方が違うときだけ指定する
  internal_url: ENV['KC_INTERNAL_URL'].presence || public_url,
  realm: ENV['KC_REALM'].presence || 'nutfes',
  # 管理画面のURL（APIのURLではない）。ログイン後の戻り先とCSRF対策の照合に使う
  app_url: required.call('APP_URL'),
  screens: {
    'admin' => {
      client_id: ENV['GM2_ADMIN_CLIENT_ID'].presence || 'gm2-admin',
      client_secret: required.call('GM2_ADMIN_CLIENT_SECRET'),
      home: '/dashboard'
    }
  }
}

# app_sessions のトークンはDBでもログでも平文で残さない（AppSession の encrypts）。
# 鍵は SECRET_KEY_BASE から作る。変えると読めなくなるが、セッションIDのCookieも同時に
# 無効になるため、ログインし直しになるだけで済む。
key_generator = Rails.application.key_generator
# config.active_record.encryption は、ここより前にActive Recordが読み込まれると反映されない
ActiveRecord::Encryption.configure(
  primary_key: key_generator.generate_key('app_sessions/primary_key', 32).unpack1('H*'),
  deterministic_key: nil,
  key_derivation_salt: key_generator.generate_key('app_sessions/salt', 32).unpack1('H*')
)

# Keycloakが止まっているときに待ち続けず、503を返せるようにする
OpenIDConnect.http_config do |faraday|
  faraday.options.open_timeout = 3
  faraday.options.timeout = 5
end
