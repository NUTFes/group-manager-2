// 期待値の根拠: origin/gm3/develop (b5a31ef26) の各フォームonSubmitとlegacy*Fetcher。
// APIフックをmockせず、実際のconsumerからHTTP送信と成功/失敗の通知まで確認する。
import { act, waitFor } from '@testing-library/react';
import { toast } from 'react-toastify';
import { beforeEach, expect, test, vi } from 'vitest';
import { useGroupFormHooks } from '@/components/Applications/Group/GroupForm/hooks';
import { usePublicRelationsFormHooks } from '@/components/Applications/PublicRelations/PublicRelationsForm/hooks';
import { useStageOptionFormHooks } from '@/components/Applications/StageOptions/StageOptionForm/hooks';
import { useViceRepresentativeFormHook } from '@/components/Applications/ViceRepresentative/ViceRepresentativeForm/hook';
import {
  expectAuth,
  fetchMock,
  json,
  renderApiHook,
  requests,
} from './fixtures';

vi.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ja' } }),
}));
vi.mock('react-toastify', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
beforeEach(() => {
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
const group = {
  name: '団体 & + 日本語',
  projectName: '企画?=演目',
  activity: '展示',
  userId: 7,
  groupCategoryId: 1,
  fesYearId: 1,
  committee: 0,
  isInternational: false,
  isExternal: true,
};
const option = {
  groupId: 20,
  ownEquipment: true,
  bgm: false,
  cameraPermission: false,
  loudSound: true,
};
const publicRelation = {
  id: 11,
  groupId: 20,
  blurb: '旧紹介',
  pictureName: 'square.png',
  picturePath: 'https://example.test/old.png',
  isAnnouncementRequested: true,
  createdAt: '',
  updatedAt: '',
};

test.each([false, true])(
  '団体フォーム: 全項目のqueryと更新後の通知・再取得（更新=%s）',
  async (update) => {
    fetchMock.mockResolvedValue(json({ data: { id: 11 } }));
    const refreshed = [vi.fn(), vi.fn(), vi.fn()];
    const existing = update
      ? { ...group, id: 11, committee: false, createdAt: '', updatedAt: '' }
      : undefined;
    const { result } = renderApiHook(() =>
      useGroupFormHooks(existing, 7, refreshed[0], refreshed[1], refreshed[2])
    );
    await act(async () => {
      await expect(result.current.onSubmit(group)).resolves.toBe(true);
    });
    expect(requests()).toHaveLength(1);
    const request = requests()[0];
    const url = new URL(request.url, 'http://api.test');
    expect([request.method, url.pathname, request.body]).toEqual([
      update ? 'PATCH' : 'POST',
      update ? '/groups/11' : '/groups',
      undefined,
    ]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      name: group.name,
      project_name: group.projectName,
      activity: group.activity,
      user_id: '7',
      group_category_id: '1',
      fes_year_id: '1',
      committee: '0',
      is_international: 'false',
      is_external: 'true',
    });
    expect(refreshed.map((fn) => fn.mock.calls.length)).toEqual(
      update ? [1, 0, 0] : [1, 1, 1]
    );
    expect(toast.success).toHaveBeenCalledWith(
      update ? 'form.messages.updateSuccess' : 'form.messages.registerSuccess'
    );
    expectAuth();
  }
);

test.each([false, true])(
  'ステージオプション: falseを落とさず送信し成功を通知する（更新=%s）',
  async (update) => {
    fetchMock.mockResolvedValue(json({ data: { id: 11 } }));
    const { result } = renderApiHook(() =>
      useStageOptionFormHooks(
        update
          ? { ...option, id: 11, created_at: '', updated_at: '' }
          : undefined,
        20
      )
    );
    await act(async () => {
      await expect(result.current.onSubmit(option)).resolves.toBe(true);
    });
    const request = requests()[0];
    const url = new URL(request.url, 'http://api.test');
    expect([request.method, url.pathname, request.body]).toEqual([
      update ? 'PATCH' : 'POST',
      update ? '/stage_common_options/11' : '/stage_common_options',
      undefined,
    ]);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      group_id: '20',
      own_equipment: 'true',
      bgm: 'false',
      camera_permission: 'false',
      loud_sound: 'true',
    });
    expect(toast.success).toHaveBeenCalledWith(
      'applications.stageOptions.messages.submitSuccess'
    );
    expectAuth();
  }
);

test('広報: 画像未選択の更新は既存画像を保持し、falseと日本語をqueryへ送る', async () => {
  fetchMock.mockImplementation(async () =>
    json({ status: { code: 200 }, data: publicRelation })
  );
  const { result } = renderApiHook(() =>
    usePublicRelationsFormHooks(20, publicRelation)
  );
  await waitFor(() => expect(result.current.isFetching).toBe(false));
  await act(async () => {
    await expect(
      result.current.onSubmit({ prText: '新紹介 & +', announce: 'no' })
    ).resolves.toBe(true);
  });
  const writes = requests().filter(({ method }) => method !== 'GET');
  expect(writes).toHaveLength(1);
  const url = new URL(writes[0].url, 'http://api.test');
  expect([writes[0].method, url.pathname, writes[0].body]).toEqual([
    'PATCH',
    '/public_relations/11',
    undefined,
  ]);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    group_id: '20',
    blurb: '新紹介 & +',
    picture_name: 'square.png',
    picture_path: publicRelation.picturePath,
    is_announcement_requested: 'false',
  });
  expect(toast.success).toHaveBeenCalledWith(
    'applications.publicRelations.messages.submitSuccess'
  );
  expectAuth();
});

