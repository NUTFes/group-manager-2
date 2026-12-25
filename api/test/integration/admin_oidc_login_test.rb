# frozen_string_literal: true

require 'test_helper'
require 'support/fake_keycloak'

# 管理画面の共通認証ログイン: ログイン・紐付け・ログアウト
class AdminOidcLoginTest < ActionDispatch::IntegrationTest
  include FakeKeycloak

  def assert_auth_error(code)
    assert_redirected_to "#{APP_URL}/?auth_error=#{code}"
    assert_equal 0, AppSession.count
  end

  test 'フラグが無効なら共通認証のURLは存在しない' do
    Rails.configuration.x.admin_oidc = Rails.configuration.x.admin_oidc.merge(enabled: false)
    get '/auth/admin/login'
    assert_response :not_found
  rescue ActionController::RoutingError
    assert true
  end

  test 'ログインすると開こうとしたページに戻り、Cookieだけで管理者向けAPIを使える' do
    user = create_user
    log_in!(return_to: '/groups/12?page=2')
    assert_redirected_to "#{APP_URL}/groups/12?page=2"
    assert_match(/gm_admin_session=.*httponly.*samesite=lax/i, Array(response.headers['Set-Cookie']).join("\n"))

    get '/api/v1/message_templates'
    assert_response :ok
    get '/api/v1/current_user'
    assert_equal user.id, response.parsed_body.dig('data', 'user', 'id')
    assert_not response.parsed_body.dig('data', 'user').key?('oidc_subject')
  end

  test 'トークンはDBに平文で残らない' do
    create_user
    log_in!
    raw = AppSession.connection.select_one('SELECT id_token, access_token, refresh_token FROM app_sessions')
    assert_equal 'r', AppSession.last.refresh_token
    assert_not_equal 'r', raw['refresh_token']
    assert_not_equal 'a', raw['access_token']
    assert_not raw['id_token'].start_with?('ey')
  end

  test '管理画面の外を戻り先にしても、管理画面のトップに戻る' do
    create_user
    ['https://evil.example/', '//evil.example', '/\\evil.example', "/a\r\nX: y", "/#{'a' * 400}"].each do |bad|
      log_in!(return_to: bad)
      assert_redirected_to "#{APP_URL}/dashboard", bad.inspect
    end
  end

  test '2つのタブで同時にログインを始めても、それぞれの戻り先に戻る' do
    create_user
    queries = %w[/groups /news].map do |path|
      get '/auth/admin/login', params: { return_to: path }
      Rack::Utils.parse_query(URI(response.location).query)
    end
    finish_login!(queries[0])
    assert_redirected_to "#{APP_URL}/groups"
    finish_login!(queries[1])
    assert_redirected_to "#{APP_URL}/news"
  end

  test '長い戻り先で何度もログインを始めても、Cookieの上限を超えない' do
    5.times { get '/auth/admin/login', params: { return_to: "/#{'a' * 299}" } }
    assert_response :redirect
    assert_operator cookies['gm_admin_logins'].bytesize, :<, 3800
  end

  test '既存のユーザーはメールアドレスで紐付き、権限も名前も変わらない' do
    user = create_user(role_id: 2)
    log_in!(email: '22.Taro.nutfes@gmail.com')
    user.reload
    assert_equal [@client.issuer, 'kc-1'], [user.oidc_issuer, user.oidc_subject]
    assert_equal [2, 'GMの名前'], [user.role_id, user.name]
    assert user.valid_password?('password'), 'ユーザー画面のログインは変わらない'
  end

  test '紐付いたあとは、メールアドレスが変わっても同じユーザーになる' do
    user = create_user(oidc_issuer: @client.issuer, oidc_subject: 'kc-1', email: 'changed@example.com')
    assert_no_difference('User.count') { log_in! }
    assert_equal user.id, AppSession.last.user_id
    assert_equal 'changed@example.com', user.reload.email
  end

  test '一致するユーザーがいなければuserで作り、管理者向けAPIは使えない' do
    assert_difference('User.count', 1) { log_in! }
    assert_equal [3, '技大太朗'], [User.last.role_id, User.last.name]
    get '/api/v1/message_templates'
    assert_response :forbidden
  end

  test '別のアカウントに紐付いた行や、未確認のメールアドレスには紐付けない' do
    user = create_user(oidc_issuer: @client.issuer, oidc_subject: 'kc-other')
    log_in!
    assert_auth_error 'account_conflict'
    assert_equal 'kc-other', user.reload.oidc_subject

    user.update!(oidc_issuer: nil, oidc_subject: nil)
    log_in!(email_verified: false)
    assert_auth_error 'account_conflict'
    assert_nil user.reload.oidc_subject
  end

  test '同じ人の初回ログインが同時に来ても、ユーザーは1人になる' do
    claims = id_claims.stringify_keys
    original = User.method(:find_by)
    raced = false
    winner = -> { create_user(oidc_issuer: claims['iss'], oidc_subject: claims['sub'], role_id: 3) }
    # 照合と作成の間に、もう一方のログインが先に作る
    stub_method(User, :find_by, lambda { |*args, **kw|
      next original.call(*args, **kw) if raced || !(args.first || kw).key?(:email)

      raced = true
      winner.call
      nil
    }) { assert_equal 'kc-1', User.from_id_token!(claims).oidc_subject }
    assert raced
    assert_equal 1, User.where(oidc_subject: 'kc-1').count
  end

  test 'コールバックがおかしければログインの失敗として戻す' do
    create_user
    get '/auth/admin/callback', params: { state: 'unknown', code: 'c' }
    assert_auth_error 'expired'

    start = lambda do
      get '/auth/admin/login'
      Rack::Utils.parse_query(URI(response.location).query)
    end
    get '/auth/admin/callback', params: { state: start.call['state'] }
    assert_auth_error 'refused'
    get '/auth/admin/callback', params: { state: start.call['state'], error: 'access_denied' }
    assert_auth_error 'refused'
    finish_login!(start.call.merge('nonce' => 'other'))
    assert_auth_error 'refused'
    query = start.call
    stub_method(@client, :exchange_code, ->(**) { raise OidcClient::Unavailable, 'down' }) do
      get '/auth/admin/callback', params: { state: query['state'], code: 'c' }
    end
    assert_auth_error 'unavailable'
  end

  test 'ログアウトするとKeycloakへ送り、GMのセッションも終わる' do
    create_user
    log_in!
    discovery = @client.instance_variable_get(:@discovery)
    stub_method(@client, :get_json, ->(_url) { discovery }) do
      post '/auth/admin/logout', headers: { 'Origin' => APP_URL }
    end
    assert_match %r{\Ahttps://kc\.example\.test/.*/logout\?}, response.location
    assert_equal 'logout', AppSession.last.end_reason
    get '/api/v1/current_user'
    assert_response :unauthorized
  end

  test 'Keycloakに届かないログアウトはセッションを残し、別のOriginからは受け付けない' do
    create_user
    log_in!
    post '/auth/admin/logout', headers: { 'Origin' => 'https://other.example.test' }
    assert_response :forbidden
    # discoveryを取得済みでも、ログアウトのたびに届くか確かめる
    stub_method(@client, :get_json, ->(_url) { raise OidcClient::Unavailable, 'down' }) do
      post '/auth/admin/logout', headers: { 'Origin' => APP_URL }
    end
    assert_redirected_to "#{APP_URL}/dashboard?auth_error=unavailable"
    assert AppSession.last.active?
  end

  test 'ログアウトから戻ると管理画面のトップへ送る' do
    get '/auth/admin/logged_out'
    assert_redirected_to "#{APP_URL}/"
  end
end
