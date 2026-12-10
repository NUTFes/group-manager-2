// src/api/rentItemsApi.ts
import { localizeName } from '@/utils/localizeName';
import { useSession } from 'next-auth/react';
import { useTranslation } from 'next-i18next';
import {
  useAuthenticatedDeleteWithId,
  useAuthenticatedGet,
  useAuthenticatedPatchWithId,
  useAuthenticatedPost,
} from '@/hooks/useApi';
import { ApiError, authenticatedGetFetcher } from './api';

// APIエンドポイント
const API_ENDPOINTS = {
  // 物品関連
  INSIDE_SHOP_RENTABLE_ITEMS: '/api/v1/get_inside_shop_rentable_items', // 屋内模擬店での貸出物品
  OUTSIDE_SHOP_RENTABLE_ITEMS: '/api/v1/get_outside_shop_rentable_items', // 屋外模擬店での貸出物品
  ALL_RENTABLE_ITEMS: '/api/v1/get_all_rentable_items', // 全ての貸出物品

  // 物品申請関連
  RENTAL_ORDERS: '/rental_orders',

  // 未登録グループ関連
  UN_REGISTERED_GROUPS: '/un_registered_groups',
  UN_REGISTERED_GROUPS_GROUP: '/un_registered_groups/group',
};

// 物品マスター情報の型
export type RentalItem = {
  id: number;
  name: string;
  nameEn?: string;
  is_inside_shop_rentable: boolean;
  is_outside_shop_rentable: boolean;
  is_stage_rentable: boolean;
  created_at: string;
  updated_at: string;
};

// 物品申請情報の型
export type RentalOrder = {
  id: number;
  group_id: number;
  rentalItemId: number;
  num: number;
  created_at: string;
  updated_at: string;
};

// ORDER_TYPESの定義（物品申請用）
export const ORDER_TYPES = {
  RENT_ITEMS: 0, // 物品申請を表すタイプ
};

// APIレスポンスの型定義
export type UnRegisteredGroupResponse = {
  id: number;
  group_id: number;
  order_type: number;
  created_at: string;
  updated_at: string;
};

// APIレスポンス型
type ApiResponse<T> = {
  status: {
    code: number;
    message: string;
  };
  data: T;
};

// 団体タイプに応じた物品一覧を取得するフック (API実装不要)
export const useRentableItemsByType = (locationType: string) => {
  const { i18n } = useTranslation('common');
  // 会場タイプに応じてエンドポイントを選択
  const endpoint =
    locationType === '1'
      ? API_ENDPOINTS.INSIDE_SHOP_RENTABLE_ITEMS
      : API_ENDPOINTS.OUTSIDE_SHOP_RENTABLE_ITEMS;

  const {
    data: response,
    error,
    isLoading,
  } = useAuthenticatedGet<ApiResponse<RentalItem[]>>(endpoint);

  return {
    items:
      response?.data.map((item) => ({
        ...item,
        name: localizeName(item, i18n.language.startsWith('en')),
      })) || [],
    itemsError: error,
    itemsLoading: isLoading,
  };
};

// 全ての貸出物品を取得するフック (実行委員会用を含む)
export const useAllRentableItems = () => {
  const { i18n } = useTranslation('common');
  const {
    data: response,
    error,
    isLoading,
  } = useAuthenticatedGet<ApiResponse<RentalItem[]>>(
    API_ENDPOINTS.ALL_RENTABLE_ITEMS
  );

  return {
    items:
      response?.data.map((item) => ({
        ...item,
        name: localizeName(item, i18n.language.startsWith('en')),
      })) || [],
    itemsError: error,
    itemsLoading: isLoading,
  };
};

// グループIDに紐づく物品申請を取得するフック
export const useRentalOrdersByGroupId = (groupId: number) => {
  const {
    data: response,
    error,
    isLoading,
    mutate,
  } = useAuthenticatedGet<ApiResponse<RentalOrder[]>>(
    `${API_ENDPOINTS.RENTAL_ORDERS}/group/${groupId}`
  );

  return {
    rentalOrders: response?.data || [],
    rentalOrdersError: error,
    rentalOrdersLoading: isLoading,
    mutateRentalOrders: mutate,
  };
};

// 同じ trigger を同時に呼ぶと、先に始めた呼び出しの失敗が SWR に握りつぶされるため、
// 1件ずつ順に送る。途中で失敗しても残りは送り、最初のエラーを投げる
const runSequentially = async (requests: Array<() => Promise<unknown>>) => {
  let firstError: unknown;
  let hasError = false;
  for (const send of requests) {
    try {
      await send();
    } catch (error) {
      if (!hasError) firstError = error;
      hasError = true;
    }
  }
  if (hasError) throw firstError;
};

