# frozen_string_literal: true

require_relative 'boot'

require 'rails'
# Pick the frameworks you want:
require 'active_model/railtie'
require 'active_job/railtie'
require 'active_record/railtie'
require 'action_controller/railtie'
require 'action_mailer/railtie'
require 'action_view/railtie'
require 'action_cable/engine'
# require "sprockets/railtie"
require 'rails/test_unit/railtie'

# Require the gems listed in Gemfile, including any gems
# you've limited to :test, :development, or :production.
Bundler.require(*Rails.groups)

module Myapp
  class Application < Rails::Application
    # Initialize configuration defaults for originally generated Rails version.
    config.load_defaults 6.0

    # Settings in config/environments/* take precedence over those specified here.
    # Application configuration can go into files in config/initializers
    # -- all .rb files in that directory are automatically loaded after loading
    # the framework and any gems in your application.

    # Only loads a smaller set of middleware suitable for API only apps.
    # Middleware like session, flash, cookies can be added back manually.
    # Skip views, helpers and assets when generating a new resource.
    config.api_only = true

    # 管理画面の共通認証ログインが、セッションIDを暗号化Cookieで持つために使う
    # （api_only では外れている）。devise_token_auth の挙動には影響しない。
    config.middleware.use ActionDispatch::Cookies

    # Default locale for PDF rendering and API responses.
    config.time_zone = 'Tokyo'

    config.i18n.default_locale = :ja
    config.i18n.available_locales = %i[ja en]
    config.i18n.load_path += Rails.root.glob('config/locales/**/*.{rb,yml}')

    # CORSが効かなくなるため無効化
    # config.action_dispatch.default_headers = {
    #   'Access-Control-Allow-Credentials' => 'true',
    #   # 'Access-Control-Allow-Origin' => 'http://localhost:8080',
    #   'Access-Control-Request-Method' => '*'
    # }
    # config.middleware.delete ActionDispatch::HostAuthorization
  end
end
