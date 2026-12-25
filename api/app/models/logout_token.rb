# frozen_string_literal: true

# 処理済みのログアウト通知（Back-Channel Logout）。盗まれた通知の使い回しを防ぐ。
class LogoutToken < ApplicationRecord
  class Replayed < StandardError; end

  # jti を使用済みにする。すでに使われていれば Replayed（一意インデックスで判定する）
  def self.use!(jti:, remember_until:)
    where(remember_until: ...Time.current).delete_all
    create!(jti: jti, remember_until: remember_until)
  rescue ActiveRecord::RecordNotUnique
    raise Replayed, "logout token #{jti} was already used"
  end
end
