# frozen_string_literal: true

require 'test_helper'
require 'support/fake_keycloak'

# 管理画面の共通認証セッション: 更新・終了・devise_token_auth との共存
class AdminOidcSessionTest < ActionDispatch::IntegrationTest
  include FakeKeycloak

  setup do
    @user = create_user
    log_in!
    @session = AppSession.last
  end

  def expire_access_token!
    @session.update!(access_token_expires_at: 1.minute.ago)
  end

  test '期限が近ければ更新して続ける' do
    expire_access_token!
    fresh = { 'access_token' => 'a2', 'refresh_token' => 'r2', 'id_token' => nil, 'expires_in' => 300 }
    stub_method(@client, :refresh, ->(_) { fresh }) { get '/api/v1/current_user' }
    assert_response :ok
    assert_equal ['r2', 1], [@session.reload.refresh_token, @session.refresh_count]
  end

  test 'Keycloakが拒否したら401になりセッションが終わる。残っていたヘッダーでも通らない' do
    expire_access_token!
    headers = @user.create_new_auth_token
    stub_method(@client, :refresh, ->(_) { raise OidcClient::Refused, 'invalid_grant' }) do
      get '/api/v1/current_user', headers: headers
    end
    assert_response :unauthorized
    assert_equal 'refresh_refused', @session.reload.end_reason
  end

  test 'Keycloakに届かないと503になり、復旧すれば同じセッションで続く' do
    expire_access_token!
    stub_method(@client, :refresh, ->(_) { raise OidcClient::Unavailable, 'down' }) { get '/api/v1/current_user' }
    assert_response :service_unavailable
    assert @session.reload.active?
    @session.update!(access_token_expires_at: 5.minutes.from_now)
    get '/api/v1/current_user'
    assert_response :ok
  end

  test '書き込みは管理画面のOriginからだけ受け付ける' do
    body = { memo: { group_id: 1, content: 'x' } }
    [{}, { 'Origin' => 'https://other.example.test' }, { 'Origin' => 'null' }].each do |headers|
      post '/memos', params: body, headers: headers
      assert_response :forbidden, headers.inspect
    end
    post '/api/v1/message_templates', params: {}, headers: { 'Origin' => APP_URL }
    assert_not_includes [401, 403, 503], response.status
  end

  test 'フラグを無効に戻すと、Cookieでは通らずヘッダーでは通る' do
    Rails.configuration.x.admin_oidc = Rails.configuration.x.admin_oidc.merge(enabled: false)
    get '/api/v1/current_user'
    assert_response :unauthorized
    get '/api/v1/current_user', headers: @user.create_new_auth_token
    assert_response :ok
  end

  test 'Cookieがなければ今までどおりヘッダーで通り、書き込みにOriginを求めない' do
    reset!
    post '/user_details', params: {}, headers: @user.create_new_auth_token
    assert_not_includes [401, 403, 503], response.status
    get '/api/v1/current_user'
    assert_response :unauthorized
  end

  test 'フラグが有効なら、managerでもパスワードログインでは管理者向けAPIを使えない' do
    reset!
    headers = @user.create_new_auth_token
    get '/api/v1/message_templates', headers: headers
    assert_response :forbidden
    get '/api/v1/current_user', headers: headers
    assert_response :ok
    Rails.configuration.x.admin_oidc = Rails.configuration.x.admin_oidc.merge(enabled: false)
    get '/api/v1/message_templates', headers: headers
    assert_response :ok
  end

  test '詳細情報のないユーザーも、自分の情報を登録できる' do
    assert_nil @user.user_detail
    post '/api/v1/users/edit_user_info', headers: { 'Origin' => APP_URL }, params: {
      user_id: @user.id, name: @user.name, email: @user.email, student_id: '12345678', tel: '09012345678',
      grade_id: Grade.first.id, department_id: Department.first.id
    }
    assert_response :no_content
    assert_equal '09012345678', @user.reload.user_detail.tel
  end

  test '別プロセスが先に更新していたら、拒否されてもセッションを続ける' do
    expire_access_token!
    id = @session.id
    stub_method(@client, :refresh, lambda { |_|
      AppSession.find(id).update!(refresh_token: 'r2', access_token_expires_at: 5.minutes.from_now)
      raise OidcClient::Refused, 'invalid_grant'
    }) { @session.ensure_fresh!(@client) }
    assert @session.reload.active?
    assert_equal 'r2', @session.refresh_token
  end

  test '同時に期限切れに気づいても更新は1回だけ' do
    expire_access_token!
    calls = Concurrent::AtomicFixnum.new
    stub_method(@client, :refresh, lambda { |_|
      calls.increment
      sleep 0.2
      { 'access_token' => 'a2', 'refresh_token' => 'r2', 'id_token' => nil, 'expires_in' => 300 }
    }) do
      Array.new(2) { Thread.new { AppSession.find(@session.id).ensure_fresh!(@client) } }.each(&:join)
    end
    assert_equal 1, calls.value
  end

  test '更新を待つ間に終わったセッションは拒否する' do
    expire_access_token!
    stale = AppSession.find(@session.id)
    @session.end!('backchannel_logout')
    assert_raises(OidcClient::Refused) { stale.ensure_fresh!(@client) }
  end
end