test.each([false, true])(
  '広報: 画像アップロード完了後のURL・ファイル名を保存する（更新=%s）',
  async (update) => {
    vi.stubEnv('NEXT_PUBLIC_IMGUR_CLIENT_ID', 'test-imgur-client');
    const image = new File(['image-bytes'], 'new-square.png', {
      type: 'image/png',
    });
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === 'https://api.imgur.com/3/image') {
        expect(init?.headers).toEqual({
          Authorization: 'Client-ID test-imgur-client',
          'Content-Type': 'application/json',
        });
        expect(JSON.parse(String(init?.body))).toEqual({
          image: btoa('image-bytes'),
        });
        return json({ data: { link: 'https://i.imgur.com/test.png' } });
      }
      return json({
        status: { code: 200 },
        data: update ? publicRelation : null,
      });
    });
    try {
      const { result } = renderApiHook(() =>
        usePublicRelationsFormHooks(20, update ? publicRelation : null)
      );
      await waitFor(() => expect(result.current.isFetching).toBe(false));
      await act(async () => {
        await expect(
          result.current.onSubmit({ prText: '紹介', announce: 'yes', image })
        ).resolves.toBe(true);
      });
      const writes = requests().filter(({ method }) => method !== 'GET');
      expect(writes).toHaveLength(2);
      expect(writes[0].url).toBe('https://api.imgur.com/3/image');
      const url = new URL(writes[1].url, 'http://api.test');
      expect([writes[1].method, url.pathname, writes[1].body]).toEqual([
        update ? 'PATCH' : 'POST',
        update ? '/public_relations/11' : '/public_relations',
        undefined,
      ]);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        group_id: '20',
        blurb: '紹介',
        picture_name: image.name,
        picture_path: 'https://i.imgur.com/test.png',
        is_announcement_requested: 'true',
      });
    } finally {
      vi.unstubAllEnvs();
    }
  }
);

test.each(['group', 'option', 'publicRelation'] as const)(
  '%s: HTTP失敗時は成功通知・後続処理をしない',
  async (kind) => {
    const refreshed = vi.fn();
    fetchMock.mockImplementation(async (_input, init) =>
      init?.method === 'GET'
        ? json({ status: { code: 200 }, data: publicRelation })
        : json({ message: 'invalid' }, 422)
    );
    const { result } = renderApiHook(() => {
      const g = useGroupFormHooks(
        undefined,
        7,
        refreshed,
        refreshed,
        refreshed
      );
      const o = useStageOptionFormHooks(undefined, 20);
      const p = usePublicRelationsFormHooks(20, publicRelation);
      return {
        submit: () =>
          kind === 'group'
            ? g.onSubmit(group)
            : kind === 'option'
              ? o.onSubmit(option)
              : p.onSubmit({ prText: '変更', announce: 'no' }),
      };
    });
    await act(async () => {
      await expect(result.current.submit()).resolves.toBe(false);
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
    expect(refreshed).not.toHaveBeenCalled();
  }
);

test('副代表: 既存副代表はPATCHし、完了通知と呼出元の成功処理を各1回実行する', async () => {
  const rep = {
    id: 19,
    groupId: 20,
    name: '副代表',
    studentId: 12345678,
    gradeId: 1,
    departmentId: 1,
    email: 'rep@example.test',
    tel: '09012345678',
    createdAt: '',
    updatedAt: '',
  };
  const success = vi.fn();
  const refreshed = vi.fn();
  fetchMock.mockImplementation(async (_input, init) =>
    init?.method === 'GET'
      ? json({ status: { code: 200 }, data: [] })
      : json({ data: rep })
  );
  const { result } = renderApiHook(() =>
    useViceRepresentativeFormHook(rep, 20, refreshed, vi.fn())
  );
  await act(async () => {
    result.current.setIsIndividualById(2);
    result.current.setValue('name', '更新副代表');
  });
  await act(async () => {
    await result.current.onSubmit(success)();
  });
  const writes = requests().filter(({ method }) => method !== 'GET');
  expect(writes).toHaveLength(1);
  const url = new URL(writes[0].url, 'http://api.test');
  expect([writes[0].method, url.pathname, writes[0].body]).toEqual([
    'PATCH',
    '/sub_reps/19',
    undefined,
  ]);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    group_id: '20',
    name: '更新副代表',
    student_id: '12345678',
    grade_id: '1',
    department_id: '1',
    email: rep.email,
    tel: rep.tel,
  });
  expect(refreshed).toHaveBeenCalledOnce();
  expect(success).toHaveBeenCalledOnce();
  expect(toast.success).toHaveBeenCalledWith(
    'applications.viceRepresentative.messages.submitSuccess'
  );
});

test.each(['missing-client', 'http-error'] as const)(
  '広報: %s の画像失敗時にRailsへ保存しない',
  async (failure) => {
    vi.stubEnv(
      'NEXT_PUBLIC_IMGUR_CLIENT_ID',
      failure === 'missing-client' ? '' : 'test-imgur-client'
    );
    fetchMock.mockImplementation(async (input) =>
      String(input) === 'https://api.imgur.com/3/image'
        ? json({}, 500)
        : json({ status: { code: 200 }, data: null })
    );
    try {
      const { result } = renderApiHook(() => usePublicRelationsFormHooks(20));
      await waitFor(() => expect(result.current.isFetching).toBe(false));
      await act(async () => {
        await expect(
          result.current.onSubmit({
            prText: '紹介',
            announce: 'no',
            image: new File(['image'], 'square.png', { type: 'image/png' }),
          })
        ).resolves.toBe(false);
      });
      expect(
        requests().filter(
          ({ method, url }) =>
            method !== 'GET' && !url.startsWith('https://api.imgur.com/')
        )
      ).toEqual([]);
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith(
        'applications.publicRelations.messages.submitFailed'
      );
    } finally {
      vi.unstubAllEnvs();
    }
  }
);
