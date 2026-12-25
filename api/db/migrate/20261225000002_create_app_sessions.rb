class CreateAppSessions < ActiveRecord::Migration[7.2]
  def change
    create_table :app_sessions, id: :string do |t|
      t.references :user, null: false, foreign_key: true
      t.string :screen, null: false
      t.string :keycloak_sid # IDトークンの sid。ログアウト通知はこれでセッションを指す
      t.text :id_token, null: false
      t.text :access_token, null: false
      t.text :refresh_token, null: false
      t.datetime :access_token_expires_at, null: false
      t.datetime :last_refreshed_at
      t.integer :refresh_count, null: false, default: 0
      t.datetime :ended_at
      t.string :end_reason
      t.timestamps
    end
    add_index :app_sessions, %i[screen keycloak_sid]
  end
end
