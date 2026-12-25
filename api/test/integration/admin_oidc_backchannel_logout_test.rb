# frozen_string_literal: true

require 'test_helper'
require 'support/fake_keycloak'

# Keycloakからのログアウト通知: 正しい通知が指すセッションだけを、1回だけ終える
class AdminOidcBackchannelLogoutTest < ActionDispatch::IntegrationTest
  include FakeKeycloak

  setup do
    @user = create_user(oidc_issuer: @client.issuer, oidc_subject: 'kc-1')
    @session = create_app_session(@user)
  end

  def logout_claims(**over)
    { iss: @client.issuer, aud: @client.client_id, iat: Time.current.to_i, exp: 2.minutes.from_now.to_i,
      jti: SecureRandom.uuid, sid: 'sid-1', sub: 'kc-1',
      events: { OidcClient::BACKCHANNEL_LOGOUT_EVENT => {} } }.merge(over)
  end

  def post_logout(token)
    post '/auth/admin/backchannel_logout', params: { logout_token: token }
  end

  test 'sid が指すセッションだけを終える' do
    other = create_app_session(@user, keycloak_sid: 'sid-2')
    post_logout(sign_token(logout_claims))
    assert_response :ok
    assert_equal 'backchannel_logout', @session.reload.end_reason
    assert other.reload.active?
  end

  test 'sid がなければ、その人のセッションをすべて終える' do
    other = create_app_session(@user, keycloak_sid: 'sid-2')
    post_logout(sign_token(logout_claims.except(:sid)))
    assert_response :ok
    assert_not @session.reload.active?
    assert_not other.reload.active?
  end

  test '同じ通知の使い回しは受け付けない' do
    token = sign_token(logout_claims)
    post_logout(token)
    newer = create_app_session(@user)
    post_logout(token)
    assert_response :bad_request
    assert newer.reload.active?
  end

  test '正しくない通知は受け付けない' do
    {
      '古い' => sign_token(logout_claims(iat: 10.minutes.ago.to_i, exp: nil)),
      'jtiなし' => sign_token(logout_claims.except(:jti)),
      '別の鍵' => sign_token(logout_claims, key: OpenSSL::PKey::RSA.new(2048)),
      'HS256' => sign_token(logout_claims, key: 'shared-secret', alg: :HS256),
      '別のclient' => sign_token(logout_claims(aud: 'gm2-user')),
      '別のissuer' => sign_token(logout_claims(iss: 'https://evil.example')),
      'IDトークン' => sign_token(logout_claims.except(:events).merge(nonce: 'n')),
      '空' => ''
    }.each do |what, token|
      post_logout(token)
      assert_response :bad_request, what
      assert @session.reload.active?, what
    end
  end

  test 'IDトークンの nonce・iss・aud・期限・鍵・アルゴリズムの違いは受け付けない' do
    assert_equal 'kc-1', @client.verify_id_token(sign_token(id_claims), nonce: 'n1')['sub']
    {
      'nonce' => [sign_token(id_claims), 'other'],
      'iss' => [sign_token(id_claims(iss: 'https://evil.example')), 'n1'],
      'aud' => [sign_token(id_claims(aud: 'gm2-user')), 'n1'],
      '期限' => [sign_token(id_claims(exp: 1.minute.ago.to_i)), 'n1'],
      '鍵' => [sign_token(id_claims, key: OpenSSL::PKey::RSA.new(2048)), 'n1'],
      'HS256' => [sign_token(id_claims, key: 'secret', alg: :HS256), 'n1'],
      'なし' => [nil, 'n1']
    }.each do |what, (token, nonce)|
      assert_raises(OidcClient::InvalidToken, what) { @client.verify_id_token(token, nonce: nonce) }
    end
  end

  test '期限を過ぎた使用済みの jti は消す' do
    LogoutToken.create!(jti: 'old', remember_until: 1.minute.ago)
    post_logout(sign_token(logout_claims))
    assert_not LogoutToken.exists?(jti: 'old')
  end

  test '途中で失敗した通知は使用済みにならず、再送すれば受け付ける' do
    token = sign_token(logout_claims(jti: 'jti-1'))
    AppSession.class_eval do
      alias_method :orig_end!, :end!
      define_method(:end!) { |_| raise ActiveRecord::StatementInvalid, 'locked' }
    end
    begin
      post_logout(token)
    rescue ActiveRecord::StatementInvalid
      nil
    ensure
      AppSession.class_eval do
        alias_method :end!, :orig_end!
        remove_method :orig_end!
      end
    end
    assert_not LogoutToken.exists?(jti: 'jti-1')
    post_logout(token)
    assert_response :ok
    assert_not @session.reload.active?
  end
end
