# 共通認証（Keycloak）のアカウントとの紐付け。ユーザー画面のユーザーはNULLのまま
class AddOidcIdentityToUsers < ActiveRecord::Migration[7.2]
  def change
    add_column :users, :oidc_issuer, :string
    add_column :users, :oidc_subject, :string
    add_index :users, %i[oidc_issuer oidc_subject], unique: true
  end
end
