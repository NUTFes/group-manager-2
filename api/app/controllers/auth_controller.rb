# frozen_string_literal: true

# 管理画面の共通認証（Keycloak）ログイン。ブラウザは管理画面と同じオリジン（APP_URL）から
# Nuxtの中継を通ってここに届くため、リダイレクト先は必ず APP_URL から組み立てる。
# 失敗したときは、管理画面へ auth_error を付けて戻す。
class AuthController < ApplicationController
  LOGINS_COOKIE = :gm_admin_logins
  # 同時に進められるログインの数と、戻り先の長さ。Cookieの上限（4KB）に収めるため
  MAX_PENDING_LOGINS = 3
  MAX_RETURN_TO_BYTES = 300

  # GET /auth/:screen/login?return_to=/groups/1
  # 戻り先はKeycloakに渡さず、stateごとにCookieで覚える。複数のタブで同時にログインしても混ざらない
  def login
    client = OidcClient.for(params[:screen])
    verifier = SecureRandom.urlsafe_base64(48)
    state = SecureRandom.urlsafe_base64(24)
    nonce = SecureRandom.urlsafe_base64(24)
    challenge = Base64.urlsafe_encode64(OpenSSL::Digest::SHA256.digest(verifier), padding: false)
    url = client.authorization_url(state: state, nonce: nonce, code_challenge: challenge)

    login = { 'nonce' => nonce, 'verifier' => verifier, 'return_to' => safe_return_to(params[:return_to], client.home) }
    save_pending_logins(pending_logins.to_a.last(MAX_PENDING_LOGINS - 1).to_h.merge(state => login))
    redirect_to url, allow_other_host: true
  rescue OidcClient::Unavailable => e
    logger.warn("Keycloak unavailable: #{e.message}")
    redirect_to_app('/', auth_error: 'unavailable')
  end

  # GET /auth/:screen/callback?code=...&state=...
  def callback
    client = OidcClient.for(params[:screen])
    pending = pending_logins
    login = pending.delete(params[:state].to_s)
    return redirect_to_app('/', auth_error: 'expired') unless login

    save_pending_logins(pending)
    return redirect_to_app('/', auth_error: 'refused') if params[:error].present? || params[:code].blank?

    tokens = client.exchange_code(code: params[:code].to_s, code_verifier: login['verifier'])
    claims = client.verify_id_token(tokens['id_token'], nonce: login['nonce'])
    user = User.from_id_token!(claims)
    remember_app_session(AppSession.start!(user: user, screen: client.key, tokens: tokens, id_claims: claims))
    redirect_to_app(login['return_to'])
  rescue OidcClient::Refused, OidcClient::InvalidToken => e
    logger.warn("oidc login failed: #{e.message}")
    redirect_to_app('/', auth_error: 'refused')
  rescue User::OidcLinkError => e
    logger.warn("oidc login could not be linked: #{e.message}")
    redirect_to_app('/', auth_error: 'account_conflict')
  rescue OidcClient::Unavailable => e
    logger.warn("Keycloak unavailable: #{e.message}")
    redirect_to_app('/', auth_error: 'unavailable')
  end

  # POST /auth/:screen/logout（画面遷移するフォームから呼ぶ）
  # KeycloakのログアウトURLを先に作る。届かないときにGMだけ終えると、KeycloakのSSOが残ったまま
  # ログアウトしたように見えるため、セッションを残してやり直せるようにする
  def logout
    return head :forbidden unless from_admin_origin?

    client = OidcClient.for(params[:screen])
    app_session = load_app_session(client.key)
    unless app_session
      forget_app_session
      return redirect_to_app('/')
    end

    url = client.end_session_url(id_token_hint: app_session.id_token)
    app_session.end!('logout')
    forget_app_session
    redirect_to url, allow_other_host: true, status: :see_other
  rescue OidcClient::Unavailable => e
    logger.warn("Keycloak unavailable: #{e.message}")
    redirect_to_app(client.home, auth_error: 'unavailable')
  end

  # GET /auth/:screen/logged_out（Keycloakのログアウトから戻る）
  def logged_out
    redirect_to_app('/')
  end

  # POST /auth/:screen/backchannel_logout（Keycloakのサーバーから届く）
  # 別の画面でのログアウトやアカウントの無効化で、そのログインのセッションをすべて終える
  def backchannel_logout
    response.headers['Cache-Control'] = 'no-store'
    client = OidcClient.for(params[:screen])
    claims = client.verify_logout_token(params.require(:logout_token).to_s)
    # 途中で失敗したら jti も未使用に戻し、再送された通知を受け付けられるようにする
    ActiveRecord::Base.transaction do
      LogoutToken.use!(jti: claims['jti'], remember_until: client.logout_token_remember_until(claims))
      sessions_named_by(claims, client.key).find_each { |s| s.end!('backchannel_logout') }
    end
    head :ok
  rescue OidcClient::InvalidToken, LogoutToken::Replayed, ActionController::ParameterMissing => e
    logger.warn("back-channel logout rejected: #{e.message}")
    head :bad_request
  rescue OidcClient::Unavailable => e
    logger.warn("Keycloak unavailable: #{e.message}")
    head :service_unavailable
  end

  private

  def sessions_named_by(claims, screen)
    scope = AppSession.active.where(screen: screen)
    return scope.where(keycloak_sid: claims['sid']) if claims['sid'].present?

    scope.joins(:user).where(users: { oidc_issuer: claims['iss'], oidc_subject: claims['sub'] })
  end

  def pending_logins
    logins = cookies.encrypted[LOGINS_COOKIE]
    logins.is_a?(Hash) ? logins : {}
  end

  def save_pending_logins(logins)
    return cookies.delete(LOGINS_COOKIE) if logins.empty?

    cookies.encrypted[LOGINS_COOKIE] = oidc_cookie_options.merge(value: logins, expires: 30.minutes)
  end

  # 管理画面の中のパスだけを許す（"//evil.example" や "/\evil.example" は外へ出てしまう）
  def safe_return_to(value, fallback)
    path = value.to_s
    return fallback if path.bytesize > MAX_RETURN_TO_BYTES
    return fallback unless path.start_with?('/') && !path.start_with?('//', '/\\') && !path.match?(/[[:cntrl:]]/)

    path
  end

  def redirect_to_app(path, query = {})
    url = Rails.configuration.x.admin_oidc[:app_url].chomp('/') + path
    url += "?#{query.to_query}" if query.present?
    redirect_to url, allow_other_host: true, status: :see_other
  end
end
