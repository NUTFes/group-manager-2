# frozen_string_literal: true

# 共通認証（Keycloak）でログインした管理画面のセッション。ブラウザはIDだけを暗号化Cookieで持ち、
# トークンはここに置く。独自の期限はなく、Keycloakがrefresh tokenを拒否するか、
# ログアウト通知が届くと終わる。
class AppSession < ApplicationRecord
  # リクエストの途中で切れないよう、少し早めに更新する
  REFRESH_MARGIN = 10.seconds
  # 同じセッションの更新を、プロセス内で1つずつにするためのロック
  REFRESH_LOCKS = Array.new(64) { Mutex.new }.freeze
  private_constant :REFRESH_LOCKS

  belongs_to :user

  encrypts :id_token, :access_token, :refresh_token

  scope :active, -> { where(ended_at: nil) }

  before_create { self.id ||= SecureRandom.urlsafe_base64(32) }

  def self.start!(user:, screen:, tokens:, id_claims:)
    create!(user: user, screen: screen, keycloak_sid: id_claims['sid'],
            id_token: tokens.fetch('id_token'), access_token: tokens.fetch('access_token'),
            refresh_token: tokens.fetch('refresh_token'),
            access_token_expires_at: Time.current + tokens.fetch('expires_in').to_i)
  end

  def active?
    ended_at.nil?
  end

  # アクセストークンの期限が近ければ更新する。ログインが終わっていれば OidcClient::Refused、
  # Keycloakに届かなければ OidcClient::Unavailable を投げる。
  #
  # 同時のリクエストでは更新を1回にし、残りは待って新しいトークンを使う。ロックはプロセス内
  # だけなので、別プロセスが先に更新していた場合の拒否は無視する（refresh!）。
  def ensure_fresh!(client)
    return if fresh?

    REFRESH_LOCKS[id.hash % REFRESH_LOCKS.size].synchronize do
      reload
      # 待つ間に終わった（ログアウト通知など）
      raise OidcClient::Refused, "session ended (#{end_reason})" unless active?
      return if fresh?

      refresh!(client)
    end
  end

  def end!(reason)
    update!(ended_at: Time.current, end_reason: reason) if active?
  end

  private

  def fresh?
    access_token_expires_at > REFRESH_MARGIN.from_now
  end

  def refresh!(client)
    used = refresh_token
    tokens = client.refresh(used)
    update!(access_token: tokens.fetch('access_token'),
            refresh_token: tokens['refresh_token'] || used,
            id_token: tokens['id_token'] || id_token,
            access_token_expires_at: Time.current + tokens.fetch('expires_in').to_i,
            last_refreshed_at: Time.current,
            refresh_count: refresh_count + 1)
  rescue OidcClient::Refused
    reload
    raise unless active? && refresh_token != used # 別のプロセスが先に更新していれば続ける
  end
end
