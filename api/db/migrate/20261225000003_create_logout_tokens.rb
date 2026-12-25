class CreateLogoutTokens < ActiveRecord::Migration[7.2]
  def change
    create_table :logout_tokens do |t|
      t.string :jti, null: false
      t.datetime :remember_until, null: false
      t.timestamps
    end
    add_index :logout_tokens, :jti, unique: true
    add_index :logout_tokens, :remember_until
  end
end
