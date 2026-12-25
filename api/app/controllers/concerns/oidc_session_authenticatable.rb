# frozen_string_literal: true

# 管理画面の共通認証（Keycloak）セッションを、既存の authenticate_api_user! / current_api_user に
# つなぐ。セッションCookieがあるリクエストだけを扱い、それ以外（ユーザー画面、フラグが無効のとき）は
# super で devise_token_auth に任せる。
module OidcSessionAuthenticatable
  extend ActiveSupport::Concern
  include ActionController::Cookies

  SESSION_COOKIE = :gm_admin_session

  # devise_token_auth と違い、Cookieはブラウザが自動で送る。SameSite=Lax でも nutfes.net の
  # 別サービスからは届くため、書き込みは管理画面のOriginからだけ受け付ける
  SAFE_METHODS = %w[GET HEAD OPTIONS].freeze

  def authenticate_api_user!(opts = {})
    return super unless oidc_session_request?

    case oidc_session_state
    when :ended
      render json: fmt(unauthorized, [], 'login_required'), status: :unauthorized
    when :unavailable
      render json: fmt({ code: 503, message: 'Service Unavailable' }, [], 'auth_platform_unavailable'), status: :service_unavailable
    when :invalid_origin
      render json: fmt({ code: 403, message: 'Forbidden' }, [], 'invalid_origin'), status: :forbidden
    end
  end

  def current_api_user
    return super unless oidc_session_request?

    @oidc_app_session.user if oidc_session_state == :active
  end

  private

  # 管理者向けAPIを使ってよいログイン方法か
  def admin_login?
    !Rails.configuration.x.admin_oidc[:enabled] || oidc_session_request?
  end

  # Cookieがあれば、同時にトークンのヘッダーが来てもCookieだけで判断する。
  # 無効化されたアカウントが、残っていたヘッダーで通らないようにするため
  def oidc_session_request?
    return @oidc_session_request if defined?(@oidc_session_request)

    @oidc_session_request = Rails.configuration.x.admin_oidc[:enabled] && cookies[SESSION_COOKIE].present?
  end

  def oidc_session_state
    @oidc_session_state ||= resolve_oidc_session('admin')
  end

  def resolve_oidc_session(screen)
    return :invalid_origin unless SAFE_METHODS.include?(request.request_method) || from_admin_origin?

    @oidc_app_session = load_app_session(screen)
    return end_oidc_session unless @oidc_app_session

    @oidc_app_session.ensure_fresh!(OidcClient.for(screen))
    :active
  rescue OidcClient::Refused => e
    logger.info("oidc session ended for user #{@oidc_app_session.user_id}: #{e.message}")
    @oidc_app_session.end!('refresh_refused')
    end_oidc_session
  rescue OidcClient::Unavailable => e
    logger.warn("Keycloak unavailable: #{e.message}")
    :unavailable
  end

  def end_oidc_session
    forget_app_session
    :ended
  end

  def from_admin_origin?
    request.headers['Origin'] == URI(Rails.configuration.x.admin_oidc[:app_url]).origin
  end

  def load_app_session(screen)
    id = cookies.encrypted[SESSION_COOKIE]
    AppSession.active.find_by(id: id, screen: screen) if id.present?
  end

  def remember_app_session(app_session)
    cookies.encrypted[SESSION_COOKIE] = oidc_cookie_options.merge(value: app_session.id)
  end

  def forget_app_session
    cookies.delete(SESSION_COOKIE)
  end

  def oidc_cookie_options
    { httponly: true, same_site: :lax, secure: Rails.env.production? }
  end
end
