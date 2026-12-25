# frozen_string_literal: true

class User < ApplicationRecord
  # Include default devise modules. Others available are:
  # :confirmable, :lockable, :timeoutable and :omniauthable
  devise :database_authenticatable, :registerable,
         :recoverable, :rememberable, :trackable, :validatable
  include DeviseTokenAuth::Concerns::User

  belongs_to :role
  has_one :user_detail, dependent: :destroy
  has_many :groups, dependent: :destroy
  has_many :memos, dependent: :destroy
  has_many :app_sessions, dependent: :destroy

  # 共通認証（Keycloak）のアカウントを、このユーザーに紐付けられないとき
  class OidcLinkError < StandardError; end

  # 共通認証で初めてログインした人に付けるロール（user）。管理者向けの権限はmanagerが付ける
  OIDC_DEFAULT_ROLE_ID = 3

  # sub_repがない場合はnilが入ったsub_repみたいなのを返す
  NO_SUB_REP = {
    id: nil,
    name: nil,
    department_id: nil,
    grade_id: nil,
    tel: nil,
    email: nil,
    created_at: nil,
    updated_at: nil,
    student_id: nil
  }.freeze

  # 検証済みのIDトークンからユーザーを決める。キーは (iss, sub) の組で、メールアドレスは
  # 初回に既存の行と紐付けるときだけ使う。名前とメールアドレスはGM側で編集できるため、
  # 既存の行はログインのたびに上書きしない。
  def self.from_id_token!(claims)
    key = { oidc_issuer: claims.fetch('iss'), oidc_subject: claims.fetch('sub') }
    find_by(key) || link_or_create_from_id_token!(key, claims)
  rescue ActiveRecord::RecordInvalid, ActiveRecord::RecordNotUnique
    # 同じ人の初回ログインが同時に来て、先に作られた場合はその行を使う
    find_by(key) || raise
  end

  def self.link_or_create_from_id_token!(key, claims)
    email = claims['email'].to_s.downcase
    raise OidcLinkError, 'メールアドレスが確認済みではありません' unless email.present? && claims['email_verified'] == true

    user = find_by(email: email)
    unless user
      return create!(key.merge(email: email, name: claims['name'].presence || email,
                               password: SecureRandom.base58(32), role_id: OIDC_DEFAULT_ROLE_ID))
    end

    user.with_lock do
      # 別のアカウントに紐付いた行は付け替えない（同時の初回ログインなら同じ組になる）
      raise OidcLinkError, "user #{user.id} は別のアカウントに紐付いています" if user.oidc_subject.present? && user.slice(:oidc_issuer, :oidc_subject).symbolize_keys != key

      user.update!(key)
    end
    user
  end
  private_class_method :link_or_create_from_id_token!

  # 共通認証のIDは、ユーザーを返すAPIのレスポンスに含めない
  def serializable_hash(options = nil)
    super.except('oidc_issuer', 'oidc_subject')
  end

  def self.with_sub_reps
    @record = Group.preload(:user, :sub_rep)
                   .map  do |group|
      {
        user: group.user,
        group: group,
        sub_rep: group.sub_rep.nil? ? NO_SUB_REP : group.sub_rep
      }
    end
  end

  def self.with_sub_rep(group_id)
    group = Group.find(group_id)
    return {
      user: group.user,
      group: group,
      sub_rep: group.sub_rep.nil? ? NO_SUB_REP : group.sub_rep
    }
  end

  ### user_detail (ユーザー詳細情報)
  #
  # 全てのuserとそのuser_detailを取得する
  def self.with_user_details
    @records = User.preload(:role)
                   .map  do |user|
      {
        user: user,
        role: user.role
        # "user_detail": user.user_detail,
        # "user_detail_info": user.user_detail.nil? ? nil : user.user_detail.to_info_h
      }
    end
  end

  # 指定したIDのuserとそのuser_detailを取得する
  def self.with_user_detail(user_id)
    user = User.find(user_id)
    return {
      user: user,
      role: user.role,
      user_detail: user.user_detail,
      user_detail_info: user.user_detail&.to_info_h
    }
  end

  def with_user_detail
    return {
      user: self,
      user_detail: user_detail&.to_info_h
    }
  end

  ### ユーザーが登録している情報の全てを取得する
  def with_regist_info
    @groups = groups
    @record = @groups.map do |group|
      {
        group: group,
        group_category: group.group_category&.name,
        sub_rep: group.sub_rep&.to_info_h,
        place_order: group.place_order&.to_place_name_h,
        stage_orders: if group.stage_orders.none?
                        nil
                      else
                        group.stage_orders.map do |stage_order|
                          {
                            stage_order: stage_order.to_info_h
                          }
                        end
                      end,
        stage_common_option: group.stage_common_option&.to_info_h,
        power_orders: if group.power_orders.none?
                        nil
                      else
                        group.power_orders.map do |power_order|
                          {
                            power_order: power_order.to_info_h
                          }
                        end
                      end,
        rental_orders: if group.rental_orders.none?
                         nil
                       else
                         group.rental_orders.map do |rental_order|
                           {
                             rental_item: rental_order.to_rental_item_info_h
                           }
                         end
                       end,
        employees: if group.employees.none?
                     nil
                   else
                     group.employees.map do |employee|
                       {
                         employee: employee.to_info_h
                       }
                     end
                   end,
        food_products: if group.food_products.none?
                         nil
                       else
                         group.food_products.map do |food_product|
                           {
                             food_product: food_product.to_info_h,
                             purchase_lists: food_product.purchase_lists.map do |purchase_list|
                               {
                                 purchase_list: purchase_list.to_info_h
                               }
                             end
                           }
                         end
                       end
      }
    end
    return @record
  end
end
