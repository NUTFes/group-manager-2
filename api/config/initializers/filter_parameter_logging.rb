# frozen_string_literal: true

# Be sure to restart your server when you modify this file.

# Configure sensitive parameters which will be filtered from the log file.
# secretは確定情報APIのクエリパラメータで渡るため、ログに平文で残らないようマスクする
Rails.application.config.filter_parameters += %i[password secret]
# 共通認証ログインのコールバックとログアウト通知で渡る値
Rails.application.config.filter_parameters += [/\Acode\z/, /\Astate\z/, :logout_token]
# ログアウトのリダイレクト先のURLにはIDトークンが載る
Rails.application.config.filter_redirect << 'id_token_hint='
