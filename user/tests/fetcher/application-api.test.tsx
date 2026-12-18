import {
  FireEquipmentFuel,
  useFireEquipmentMutations,
} from '@/api/fireEquipmentApi';
import { useDeleteFoodProduct } from '@/api/foodProductApi';
import { useMutatePowerOrders } from '@/api/powerApi';
import {
  useCheckUnRegisteredGroup,
  useMutateRentalOrders,
  useRegisterUnRegisteredGroup,
} from '@/api/rentItemsApi';
import type { RentalOrder } from '@/api/rentItemsApi';
import { useMutateStageOrders } from '@/api/stageApi';
import type { StageOrderResponse } from '@/api/stageApi';
import {
  useGetUnregisteredGroup,
  useMutateUnregisteredGroup,
} from '@/api/unRegisteredGroupApi';
import { act, waitFor } from '@testing-library/react';
import { useSession } from 'next-auth/react';
import { expect, test, vi } from 'vitest';
import {
  deferred,
  expectAuth,
  fetchMock,
  json,
  noContent,
  renderApiHook,
  requests,
} from './fixtures';

const groupId = 20;
const stageOrder = {
  group_id: groupId,
  fes_date_id: 1,
  is_sunny: true,
  stage_first: 4,
  stage_second: 0,
  use_time_interval: '15',
  prepare_time_interval: '5分',
  cleanup_time_interval: '5',
};
const sunny = {
  ...stageOrder,
  use_time_interval: '15分',
  cleanup_time_interval: '5分',
};
const rainy = { ...sunny, is_sunny: false, stage_first: 5 };
const inputRainy = { ...stageOrder, is_sunny: false, stage_first: 5 };

test.each([false, true])(
  'ステージ: 晴れ・雨を各1件送信する（更新=%s）',
  async (update) => {
    fetchMock.mockImplementation(async () => json({}));
    const { result } = renderApiHook(useMutateStageOrders);
    const existing = (id: number) =>
      update ? ({ id } as StageOrderResponse) : undefined;
    await expect(
      result.current.submitStageOrder(
        stageOrder,
        inputRainy,
        existing(31),
        existing(32)
      )
    ).resolves.toEqual({ success: true });
    expect(requests()).toEqual(
      [sunny, rainy].map((body, index) => ({
        method: update ? 'PUT' : 'POST',
        url: update ? '/stage_orders/' + (31 + index) : '/stage_orders',
        body,
      }))
    );
    expectAuth();
  }
);

test.each([422, 500])(
  'ステージ: 晴れが %s でも雨の応答まで結果を返さない',
  async (status) => {
    const wait = deferred<Response>();
    const entered = deferred<void>();
    fetchMock
      .mockResolvedValueOnce(json({ message: 'failed' }, status))
      .mockImplementationOnce(() => {
        entered.resolve();
        return wait.promise;
      });
    const { result } = renderApiHook(useMutateStageOrders);
    const outcome = result.current.submitStageOrder(stageOrder, inputRainy);
    await entered.promise;
    expect(
      await Promise.race([
        outcome,
        new Promise((resolve) => setTimeout(() => resolve('pending'), 0)),
      ])
    ).toBe('pending');
    expect(requests().map(({ body }) => body.is_sunny)).toEqual([true, false]);
    wait.resolve(json({}));
    await expect(outcome).resolves.toMatchObject({
      success: false,
      error: { status },
    });
  }
);

const item = { group_id: groupId, rental_item_id: 7, num: 2 };
const rental = (id: number): RentalOrder => ({
  id,
  group_id: groupId,
  rentalItemId: 7,
  num: 1,
  created_at: '',
  updated_at: '',
});

test('物品: 追加・更新・余分な行の削除・一覧から複数削除', async () => {
  fetchMock.mockImplementation(async () => noContent());
  const { result } = renderApiHook(useMutateRentalOrders);
  await expect(
    result.current.submitRentalOrders(
      [item, { ...item, rental_item_id: 8 }],
      [rental(11)]
    )
  ).resolves.toEqual({ success: true });
  await expect(
    result.current.submitRentalOrders([item], [rental(11), rental(12)])
  ).resolves.toEqual({ success: true });
  await expect(result.current.deleteRentalOrders([13, 14])).resolves.toEqual({
    success: true,
  });
  expect(requests()).toEqual([
    { method: 'PATCH', url: '/rental_orders/11', body: item },
    {
      method: 'POST',
      url: '/rental_orders',
      body: { ...item, rental_item_id: 8 },
    },
    { method: 'PATCH', url: '/rental_orders/11', body: item },
    { method: 'DELETE', url: '/rental_orders/12', body: undefined },
    { method: 'DELETE', url: '/rental_orders/13', body: undefined },
    { method: 'DELETE', url: '/rental_orders/14', body: undefined },
  ]);
  expectAuth();
});

