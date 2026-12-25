# frozen_string_literal: true

# テスト用の鍵で「Keycloakが発行した」トークンを作る。discoveryと鍵を差し込むため、Keycloakは不要
module FakeKeycloak
  KEY = OpenSSL::PKey::RSA.new(2048)
  KID = 'test-key'
  APP_URL = 'https://admin.example.test'

  def self.included(base)
    base.setup do
      enable_admin_oidc!
      create_roles
    end
    base.teardown { restore_admin_oidc! }
  end

  def enable_admin_oidc!
    @original_admin_oidc = Rails.configuration.x.admin_oidc
    Rails.configuration.x.admin_oidc = {
      enabled: true, public_url: 'https://kc.example.test', internal_url: 'https://kc.example.test',
      realm: 'nutfes', app_url: APP_URL,
      screens: { 'admin' => { client_id: 'gm2-admin', client_secret: 'secret', home: '/dashboard' } }
    }
    OidcClient.instance_variable_set(:@clients, nil)
    @client = OidcClient.for('admin')
    base = "#{@client.issuer}/protocol/openid-connect"
    @client.instance_variable_set(:@discovery, {
                                    'issuer' => @client.issuer, 'authorization_endpoint' => "#{base}/auth",
                                    'token_endpoint' => "#{base}/token", 'end_session_endpoint' => "#{base}/logout",
                                    'jwks_uri' => "#{base}/certs"
                                  })
    @client.instance_variable_set(:@jwks, JSON::JWK::Set.new(JSON::JWK.new(KEY.public_key, kid: KID, alg: 'RS256', use: 'sig')))
    @client.instance_variable_set(:@jwks_fetched_at, Time.current)
  end

  def restore_admin_oidc!
    Rails.configuration.x.admin_oidc = @original_admin_oidc
    OidcClient.instance_variable_set(:@clients, nil)
  end

  def sign_token(claims, key: KEY, alg: :RS256)
    jwt = JSON::JWT.new(claims)
    jwt.kid = KID
    jwt.sign(key, alg).to_s
  end

  def id_claims(**over)
    { iss: @client.issuer, aud: @client.client_id, sub: 'kc-1', sid: 'sid-1', nonce: 'n1',
      email: '22.taro.nutfes@gmail.com', email_verified: true, name: '技大太朗',
      iat: Time.current.to_i, exp: 5.minutes.from_now.to_i }.merge(over)
  end

  def create_user(email: '22.taro.nutfes@gmail.com', role_id: 1, **attrs)
    User.create!(name: 'GMの名前', email: email, password: 'password', role_id: role_id, **attrs)
  end

  def create_roles
    { 1 => 'manager', 2 => 'staff', 3 => 'user' }.each { |id, name| Role.find_or_create_by!(id: id) { |r| r.name = name } }
  end

  def create_app_session(user, **over)
    AppSession.create!({ user: user, screen: 'admin', keycloak_sid: 'sid-1', id_token: 'i', access_token: 'a',
                         refresh_token: 'r', access_token_expires_at: 5.minutes.from_now }.merge(over))
  end

  # ログイン開始からコールバックまでを通す。Keycloakのトークンエンドポイントだけ差し替える
  def log_in!(return_to: nil, **claims)
    get '/auth/admin/login', params: { return_to: return_to }.compact
    query = Rack::Utils.parse_query(URI(response.location).query)
    finish_login!(query, **claims)
  end

  def finish_login!(query, **claims)
    tokens = { 'access_token' => 'a', 'refresh_token' => 'r', 'expires_in' => 300,
               'id_token' => sign_token(id_claims(nonce: query['nonce'], **claims)) }
    stub_method(@client, :exchange_code, ->(**) { tokens }) do
      get '/auth/admin/callback', params: { state: query['state'], code: 'c' }
    end
  end

  def stub_method(obj, name, impl)
    original = obj.method(name)
    obj.define_singleton_method(name, &impl)
    yield
  ensure
    obj.singleton_class.send(:remove_method, name)
    obj.define_singleton_method(name, original) if original.owner == obj.singleton_class
  end
end
