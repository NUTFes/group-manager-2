import { authenticatedGetFetcher, unauthenticatedGetFetcher } from '@/api/api';
import { useDeleteFoodProduct } from '@/api/foodProductApi';
import { useCreateGroups, useUpdateGroups } from '@/api/groupApi';
import {
  useCreatePublicRelation,
  useUpdatePublicRelation,
} from '@/api/publicRelationsApi';
import {
  useCreateStageOptions,
  useUpdateStageOptions,
} from '@/api/stageOptionApi';
import {
  useCreateViceRepresentative,
  useDeleteViceRepresentative,
  useUpdateViceRepresentative,
} from '@/api/viceRepresentativesApi';
import { act } from '@testing-library/react';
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
  session,
} from './fixtures';

const queryArgs = { query: { groupId: 20 } };
const mutations = [
  ['団体: 作成', () => useCreateGroups(), 'POST', '/groups'],
  ['団体: 更新', () => useUpdateGroups(11), 'PATCH', '/groups/11'],
  ['広報: 作成', () => useCreatePublicRelation(), 'POST', '/public_relations'],
  [
    '広報: 更新',
    () => useUpdatePublicRelation(11),
    'PATCH',
    '/public_relations/11',
  ],
  [
    'ステージオプション: 作成',
    () => useCreateStageOptions(),
    'POST',
    '/stage_common_options',
  ],
  [
    'ステージオプション: 更新',
    () => useUpdateStageOptions(11),
    'PATCH',
    '/stage_common_options/11',
  ],
  ['副代表: 作成', () => useCreateViceRepresentative(), 'POST', '/sub_reps'],
  [
    '副代表: 更新',
    () => useUpdateViceRepresentative(11),
    'PATCH',
    '/sub_reps/11',
  ],
  [
    '副代表: 削除',
    () => useDeleteViceRepresentative(11),
    'DELETE',
    '/sub_reps/11',
  ],
] as const;

test.each(mutations)(
  '%s の送信契約とAPIエラー',
  async (_label, useMutation, method, url) => {
    fetchMock
      .mockResolvedValueOnce(json({ nested_data: [{ project_name: '演目' }] }))
      .mockResolvedValueOnce(json({ errors: { name: ['required'] } }, 422));
    const { result } = renderApiHook(useMutation);
    const args = method === 'DELETE' ? {} : queryArgs;
    await act(async () => {
      await expect(result.current.trigger(args)).resolves.toEqual({
        nestedData: [{ projectName: '演目' }],
      });
      await expect(result.current.trigger(args)).rejects.toMatchObject({
        status: 422,
        info: { errors: { name: ['required'] } },
      });
    });
    const expected = {
      url: method === 'DELETE' ? url : url + '?group_id=20',
      method,
      body: undefined,
    };
    expect(requests()).toEqual([expected, expected]);
    expectAuth();
  }
);

test.each(mutations)(
  '%s はセッションなしで送信しない',
  async (_label, useMutation) => {
    vi.mocked(useSession).mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: vi.fn(),
    });
    const { result } = renderApiHook(useMutation);
    await expect(result.current.trigger(queryArgs)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  }
);

test('共通Fetcherは空の204を成功として扱い、壊れたJSONは成功にしない', async () => {
  fetchMock
    .mockResolvedValueOnce(noContent())
    .mockResolvedValueOnce(new Response('{broken'));
  await expect(
    authenticatedGetFetcher(['/empty', session])
  ).resolves.toBeUndefined();
  await expect(unauthenticatedGetFetcher('/invalid')).rejects.toBeInstanceOf(
    SyntaxError
  );
  expect(fetchMock.mock.calls[1][1]?.headers).toEqual({
    'Content-Type': 'application/json',
  });
});

test('販売品の並列削除で先行リクエストの失敗を後続成功で消さない', async () => {
  const first = deferred<Response>();
  fetchMock
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(noContent());
  const { result } = renderApiHook(useDeleteFoodProduct);
  const earlier = result.current(11);
  const rejected = expect(earlier).rejects.toMatchObject({ status: 422 });
  await expect(result.current(12)).resolves.toBeUndefined();
  first.resolve(json({ message: 'cannot delete' }, 422));
  await rejected;
  expect(requests()).toEqual([
    { method: 'DELETE', url: '/food_products/11', body: undefined },
    { method: 'DELETE', url: '/food_products/12', body: undefined },
  ]);
  expectAuth();
});

test.each(mutations)(
  '%s の通信エラーを成功として扱わない',
  async (_label, useMutation) => {
    fetchMock.mockRejectedValue(new TypeError('connection lost'));
    const { result } = renderApiHook(useMutation);
    await act(async () => {
      await expect(result.current.trigger(queryArgs)).rejects.toThrow(
        'connection lost'
      );
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  }
);