test('物品: PATCH失敗後も追加の応答を待つ', async () => {
  const added = deferred<Response>();
  fetchMock
    .mockResolvedValueOnce(json({}, 422))
    .mockReturnValueOnce(added.promise);
  const { result } = renderApiHook(useMutateRentalOrders);
  const outcome = result.current.submitRentalOrders([item, item], [rental(11)]);
  expect(requests().map(({ method }) => method)).toEqual(['PATCH', 'POST']);
  expect(
    await Promise.race([
      outcome,
      new Promise((resolve) => setTimeout(() => resolve('pending'), 0)),
    ])
  ).toBe('pending');
  added.resolve(noContent());
  await expect(outcome).resolves.toMatchObject({
    success: false,
    error: { status: 422 },
  });
});

test('物品の未登録グループ: 登録形式、GETの404、該当なしの削除', async () => {
  fetchMock
    .mockResolvedValueOnce(json({ data: { group_id: groupId } }))
    .mockResolvedValueOnce(json({}, 404))
    .mockResolvedValueOnce(json({}, 404));
  const { result } = renderApiHook(() => ({
    ...useRegisterUnRegisteredGroup(),
    ...useCheckUnRegisteredGroup(),
  }));
  await expect(
    result.current.registerUnRegisteredGroup({
      group_id: groupId,
      order_type: 0,
    })
  ).resolves.toMatchObject({ success: true });
  await expect(
    result.current.checkUnRegisteredGroup(groupId, 0)
  ).resolves.toEqual({ success: true, exists: false });
  await expect(
    result.current.deleteUnRegisteredGroup(groupId, 0)
  ).resolves.toEqual({ success: true, noData: true });
  expect(requests()).toEqual([
    {
      method: 'POST',
      url: '/un_registered_groups',
      body: { un_registered_group: { group_id: groupId, order_type: 0 } },
    },
    ...[1, 2].map(() => ({
      method: 'GET',
      url: '/un_registered_groups/group?group_id=20&order_type=0',
      body: undefined,
    })),
  ]);
  expectAuth();
});

test.each([false, true])(
  '物品の未登録の解除: 全件を送り、1件失敗しても残りを待つ（失敗=%s）',
  async (failure) => {
    const second = deferred<Response>();
    const entered = deferred<void>();
    fetchMock
      .mockResolvedValueOnce(json({ data: [{ id: 41 }, { id: 42 }] }))
      .mockResolvedValueOnce(failure ? json({}, 500) : noContent())
      .mockImplementationOnce(() => {
        entered.resolve();
        return second.promise;
      });
    const { result } = renderApiHook(useRegisterUnRegisteredGroup);
    const outcome = result.current.deleteUnRegisteredGroup(groupId, 0);
    await entered.promise;
    expect(
      requests()
        .slice(1)
        .map(({ method, url }) => [method, url])
    ).toEqual([
      ['DELETE', '/un_registered_groups/41'],
      ['DELETE', '/un_registered_groups/42'],
    ]);
    expect(
      await Promise.race([
        outcome,
        new Promise((resolve) => setTimeout(() => resolve('pending'), 0)),
      ])
    ).toBe('pending');
    second.resolve(noContent());
    await expect(outcome).resolves.toMatchObject({ success: !failure });
  }
);

test.each([1, 2, 3, 4])(
  '共通の未登録グループ: 種別 %s の登録と先頭1件だけの解除',
  async (orderType) => {
    fetchMock
      .mockResolvedValueOnce(json({ data: [{ id: 41 }, { id: 42 }] }))
      .mockResolvedValueOnce(noContent())
      .mockResolvedValueOnce(noContent());
    const { result } = renderApiHook(() => ({
      ...useGetUnregisteredGroup(groupId, orderType),
      ...useMutateUnregisteredGroup(orderType),
    }));
    await waitFor(() => expect(result.current.unregisteredData?.id).toBe(41));
    await act(async () => {
      await expect(
        result.current.registerUnregisteredGroup(groupId)
      ).resolves.toEqual({ success: true });
      await expect(
        result.current.deleteUnregisteredGroup(result.current.unregisteredData)
      ).resolves.toEqual({ success: true });
      await expect(
        result.current.deleteUnregisteredGroup(null)
      ).resolves.toEqual({ success: true, noData: true });
    });
    expect(requests()).toEqual([
      {
        method: 'GET',
        url: '/un_registered_groups/group?group_id=20&order_type=' + orderType,
        body: undefined,
      },
      {
        method: 'POST',
        url: '/un_registered_groups',
        body: { group_id: groupId, order_type: orderType },
      },
      { method: 'DELETE', url: '/un_registered_groups/41', body: undefined },
    ]);
    expectAuth();
  }
);

