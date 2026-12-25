# frozen_string_literal: true

# 共通認証（Keycloak）に対する、画面ごとのOIDCクライアント。認可URL・PKCE付きのコード交換・
# 更新・IDトークンの検証は openid_connect gem が行い、ここではgemにない処理
# （ログアウトURL、Back-Channel Logoutの検証、エラーの分類）を持つ。
#
# ブラウザは KC_PUBLIC_URL（トークンの iss もこれ）、APIは KC_INTERNAL_URL でKeycloakに届く。
# インスタンスは画面ごとに1つをPumaの全スレッドで共有し、状態（discoveryと鍵）はmutexで守る。
#
# 元の実装: hikahana/auth-poc-test の keycloak/examples/gm2-mock
class OidcClient
  # Keycloakが拒否した。ログインは終わっているので、セッションを終える
  class Refused < StandardError; end
  # Keycloakに届かない、または想定外の応答。セッションは残す
  class Unavailable < StandardError; end
  # 検証に通らないトークン
  class InvalidToken < StandardError; end

  BACKCHANNEL_LOGOUT_EVENT = 'http://schemas.openid.net/event/backchannel-logout'
  JWKS_REFETCH_INTERVAL = 60.seconds
  # RS256以外（none、HS256など）は受け付けない
  ALGORITHMS = [:RS256].freeze
  # ログアウト通知を受け付ける、発行からの時間。同じ jti は1回だけ受け付ける
  LOGOUT_TOKEN_MAX_AGE = 2.minutes
  CLOCK_SKEW = 30.seconds

  NETWORK_ERRORS = [Faraday::Error, SystemCallError, SocketError, Timeout::Error, IOError,
                    OpenSSL::SSL::SSLError].freeze

  CLIENTS_LOCK = Mutex.new

  def self.for(key)
    CLIENTS_LOCK.synchronize do
      @clients ||= {}
      @clients[key] ||= new(key)
    end
  end

  attr_reader :key, :client_id, :issuer, :home

  def initialize(key)
    cfg = Rails.configuration.x.admin_oidc
    screen = cfg[:screens].fetch(key)
    @key = key
    @client_id = screen[:client_id]
    @client_secret = screen[:client_secret]
    @home = screen[:home]
    @public_base = cfg[:public_url].chomp('/')
    @internal_base = cfg[:internal_url].chomp('/')
    @app_url = cfg[:app_url].chomp('/')
    @issuer = "#{@public_base}/realms/#{cfg[:realm]}"
    @lock = Mutex.new # jwks
    @discovery_lock = Mutex.new
  end

  def redirect_uri
    "#{@app_url}/auth/#{key}/callback"
  end

  def post_logout_redirect_uri
    "#{@app_url}/auth/#{key}/logged_out"
  end

  def authorization_url(state:, nonce:, code_challenge:)
    library_client.authorization_uri(scope: [:openid], state: state, nonce: nonce,
                                     code_challenge: code_challenge, code_challenge_method: 'S256')
  end

  # Keycloakのログアウト画面のURL（RP-Initiated Logout 1.0）。届かないときに気づけるよう、
  # 覚えているdiscoveryは使わずに毎回問い合わせ、届かなければ Unavailable にする
  def end_session_url(id_token_hint:)
    query = { id_token_hint: id_token_hint, post_logout_redirect_uri: post_logout_redirect_uri, client_id: client_id }
    "#{fetch_discovery.fetch('end_session_endpoint')}?#{query.to_query}"
  end

  def exchange_code(code:, code_verifier:)
    request_tokens do |c|
      c.authorization_code = code
      c.access_token!(code_verifier: code_verifier)
    end
  end

  def refresh(refresh_token)
    request_tokens do |c|
      c.refresh_token = refresh_token
      c.access_token!
    end
  end

  # 署名・iss・aud・exp と、このログインの nonce を確かめる
  def verify_id_token(token, nonce:)
    raise InvalidToken, 'no ID token in the token response' if token.blank?

    claims = decode(token)
    OpenIDConnect::ResponseObject::IdToken.new(claims.symbolize_keys)
                                          .verify!(issuer: issuer, client_id: client_id, nonce: nonce)
    claims
  rescue OpenIDConnect::ResponseObject::IdToken::InvalidToken, OpenIDConnect::ValidationFailed,
         AttrRequired::AttrMissing => e
    raise InvalidToken, e.message
  end

  # Back-Channel Logout 1.0 §2.6 の検証。使い回し（同じ jti）は LogoutToken.use! が拒否する
  def verify_logout_token(token)
    claims = decode(token)
    raise InvalidToken, 'issuer does not match' unless claims['iss'] == issuer
    raise InvalidToken, 'audience does not match' unless Array(claims['aud']).include?(client_id)
    raise InvalidToken, 'not a logout token' unless claims['events'].is_a?(Hash) && claims['events'].key?(BACKCHANNEL_LOGOUT_EVENT)
    raise InvalidToken, 'logout token must not have a nonce' if claims.key?('nonce')
    raise InvalidToken, 'logout token names neither sid nor sub' if claims['sid'].blank? && claims['sub'].blank?
    raise InvalidToken, 'logout token has no jti' if claims['jti'].blank?

    iat = Time.zone.at(claims['iat'].to_i)
    raise InvalidToken, 'logout token has no iat' if claims['iat'].blank?
    raise InvalidToken, 'logout token is too old' if iat < (LOGOUT_TOKEN_MAX_AGE + CLOCK_SKEW).ago
    raise InvalidToken, 'logout token is from the future' if iat > CLOCK_SKEW.from_now
    raise InvalidToken, 'logout token has expired' if claims['exp'].present? && Time.zone.at(claims['exp'].to_i) < CLOCK_SKEW.ago

    claims
  end

  # 使用済みの jti を覚えておく期限。これを過ぎた通知は、古すぎるとして拒否される
  def logout_token_remember_until(claims)
    Time.zone.at(claims['iat'].to_i) + LOGOUT_TOKEN_MAX_AGE + (CLOCK_SKEW * 2)
  end

  private

  # gemのクライアントはコードやrefresh tokenを状態として持つため、リクエストごとに作る
  def library_client
    d = discovery
    OpenIDConnect::Client.new(
      identifier: client_id, secret: @client_secret, redirect_uri: redirect_uri,
      authorization_endpoint: d.fetch('authorization_endpoint'),
      token_endpoint: internal(d.fetch('token_endpoint'))
    )
  end

  def request_tokens
    token = yield library_client
    { 'access_token' => token.access_token, 'refresh_token' => token.refresh_token,
      'id_token' => token.id_token, 'expires_in' => token.expires_in }
  rescue Rack::OAuth2::Client::Error => e
    # invalid_grant: 無効化・ログアウト・期限切れなどで、コードやrefresh tokenが使えなくなった
    raise Refused, e.message if e.status == 400 && e.response.is_a?(Hash) && e.response[:error].to_s == 'invalid_grant'

    raise Unavailable, "token endpoint answered #{e.status} #{e.message}"
  rescue *NETWORK_ERRORS => e
    raise Unavailable, e.message
  end

  # 知らない鍵IDなら、鍵が入れ替わったとみて取り直す（1分に1回まで）
  def decode(token)
    JSON::JWT.decode(token, jwks, ALGORITHMS).to_h.stringify_keys
  rescue JSON::JWK::Set::KidNotFound
    raise InvalidToken, 'unknown signing key' unless refetch_jwks

    retry
  rescue JSON::JWT::Exception => e
    raise InvalidToken, e.message
  end

  def jwks
    @lock.synchronize do
      @jwks ||= fetch_jwks
    end
  end

  def refetch_jwks
    @lock.synchronize do
      return false if @jwks_fetched_at && @jwks_fetched_at > JWKS_REFETCH_INTERVAL.ago

      @jwks = fetch_jwks
      true
    end
  end

  def fetch_jwks
    set = JSON::JWK::Set.new(get_json(internal(discovery.fetch('jwks_uri'))))
    @jwks_fetched_at = Time.current
    set
  end

  def discovery
    @discovery || @discovery_lock.synchronize do
      @discovery ||= fetch_discovery
    end
  end

  def fetch_discovery
    doc = get_json("#{internal(issuer)}/.well-known/openid-configuration")
    raise Unavailable, "discovery issuer #{doc['issuer']} is not #{issuer}" unless doc['issuer'] == issuer

    doc
  end

  def get_json(url)
    res = OpenIDConnect.http_client.get(url)
    raise Unavailable, "#{url} answered #{res.status}" unless res.status == 200

    res.body.is_a?(String) ? JSON.parse(res.body) : res.body
  rescue *NETWORK_ERRORS, JSON::ParserError => e
    raise Unavailable, "#{url}: #{e.message}"
  end

  def internal(url)
    url.start_with?(@public_base) ? @internal_base + url.delete_prefix(@public_base) : url
  end
end