// 物品申請の操作用フック
export const useMutateRentalOrders = () => {
  const { trigger: post } = useAuthenticatedPost(API_ENDPOINTS.RENTAL_ORDERS);
  const { trigger: patch } = useAuthenticatedPatchWithId(
    API_ENDPOINTS.RENTAL_ORDERS
  )();
  const { trigger: remove } = useAuthenticatedDeleteWithId(
    API_ENDPOINTS.RENTAL_ORDERS
  )();

  // 物品申請データを送信
  const submitRentalOrders = async (
    items: Array<{ group_id: number; rental_item_id: number; num: number }>,
    existingItems: RentalOrder[] = []
  ) => {
    try {
      const requests: Array<() => Promise<unknown>> = [];

      // 既存データと新データの長さを比較
      const minLength = Math.min(items.length, existingItems.length);

      // 更新：既存データの数だけ更新を実行
      for (let i = 0; i < minLength; i++) {
        requests.push(() => patch({ id: existingItems[i].id, body: items[i] }));
      }

      // 追加：新データが多い場合、残りを新規作成
      if (items.length > existingItems.length) {
        for (let i = existingItems.length; i < items.length; i++) {
          requests.push(() => post({ body: items[i] }));
        }
      }

      // 削除：既存データが多い場合、余分なものを削除
      if (existingItems.length > items.length) {
        for (let i = items.length; i < existingItems.length; i++) {
          requests.push(() => remove(existingItems[i].id));
        }
      }

      await runSequentially(requests);

      return { success: true };
    } catch (error) {
      console.error('物品申請エラー:', error);
      return { success: false, error };
    }
  };

  // 物品申請を削除
  const deleteRentalOrders = async (itemIds: number[]) => {
    try {
      await runSequentially(itemIds.map((id) => () => remove(id)));

      return { success: true };
    } catch (error) {
      console.error('物品申請削除エラー:', error);
      return { success: false, error };
    }
  };

  return {
    submitRentalOrders,
    deleteRentalOrders,
  };
};

const unRegisteredGroupEndpoint = (groupId: number, orderType: number) =>
  `${API_ENDPOINTS.UN_REGISTERED_GROUPS_GROUP}?group_id=${groupId}&order_type=${orderType}`;

export const useRegisterUnRegisteredGroup = () => {
  const { data: session } = useSession();
  const { trigger: post } = useAuthenticatedPost(
    API_ENDPOINTS.UN_REGISTERED_GROUPS
  );
  const { trigger: remove } = useAuthenticatedDeleteWithId(
    API_ENDPOINTS.UN_REGISTERED_GROUPS
  )();

  // 未登録グループを登録
  const registerUnRegisteredGroup = async (data: {
    group_id: number;
    order_type: number;
  }) => {
    try {
      const requestData = {
        un_registered_group: {
          group_id: data.group_id,
          order_type: data.order_type,
        },
      };

      const result = await post({ body: requestData });

      return { success: true, data: result };
    } catch (error) {
      console.error('UnRegisteredGroup登録エラー:', error);
      return {
        success: false,
        error,
        errorDetails: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  };

  // 未登録グループを取得
  const getUnRegisteredGroup = async (groupId: number, orderType: number) => {
    try {
      if (!session) throw new Error('User is not authenticated');

      const result = await authenticatedGetFetcher<
        ApiResponse<UnRegisteredGroupResponse[]>
      >([unRegisteredGroupEndpoint(groupId, orderType), session]);

      return {
        success: true,
        exists: result.data && result.data.length > 0,
        data: result.data || [],
      };
    } catch (error) {
      // 404の場合は特別に処理（データが見つからない場合は正常）
      if ((error as ApiError).status === 404) {
        return { success: true, exists: false, data: [] };
      }
      console.error('UnRegisteredGroup取得エラー:', error);
      return {
        success: false,
        exists: false,
        error,
        data: [],
      };
    }
  };

  // 未登録グループを削除
  const deleteUnRegisteredGroup = async (
    groupId: number,
    orderType: number
  ) => {
    try {
      // まず対象データを取得
      const getResult = await getUnRegisteredGroup(groupId, orderType);

      if (!getResult.success) {
        return getResult; // エラーをそのまま返す
      }

      if (!getResult.exists || getResult.data.length === 0) {
        return { success: true, noData: true }; // データがなければ削除不要
      }

      // 削除処理
      await runSequentially(
        getResult.data.map(
          (item: UnRegisteredGroupResponse) => () => remove(item.id)
        )
      );

      return { success: true };
    } catch (error) {
      console.error('UnRegisteredGroup削除エラー:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  };

  return {
    registerUnRegisteredGroup,
    getUnRegisteredGroup,
    deleteUnRegisteredGroup,
  };
};

// 未登録グループの存在確認用フック
export const useCheckUnRegisteredGroup = () => {
  const { getUnRegisteredGroup } = useRegisterUnRegisteredGroup();

  // 未登録グループの存在をチェックする関数
  const checkUnRegisteredGroup = async (groupId: number, orderType: number) => {
    const result = await getUnRegisteredGroup(groupId, orderType);
    if (!result.success) {
      return {
        success: false,
        exists: false,
        error:
          result.error instanceof Error
            ? result.error.message
            : 'Unknown error',
      };
    }
    return { success: true, exists: result.exists };
  };

  return { checkUnRegisteredGroup };
};
