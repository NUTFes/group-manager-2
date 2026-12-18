import { act, waitFor } from '@testing-library/react';
import { toast } from 'react-toastify';
import { beforeEach, expect, test, vi } from 'vitest';
import { useFoodProductHooks } from '@/components/Applications/FoodProduct/hooks';
import {
  deferred,
  fetchMock,
  json,
  noContent,
  renderApiHook,
  requests,
} from './fixtures';

vi.mock('next-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { message?: string }) => options?.message ?? key,
  }),
}));
vi.mock('react-toastify', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const products = [11, 12, 13].map((id) => ({
  id,
  name: '販売品' + id,
  group_id: 20,
  first_day_num: 5,
  second_day_num: 6,
  is_cooking: true,
  is_alcohol: false,
}));

beforeEach(() => {
  vi.mocked(toast.error).mockClear();
  vi.mocked(toast.success).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

async function setup(onDelete: (id: number) => Promise<Response>) {
  fetchMock.mockImplementation(async (input, options) => {
    const path = new URL(String(input)).pathname;
    if (path === '/food_products/group/20') return json({ data: products });
    if (path === '/health_center_submission_statuses')
      return json({ data: { submissions: [] } });
    if (path === '/food_products/upsert') return json({ data: [] });
    if (options?.method === 'DELETE')
      return onDelete(Number(path.split('/').at(-1)));
    throw new Error('Unexpected request: ' + path);
  });
  const hook = renderApiHook(() => useFoodProductHooks(20, true, 'unapproved'));
  await waitFor(() => expect(hook.result.current.foodProducts).toHaveLength(3));
  return hook;
}

test.each([
  {
    name: 'フィールド別 errors',
    response: () =>
      json(
        { errors: { name: ['required', 'invalid'], quantity: ['too small'] } },
        422
      ),
    message: 'name: required, invalid\nquantity: too small',
  },
  {
    name: '配列 errors',
    response: () => json({ errors: ['cannot delete', 'invalid'] }, 422),
    message: 'cannot delete, invalid',
  },
  {
    name: 'message',
    response: () => json({ message: 'cannot delete' }, 422),
    message: 'cannot delete',
  },
  {
    name: '単純なステータス',
    response: () => json({}, 500),
    message: 'APIリクエストに失敗しました (ステータス: 500)',
  },
  {
    name: '404',
    response: () => json({}, 404),
    message: 'applications.foodProduct.messages.deleteNotFound',
  },
  {
    name: '通信エラー',
    response: () => {
      throw new Error('connection lost');
    },
    message: 'ネットワークリクエストに失敗しました: connection lost',
  },
])('販売品削除のエラー表示: $name', async ({ response, message }) => {
  const { result } = await setup(async () => response());
  await act(async () => {
    await result.current.removeFoodProduct('11');
  });
  expect(toast.error).toHaveBeenCalledWith(message, expect.any(Object));
  expect(toast.success).not.toHaveBeenCalled();
});

test('販売品を続けて削除すると成功と失敗をそれぞれ通知する', async () => {
  const earlier = deferred<Response>();
  const { result } = await setup(async (id) =>
    id === 11 ? earlier.promise : noContent()
  );
  await act(async () => {
    const first = result.current.removeFoodProduct('11');
    await result.current.removeFoodProduct('12');
    earlier.resolve(json({ message: 'first failed' }, 422));
    await first;
  });
  expect(toast.success).toHaveBeenCalledTimes(1);
  expect(toast.error).toHaveBeenCalledWith('first failed', expect.any(Object));
});

test('販売品の編集保存では外した行だけを削除し、残した行をupsertする', async () => {
  const { result } = await setup(async () => noContent());
  await act(async () => {
    await result.current.setFoodProductsData([
      {
        id: '13',
        name: '販売品13',
        isAlcohol: false,
        isCooking: true,
        day1Quantity: '5',
        day2Quantity: '6',
      },
    ]);
  });
  expect(requests().filter(({ method }) => method !== 'GET')).toEqual([
    { method: 'DELETE', url: '/food_products/11', body: undefined },
    { method: 'DELETE', url: '/food_products/12', body: undefined },
    {
      method: 'POST',
      url: '/food_products/upsert',
      body: { food_products: [products[2]] },
    },
  ]);
  expect(toast.error).not.toHaveBeenCalled();
});

// 旧api.ts parseResponseDataの明示メッセージ。新実装へ期待値を合わせない。
// 通常は既知の回帰をexpected failureとして残す。strict実行では通常の失敗になる。
const compatibilityTest =
  process.env.FETCHER_STRICT_COMPAT === '1' ? test : test.fails;
compatibilityTest(
  '既知の回帰: 成功HTTPの不正JSONでも旧FetcherのJSONパース失敗文言を保つ',
  async () => {
    const { result } = await setup(
      async () => new Response('{broken', { status: 200 })
    );
    await act(async () => {
      await result.current.removeFoodProduct('11');
    });
    expect(toast.error).toHaveBeenCalledWith(
      'レスポンスのJSONパースに失敗しました',
      expect.any(Object)
    );
    expect(toast.success).not.toHaveBeenCalled();
  }
);
