import { useSession } from 'next-auth/react';
import { addMinutes } from '@/components/Applications/Stage/hooks/useStageForm';
import { useAuthenticatedGet } from '@/hooks/useApi';
import { authenticatedPostFetcher, authenticatedPutFetcher } from './api';

export type FesDate = {
  id: number;
  daysNum: number;
  date: string;
  day: string;
};

export type Stage = {
  id: number;
  name: string;
};

const API_ENDPOINTS = {
  FES_DATES: '/api/v1/get_current_fes_dates',
  SUNNY_STAGES: '/sunny/stages',
  RAINY_STAGES: '/rainy/stages',
  STAGE_ORDERS: '/stage_orders',
};

export type BaseStageOrder = {
  group_id: number;
  fes_date_id: number;
  is_sunny: boolean;
  stage_first: number;
  stage_second: number;
  use_time_interval: string;
  prepare_time_interval: string;
  cleanup_time_interval: string;
};

// 送信用データ型
export type StageOrderData = BaseStageOrder;

export type StageOrderResponse = {
  id: number;
  groupId: number;
  fesDateId: number;
  isSunny: boolean;
  stageFirst: number;
  stageSecond: number;
  useTimeInterval: string;
  prepareTimeInterval: string;
  cleanupTimeInterval: string;
  prepareStartTime: string | null;
  performanceStartTime: string | null;
  performanceEndTime: string | null;
  cleanupEndTime: string | null;
  createdAt: string;
  updatedAt: string;
};

// APIレスポンス型定義
type ApiResponse<T> = {
  data: T[];
  // 必要に応じて他のフィールドを追加
};

// フォームデータの取得用フック
export const useStageFormData = () => {
  const {
    data: fesDateResponse,
    error: fesDateError,
    isLoading: fesDateLoading,
  } = useAuthenticatedGet<ApiResponse<FesDate>>(API_ENDPOINTS.FES_DATES);

  const {
    data: sunnyStagesResponse,
    error: sunnyStagesError,
    isLoading: sunnyStagesLoading,
  } = useAuthenticatedGet<ApiResponse<Stage>>(API_ENDPOINTS.SUNNY_STAGES);

  const {
    data: rainyStagesResponse,
    error: rainyStagesError,
    isLoading: rainyStagesLoading,
  } = useAuthenticatedGet<ApiResponse<Stage>>(API_ENDPOINTS.RAINY_STAGES);

  const isLoading = fesDateLoading || sunnyStagesLoading || rainyStagesLoading;
  const hasError = !!(fesDateError || sunnyStagesError || rainyStagesError);

  return {
    fesDateData: fesDateResponse?.data || [],
    sunnyStagesData: sunnyStagesResponse?.data || [],
    rainyStagesData: rainyStagesResponse?.data || [],
    isLoading,
    hasError,
  };
};

// 既存のステージ申請を取得するフック
export const useGetStageOrders = (groupId: number | null) => {
  const endpoint = groupId
    ? `${API_ENDPOINTS.STAGE_ORDERS}?group_id=${groupId}`
    : null;

  const { data, error, isLoading } = useAuthenticatedGet<{
    data: StageOrderResponse[];
  }>(endpoint);

  const filteredOrders =
    data?.data?.filter((order) => order.groupId === groupId) || [];

  const sunnyOrder = filteredOrders.find((order) => order.isSunny);
  const rainyOrder = filteredOrders.find((order) => !order.isSunny);

  return {
    sunnyOrder,
    rainyOrder,
    isLoading,
    hasError: !!error,
    hasExisting: filteredOrders.length > 0,
  };
};

// ステージ申請送信用フック
export const useMutateStageOrders = () => {
  // 晴れ・雨の2件を同時に送る。SWR の trigger は同時に呼ぶと先に始めた呼び出しの
  // 失敗を握りつぶすため、フックを通さず Fetcher を直接呼ぶ
  const { data: session } = useSession();

  const submitStageOrder = async (
    sunnyOrderData: StageOrderData,
    rainyOrderData: StageOrderData,
    existingSunnyOrder?: StageOrderResponse,
    existingRainyOrder?: StageOrderResponse
  ) => {
    try {
      if (!session) throw new Error('User is not authenticated');

      const formatOrderData = (data: StageOrderData): StageOrderData => ({
        ...data,
        use_time_interval: addMinutes(data.use_time_interval),
        prepare_time_interval: addMinutes(data.prepare_time_interval),
        cleanup_time_interval: addMinutes(data.cleanup_time_interval),
      });

      const formattedSunnyData = formatOrderData(sunnyOrderData);
      const formattedRainyData = formatOrderData(rainyOrderData);

      const sendOrder = (
        data: StageOrderData,
        existingOrder?: StageOrderResponse
      ) =>
        existingOrder
          ? authenticatedPutFetcher(
              [`${API_ENDPOINTS.STAGE_ORDERS}/${existingOrder.id}`, session],
              { arg: { body: data } }
            )
          : authenticatedPostFetcher([API_ENDPOINTS.STAGE_ORDERS, session], {
              arg: { body: data },
            });

      // 片方が失敗しても、もう片方の応答を待ってから結果を返す
      // （先に返すと送信中の状態が外れ、待っている側を二重に送れてしまう）
      const results = await Promise.allSettled([
        sendOrder(formattedSunnyData, existingSunnyOrder),
        sendOrder(formattedRainyData, existingRainyOrder),
      ]);
      const rejectedResult = results.find((r) => r.status === 'rejected') as
        | PromiseRejectedResult
        | undefined;
      if (rejectedResult) {
        throw rejectedResult.reason;
      }
      return { success: true };
    } catch (error) {
      console.error('ステージ申請エラー:', error);
      return { success: false, error };
    }
  };

  return { submitStageOrder };
};
