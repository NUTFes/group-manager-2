# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[7.2].define(version: 2026_12_25_000003) do
  create_table "announcements", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.text "message"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "status"
  end

  create_table "app_sessions", id: :string, charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "user_id", null: false
    t.string "screen", null: false
    t.string "keycloak_sid"
    t.text "id_token", null: false
    t.text "access_token", null: false
    t.text "refresh_token", null: false
    t.datetime "access_token_expires_at", null: false
    t.datetime "last_refreshed_at"
    t.integer "refresh_count", default: 0, null: false
    t.datetime "ended_at"
    t.string "end_reason"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["screen", "keycloak_sid"], name: "index_app_sessions_on_screen_and_keycloak_sid"
    t.index ["user_id"], name: "index_app_sessions_on_user_id"
  end

  create_table "assign_group_places", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "place_order_id"
    t.bigint "stocker_place_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["stocker_place_id"], name: "index_assign_group_places_on_stocker_place_id"
  end

  create_table "assign_rental_items", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.integer "rental_item_id"
    t.integer "num"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "stocker_place_id"
    t.bigint "rental_place_id"
    t.text "remark"
    t.index ["group_id", "stocker_place_id", "rental_item_id"], name: "index_assign_rental_items_on_group_place_item", unique: true
    t.index ["rental_place_id"], name: "index_assign_rental_items_on_rental_place_id"
  end

  create_table "assign_stages", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "stage_order_id"
    t.integer "stage_id"
    t.string "time_point_start"
    t.string "time_point_end"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "comments", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "commentable_type", null: false
    t.bigint "commentable_id", null: false
    t.text "body", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "mail_delivery_status", default: 0, null: false
    t.string "subject"
    t.index ["commentable_type", "commentable_id"], name: "index_comments_on_commentable"
  end

  create_table "contact_people", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.string "name"
    t.string "email"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "cooking_process_orders", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "group_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "pre_open_kitchen", default: false, null: false
    t.boolean "during_open_kitchen", default: false, null: false
    t.text "tent"
    t.bigint "food_product_id", null: false
    t.text "tent_ja"
    t.index ["food_product_id"], name: "index_cooking_process_orders_on_food_product_id"
    t.index ["group_id"], name: "index_cooking_process_orders_on_group_id"
  end

  create_table "current_stocks", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "place_category_id"
    t.integer "place_id"
    t.integer "item_id"
    t.integer "stock_num"
    t.integer "date_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "departments", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "name_en"
  end

  create_table "employees", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.string "name"
    t.integer "student_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "stool_test_id"
  end

  create_table "fes_dates", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "days_num"
    t.string "date"
    t.string "day"
    t.integer "fes_year_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "fes_years", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "year_num"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "fire_equipment_orders", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name", null: false
    t.integer "quantity", null: false
    t.integer "fuel", default: 0
    t.text "usage"
    t.boolean "is_takeaway"
    t.text "remark"
    t.bigint "group_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["group_id"], name: "index_fire_equipment_orders_on_group_id"
  end

  create_table "food_products", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.string "name"
    t.boolean "is_cooking"
    t.integer "first_day_num"
    t.integer "second_day_num"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "is_alcohol"
  end

  create_table "grades", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "name_en"
  end

  create_table "group_categories", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "name_en"
  end

  create_table "group_identifications", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.integer "number"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "group_secrets", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "group_id", null: false
    t.string "secret", null: false, collation: "utf8mb4_bin"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["group_id"], name: "index_group_secrets_on_group_id", unique: true
    t.index ["secret"], name: "index_group_secrets_on_secret", unique: true
  end

  create_table "groups", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.string "project_name"
    t.text "activity"
    t.integer "user_id"
    t.integer "group_category_id"
    t.integer "fes_year_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "committee"
    t.boolean "is_international"
    t.boolean "is_external"
    t.boolean "is_health_center_submission_target", default: true, null: false
  end

  create_table "health_center_submission_statuses", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "group_id", null: false
    t.integer "application_type", null: false
    t.integer "status", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["group_id", "application_type"], name: "index_health_center_submission_statuses_on_group_and_type", unique: true
    t.index ["group_id"], name: "index_health_center_submission_statuses_on_group_id"
  end

  create_table "item_adjustments", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.integer "use_place_id"
    t.integer "rental_place_id"
    t.integer "item_id"
    t.integer "item_num"
    t.integer "people_num"
    t.datetime "time_start", precision: nil
    t.datetime "time_end", precision: nil
    t.integer "date_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "item_rental_logs", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "uid", null: false
    t.bigint "stocker_place_id", null: false
    t.bigint "rental_item_id", null: false
    t.bigint "assign_rental_item_id"
    t.integer "category", null: false
    t.integer "quantity", null: false
    t.string "recorder_email", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "group_id", null: false
    t.text "memo"
    t.index ["assign_rental_item_id"], name: "index_item_rental_logs_on_assign_rental_item_id"
    t.index ["group_id"], name: "index_item_rental_logs_on_group_id"
    t.index ["rental_item_id"], name: "index_item_rental_logs_on_rental_item_id"
    t.index ["stocker_place_id"], name: "index_item_rental_logs_on_stocker_place_id"
    t.index ["uid"], name: "index_item_rental_logs_on_uid", unique: true
  end

  create_table "logout_tokens", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "jti", null: false
    t.datetime "remember_until", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["jti"], name: "index_logout_tokens_on_jti", unique: true
    t.index ["remember_until"], name: "index_logout_tokens_on_remember_until"
  end

  create_table "memos", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.text "content"
    t.integer "user_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "message_templates", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "locale", null: false
    t.string "name", null: false
    t.string "subject", null: false
    t.text "body", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["name", "locale"], name: "index_message_templates_on_name_and_locale", unique: true
  end

  create_table "news", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "title"
    t.text "body"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "place_allow_lists", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "place_id"
    t.integer "group_category_id"
    t.boolean "enable"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "place_categories", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name", null: false
    t.bigint "parent_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["parent_id"], name: "index_place_categories_on_parent_id"
  end

  create_table "place_numbers", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "place_id"
    t.integer "group_identification_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "place_orders", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.integer "first"
    t.integer "second"
    t.integer "third"
    t.text "remark"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "places", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "power_orders", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.string "item"
    t.integer "power"
    t.string "manufacturer"
    t.string "model"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "item_url"
  end

  create_table "public_relations", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.string "picture_name"
    t.string "picture_path"
    t.text "blurb"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "is_announcement_requested", default: false, null: false
    t.string "imgur_deletehash"
  end

  create_table "purchase_lists", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "food_product_id"
    t.integer "shop_id"
    t.integer "fes_date_id"
    t.string "items"
    t.boolean "is_fresh"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "purchase_date"
    t.string "url"
    t.string "remark"
  end

  create_table "rentable_items", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "stocker_item_id"
    t.integer "stocker_place_id"
    t.integer "max_num"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "rental_item_allow_lists", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "rental_item_id"
    t.integer "group_category_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "rental_items", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "is_stage_rentable"
    t.boolean "is_inside_shop_rentable"
    t.boolean "is_outside_shop_rentable"
    t.string "name_en"
  end

  create_table "rental_orders", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.integer "rental_item_id"
    t.integer "num"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "roles", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "shops", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.string "tel"
    t.string "opening_hours"
    t.string "address"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "stage_common_options", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.boolean "own_equipment"
    t.boolean "bgm"
    t.boolean "camera_permission"
    t.boolean "loud_sound"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "stage_numbers", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "stage_id"
    t.integer "group_identification_id"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "stage_orders", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.boolean "is_sunny"
    t.integer "fes_date_id"
    t.integer "stage_first"
    t.integer "stage_second"
    t.string "use_time_interval"
    t.string "prepare_time_interval"
    t.string "cleanup_time_interval"
    t.string "prepare_start_time"
    t.string "performance_start_time"
    t.string "performance_end_time"
    t.string "cleanup_end_time"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "stages", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.boolean "enable_sunny"
    t.boolean "enable_rainy"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "stocker_items", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "rental_item_id"
    t.integer "stocker_place_id"
    t.integer "fes_year_id"
    t.integer "num"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "stocker_places", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "name"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "stock_item_status"
    t.integer "assign_item_status"
    t.string "name_en"
    t.bigint "place_category_id"
    t.index ["place_category_id"], name: "index_stocker_places_on_place_category_id"
  end

  create_table "stool_tests", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "status"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
  end

  create_table "sub_reps", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.string "name"
    t.integer "department_id"
    t.integer "grade_id"
    t.string "tel"
    t.string "email"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "student_id"
  end

  create_table "un_registered_groups", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.bigint "group_id", null: false
    t.integer "order_type", default: 0, null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["group_id"], name: "index_un_registered_groups_on_group_id"
  end

  create_table "user_details", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "tel"
    t.integer "grade_id"
    t.integer "department_id"
    t.bigint "user_id", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.integer "student_id"
    t.index ["user_id"], name: "index_user_details_on_user_id"
  end

  create_table "user_page_settings", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.boolean "is_regist_group"
    t.boolean "is_regist_food_product"
    t.boolean "is_edit_group"
    t.boolean "is_edit_sub_rep"
    t.boolean "is_edit_place"
    t.boolean "is_edit_power_order"
    t.boolean "is_edit_rental_order"
    t.boolean "is_edit_stage_order"
    t.boolean "is_edit_employee"
    t.boolean "is_edit_food_product"
    t.boolean "is_edit_purchase_list"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.boolean "add_power_order"
    t.boolean "add_rental_order"
    t.boolean "add_employee"
    t.boolean "add_food_product"
    t.boolean "add_purchase_list"
    t.integer "fes_year_id"
    t.boolean "is_edit_announcement"
    t.boolean "add_announcement"
    t.boolean "is_edit_user"
    t.boolean "is_edit_stage_common_option"
    t.boolean "is_edit_public_relation"
    t.boolean "is_edit_venue_map"
    t.boolean "is_edit_cooking_process"
    t.boolean "add_stage_order"
    t.boolean "add_fire_equipment_order", default: true
    t.boolean "is_edit_fire_equipment_order", default: true
  end

  create_table "users", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.string "provider", default: "email", null: false
    t.string "uid", default: "", null: false
    t.string "encrypted_password", default: "", null: false
    t.string "reset_password_token"
    t.datetime "reset_password_sent_at", precision: nil
    t.boolean "allow_password_change", default: false
    t.datetime "remember_created_at", precision: nil
    t.integer "sign_in_count", default: 0, null: false
    t.datetime "current_sign_in_at", precision: nil
    t.datetime "last_sign_in_at", precision: nil
    t.string "current_sign_in_ip"
    t.string "last_sign_in_ip"
    t.string "confirmation_token"
    t.datetime "confirmed_at", precision: nil
    t.datetime "confirmation_sent_at", precision: nil
    t.string "unconfirmed_email"
    t.string "name"
    t.string "email"
    t.integer "role_id"
    t.text "tokens"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "oidc_issuer"
    t.string "oidc_subject"
    t.index ["confirmation_token"], name: "index_users_on_confirmation_token", unique: true
    t.index ["email"], name: "index_users_on_email", unique: true
    t.index ["oidc_issuer", "oidc_subject"], name: "index_users_on_oidc_issuer_and_oidc_subject", unique: true
    t.index ["reset_password_token"], name: "index_users_on_reset_password_token", unique: true
    t.index ["uid", "provider"], name: "index_users_on_uid_and_provider", unique: true
  end

  create_table "venue_maps", charset: "utf8mb4", collation: "utf8mb4_0900_ai_ci", force: :cascade do |t|
    t.integer "group_id"
    t.string "picture_name"
    t.string "picture_path"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.string "imgur_deletehash"
  end

  add_foreign_key "app_sessions", "users"
  add_foreign_key "assign_group_places", "stocker_places"
  add_foreign_key "assign_rental_items", "stocker_places", column: "rental_place_id"
  add_foreign_key "cooking_process_orders", "food_products"
  add_foreign_key "cooking_process_orders", "groups"
  add_foreign_key "fire_equipment_orders", "groups"
  add_foreign_key "group_secrets", "groups"
  add_foreign_key "health_center_submission_statuses", "groups"
  add_foreign_key "item_rental_logs", "assign_rental_items"
  add_foreign_key "item_rental_logs", "groups"
  add_foreign_key "item_rental_logs", "rental_items"
  add_foreign_key "item_rental_logs", "stocker_places"
  add_foreign_key "place_categories", "place_categories", column: "parent_id"
  add_foreign_key "stocker_places", "place_categories"
  add_foreign_key "un_registered_groups", "groups"
  add_foreign_key "user_details", "users"
end