test.each([true, false])(
  '電力: 使用あり/なしの送信内容とHTTPエラー（use_power=%s）',
  async (usePower) => {
    fetchMock
      .mockResolvedValueOnce(noContent())
      .mockResolvedValueOnce(json({}, 422));
    const { result } = renderApiHook(useMutatePowerOrders);
    const devices = usePower
      ? [
          {
            id: 12,
            productName: '照明',
            maxPower: 90,
            manufacturer: 'メーカー',
            model: 'X',
            url: '',
          },
        ]
      : [];
    await act(async () => {
      await expect(
        result.current.submitPowerOrders(devices, groupId, usePower)
      ).resolves.toEqual({ success: true });
      await expect(
        result.current.submitPowerOrders(devices, groupId, usePower)
      ).resolves.toMatchObject({ success: false, error: { status: 422 } });
    });
    expect(requests()[0]).toEqual({
      url: '/power_orders/submit',
      method: 'PUT',
      body: {
        group_id: groupId,
        use_power: usePower,
        power_orders: usePower
          ? [
              {
                id: 12,
                group_id: groupId,
                item: '照明',
                power: 90,
                manufacturer: 'メーカー',
                model: 'X',
                item_url: '',
              },
            ]
          : [],
      },
    });
    expectAuth();
  }
);

test('火気: 新規と既存行のPUT、一覧で続けて削除した時の片側失敗', async () => {
  const earlier = deferred<Response>();
  fetchMock
    .mockResolvedValueOnce(json({}))
    .mockReturnValueOnce(earlier.promise)
    .mockResolvedValueOnce(noContent());
  const { result } = renderApiHook(useFireEquipmentMutations);
  const order = {
    name: 'コンロ',
    quantity: 2,
    fuel: FireEquipmentFuel.LP_GAS,
    usage: '加熱',
    is_takeaway: false,
    remark: '',
  };
  await expect(
    result.current.submitFireEquipmentOrders(
      [order, { ...order, id: 4 }],
      groupId
    )
  ).resolves.toEqual({ success: true });
  const first = result.current.submitFireEquipmentOrders(
    [{ ...order, id: 4 }],
    groupId
  );
  await expect(
    result.current.submitFireEquipmentOrders([], groupId)
  ).resolves.toEqual({ success: true });
  earlier.resolve(json({}, 422));
  await expect(first).resolves.toMatchObject({
    success: false,
    error: { status: 422 },
  });
  expect(requests()).toEqual(
    [[order, { ...order, id: 4 }], [{ ...order, id: 4 }], []].map((orders) => ({
      url: '/fire_equipment_orders/submit',
      method: 'PUT',
      body: { group_id: groupId, fire_equipment_orders: orders },
    }))
  );
  expectAuth();
});

test('ステージ: 雨が失敗しても晴れの応答を待ち、失敗を返す', async () => {
  const sunnyResponse = deferred<Response>();
  fetchMock
    .mockReturnValueOnce(sunnyResponse.promise)
    .mockResolvedValueOnce(json({}, 422));
  const { result } = renderApiHook(useMutateStageOrders);
  const outcome = result.current.submitStageOrder(stageOrder, inputRainy);
  expect(
    await Promise.race([
      outcome,
      new Promise((resolve) => setTimeout(() => resolve('pending'), 0)),
    ])
  ).toBe('pending');
  sunnyResponse.resolve(json({}));
  await expect(outcome).resolves.toMatchObject({
    success: false,
    error: { status: 422 },
  });
  expect(requests()).toHaveLength(2);
});

const unauthenticatedFlows = [
  [
    '電力',
    () => {
      const h = useMutatePowerOrders();
      return () => h.submitPowerOrders([], 20, false);
    },
  ],
  [
    '火気',
    () => {
      const h = useFireEquipmentMutations();
      return () => h.submitFireEquipmentOrders([], 20);
    },
  ],
  [
    'ステージ',
    () => {
      const h = useMutateStageOrders();
      return () => h.submitStageOrder(stageOrder, inputRainy);
    },
  ],
  [
    '物品の保存',
    () => {
      const h = useMutateRentalOrders();
      return () => h.submitRentalOrders([item]);
    },
  ],
  [
    '物品の削除',
    () => {
      const h = useMutateRentalOrders();
      return () => h.deleteRentalOrders([11]);
    },
  ],
  [
    '物品の申請しない',
    () => {
      const h = useRegisterUnRegisteredGroup();
      return () => h.registerUnRegisteredGroup({ group_id: 20, order_type: 0 });
    },
  ],
  [
    '共通の未登録',
    () => {
      const h = useMutateUnregisteredGroup(1);
      return () => h.registerUnregisteredGroup(20);
    },
  ],
] as const;
test.each(unauthenticatedFlows)(
  '%s はセッションなしでHTTP送信せず失敗を返す',
  async (_label, useFlow) => {
    vi.mocked(useSession).mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: vi.fn(),
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderApiHook(useFlow);
    await expect(result.current()).resolves.toMatchObject({ success: false });
    expect(fetchMock).not.toHaveBeenCalled();
  }
);
test('販売品の削除はセッションなしでHTTP送信しない', async () => {
  vi.mocked(useSession).mockReturnValue({
    data: null,
    status: 'unauthenticated',
    update: vi.fn(),
  });
  const { result } = renderApiHook(useDeleteFoodProduct);
  await expect(result.current(11)).rejects.toThrow('User is not authenticated');
  expect(fetchMock).not.toHaveBeenCalled();
});
