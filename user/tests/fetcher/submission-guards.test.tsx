import { act, waitFor } from '@testing-library/react';
import { toast } from 'react-toastify';
import { expect, test, vi } from 'vitest';
import { useEmployeesApplicationHooks } from '@/components/Applications/Employees/hooks';
import { useFireEquipmentHooks } from '@/components/Applications/FireEquipment/hooks';
import { useRentItemsFormHooks } from '@/components/Applications/MultiItemForms/RentItems/hooks/useRentItemsFormHooks';
import { usePowerApplication } from '@/components/Applications/Power/hooks/usePowerApplication';
import { usePurchaseListsForm } from '@/components/Applications/PurchaseLists/hooks';
import { useStageFormHooks } from '@/components/Applications/Stage/hooks/useStageFormHooks';
import { useVenueApplicationFormHooks } from '@/components/Applications/VenueApplication/VenueApplicationForm/hooks';
import { useViceRepresentativeFormHook } from '@/components/Applications/ViceRepresentative/ViceRepresentativeForm/hook';
import { useSubmitGuard } from '@/hooks/useSubmitGuard';
import {
  deferred,
  fetchMock,
  json,
  noContent,
  renderApiHook,
  requests,
} from './fixtures';

vi.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ja' } }),
}));
vi.mock('react-toastify', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const groupId = 20;
const fakeEvent = {
  preventDefault: vi.fn(),
  persist: vi.fn(),
} as unknown as React.FormEvent;
const reply = (data: unknown = []) => json({ data, status: { code: 200 } });
const device = {
  productName: '照明',
  maxPower: 90,
  manufacturer: 'メーカー',
  model: 'X',
  url: '',
};
const purchaseItem = {
  foodProductId: 10,
  shopId: 1,
  items: '小麦粉',
  isFresh: false,
  purchaseDate: '2026-10-01',
  fesDateId: 1,
  url: '',
  remark: '',
};
const place = { groupId, first: 1, second: 2, third: 3, remark: '' };
const viceRep = {
  groupId,
  name: '副代表',
  studentId: 12345678,
  gradeId: 1,
  departmentId: 1,
  email: 'rep@example.test',
  tel: '09012345678',
};

type Flow = { busy: boolean; submit: () => unknown; ready?: boolean };
const scenarios: {
  label: string;
  url: string;
  method: string;
  useFlow: () => Flow;
}[] = [
  {
    label: '物品・申請する',
    url: '/rental_orders',
    method: 'POST',
    useFlow: () => {
      const hook = useRentItemsFormHooks(groupId, 'unapproved');
      return {
        busy: hook.isSubmitting,
        ready: !hook.isLoading,
        submit: () => {
          hook.form.setValue('hasItems', true);
          hook.form.setValue('items', [{ itemId: '1', count: 2 }]);
          return hook.handleFormSubmit(fakeEvent);
        },
      };
    },
  },
  {
    label: '物品・申請しない',
    url: '/un_registered_groups',
    method: 'POST',
    useFlow: () => {
      const hook = useRentItemsFormHooks(groupId, 'unapproved');
      return {
        busy: hook.isSubmitting,
        ready: !hook.isLoading,
        submit: hook.registerNoItems,
      };
    },
  },
  ...[true, false].map((apply) => ({
    label: '電力・' + (apply ? '申請する' : '申請しない'),
    url: '/power_orders/submit',
    method: 'PUT',
    useFlow: () => {
      const hook = usePowerApplication(groupId);
      return {
        busy: hook.isSubmitting,
        ready: !hook.isLoading,
        submit: apply
          ? () => hook.handleFormSubmit({ devices: [device] })
          : hook.handleApplyNegative,
      };
    },
  })),
  {
    label: '火気・使用しない',
    url: '/fire_equipment_orders/submit',
    method: 'PUT',
    useFlow: () => {
      const hook = useFireEquipmentHooks(groupId);
      return {
        busy: hook.isApplyingNegative,
        ready: !hook.isLoading,
        submit: hook.handleApplyNegative,
      };
    },
  },
  {
    label: '従業員・申請する',
    url: '/employees',
    method: 'POST',
    useFlow: () => {
      const hook = useEmployeesApplicationHooks(
        groupId,
        false,
        undefined,
        'unapproved'
      );
      return {
        busy: hook.isSubmitting,
        submit: () => {
          hook.form.setValue('needApplication', 'yes');
          hook.form.setValue('employees', [
            { name: '担当', studentId: '12345678' },
          ]);
          return hook.handleSubmit();
        },
      };
    },
  },
  {
    label: '従業員・申請しない',
    url: '/un_registered_groups',
    method: 'POST',
    useFlow: () => {
      const hook = useEmployeesApplicationHooks(
        groupId,
        false,
        undefined,
        'unapproved'
      );
      return { busy: hook.isSubmitting, submit: hook.handleNoApplicationClick };
    },
  },
  ...[
    ['会場・新規登録', '/place_orders', 'POST', undefined],
    [
      '会場・更新',
      '/place_orders/11',
      'PATCH',
      { ...place, id: 11, group_id: groupId, created_at: '', updated_at: '' },
    ],
  ].map(([label, url, method, existing]) => ({
    label: String(label),
    url: String(url),
    method: String(method),
    useFlow: () => {
      const hook = useVenueApplicationFormHooks(
        groupId,
        vi.fn(),
        typeof existing === 'object' ? existing : undefined
      );
      return { busy: hook.isSubmitting, submit: () => hook.onSubmit(place) };
    },
  })),
  ...[
    {
      label: '購入品・単件登録',
      url: '/purchase_lists',
      method: 'POST',
      items: [purchaseItem],
    },
    {
      label: '購入品・単件更新',
      url: '/purchase_lists/11',
      method: 'PATCH',
      items: [{ ...purchaseItem, id: 11 }],
    },
    {
      label: '購入品・一括登録',
      url: '/purchase_lists/upsert',
      method: 'POST',
      items: [purchaseItem, { ...purchaseItem, items: '砂糖' }],
    },
  ].map(({ label, url, method, items }) => ({
    label,
    url,
    method,
    useFlow: () => {
      const hook = usePurchaseListsForm(groupId, items, vi.fn(), 'unapproved');
      return { busy: hook.isSubmitting, submit: () => hook.triggerSubmit() };
    },
  })),
  ...[true, false].map((individual) => ({
    label: '副代表・' + (individual ? '一人参加' : '副代表登録'),
    url: individual ? '/un_registered_groups' : '/sub_reps',
    method: 'POST',
    useFlow: () => {
      const existing = individual
        ? { ...viceRep, id: 19, createdAt: '', updatedAt: '' }
        : undefined;
      const hook = useViceRepresentativeFormHook(
        existing,
        groupId,
        vi.fn(),
        vi.fn()
      );
      return {
        busy: hook.isSubmitting,
        submit: () => {
          if (!individual) {
            hook.setValue('name', viceRep.name);
            hook.setValue('studentId', viceRep.studentId);
            hook.setValue('gradeId', viceRep.gradeId);
            hook.setValue('departmentId', viceRep.departmentId);
            hook.setValue('email', viceRep.email);
            hook.setValue('tel', viceRep.tel);
          }
          return hook.onSubmit(vi.fn())();
        },
        selectIndividual: () => hook.setIsIndividualById(individual ? 1 : 2),
      };
    },
  })),
];

test.each(scenarios)(
  '$label は応答待ちの連続送信を1回に制限する',
  async ({ useFlow, url, method, label }) => {
    const response = deferred<Response>();
    const target = () =>
      requests().filter(
        (request) =>
          request.url.split('?')[0] === url && request.method === method
      );
    fetchMock.mockImplementation(async (input, options) => {
      const path = new URL(String(input)).pathname;
      if (path === url && options?.method === method) return response.promise;
      if (path === '/health_center_submission_statuses')
        return reply({ submissions: [] });
      if (options?.method === 'GET') return reply();
      return noContent();
    });
    const { result } = renderApiHook(useFlow);
    await waitFor(() => expect(result.current.ready).not.toBe(false));
    const flow = result.current as Flow & { selectIndividual?: () => void };
    if (flow.selectIndividual) act(() => flow.selectIndividual?.());
    let submissions: unknown[] = [];
    await act(async () => {
      const submit = result.current.submit;
      submissions = [submit(), submit()];
    });
    await waitFor(() => expect(target()).toHaveLength(1), { timeout: 1500 });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      response.resolve(reply({ id: 11 }));
      await Promise.all(submissions);
    });
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(target()).toHaveLength(1);
    if (label === '副代表・一人参加') {
      expect(requests().filter(({ method }) => method === 'DELETE')).toEqual([
        { url: '/sub_reps/19', method: 'DELETE', body: undefined },
      ]);
    }
  }
);

test('ステージは晴れが失敗しても雨の応答まで再送できず、成功とは表示しない', async () => {
  const response = deferred<Response>();
  fetchMock.mockImplementation(async (input, options) => {
    const path = new URL(String(input)).pathname;
    if (options?.method === 'POST' && path === '/stage_orders') {
      return JSON.parse(String(options.body)).is_sunny
        ? json({}, 422)
        : response.promise;
    }
    return reply();
  });
  vi.mocked(toast.success).mockClear();
  const { result } = renderApiHook(() => useStageFormHooks(groupId));
  await waitFor(() => expect(result.current.isLoadingAll).toBe(false));
  act(() => {
    result.current.updateField('date', '1');
    result.current.updateField('sunnyFirstChoice', '1');
    result.current.updateField('sunnySecondChoice', '2');
    result.current.updateField('rainyFirstChoice', '3');
    result.current.updateField('rainySecondChoice', '4');
    result.current.updateField('prepTime', '5');
    result.current.updateField('performTime', '10');
    result.current.updateField('cleanupTime', '5');
  });
  let submits: Promise<void>[] = [];
  await act(async () => {
    const submit = result.current.onSubmit;
    submits = [submit(), submit()];
  });
  const stageRequests = () =>
    requests().filter(({ method }) => method === 'POST');
  await waitFor(() => expect(stageRequests()).toHaveLength(2));
  expect(stageRequests().map(({ body }) => body.is_sunny)).toEqual([
    true,
    false,
  ]);
  expect(result.current.isSubmitting).toBe(true);
  expect(result.current.submitError).toBe('');
  await act(async () => {
    response.resolve(reply());
    await Promise.all(submits);
  });
  expect(result.current.isSubmitting).toBe(false);
  expect(result.current.submitError).toBe(
    'applications.stage.messages.submitError'
  );
  expect(result.current.isSubmitted).toBe(false);
  expect(toast.success).not.toHaveBeenCalled();
  expect(stageRequests()).toHaveLength(2);
});

test('送信ガードは再描画前の連打を拒み、失敗後の再送を許可する', async () => {
  const pending = deferred<void>();
  const task = vi.fn(async () => {
    await pending.promise;
    throw new Error('failed');
  });
  const { result } = renderApiHook(useSubmitGuard);
  let first!: Promise<unknown>;
  await act(async () => {
    const submit = result.current.guard(task);
    first = submit();
    await expect(submit()).resolves.toBeUndefined();
  });
  expect(task).toHaveBeenCalledTimes(1);
  expect(result.current.isSubmitting).toBe(true);
  await act(async () => {
    pending.resolve();
    await expect(first).rejects.toThrow('failed');
  });
  expect(result.current.isSubmitting).toBe(false);
  await act(async () => {
    await expect(result.current.guard(async () => 'retried')()).resolves.toBe(
      'retried'
    );
  });
});

test('副代表: 一人参加の登録を204で解除し、入力した副代表を新規登録する', async () => {
  const success = vi.fn();
  fetchMock.mockImplementation(async (input, options) => {
    const path = new URL(String(input)).pathname;
    switch (options?.method) {
      case 'GET':
        return reply(
          path === '/un_registered_groups/group' ? [{ id: 31 }] : []
        );
      case 'DELETE':
        return noContent();
      case 'POST':
        return reply({ id: 41 });
      default:
        throw new Error('Unexpected request: ' + path);
    }
  });
  const { result } = renderApiHook(() =>
    useViceRepresentativeFormHook(undefined, groupId, vi.fn(), vi.fn())
  );
  await waitFor(() =>
    expect(requests()).toContainEqual({
      method: 'GET',
      url: '/un_registered_groups/group?group_id=20&order_type=2',
      body: undefined,
    })
  );
  await act(async () => {
    result.current.setIsIndividualById(2);
    result.current.setValue('name', viceRep.name);
    result.current.setValue('studentId', viceRep.studentId);
    result.current.setValue('gradeId', viceRep.gradeId);
    result.current.setValue('departmentId', viceRep.departmentId);
    result.current.setValue('email', viceRep.email);
    result.current.setValue('tel', viceRep.tel);
  });
  await act(async () => {
    await result.current.onSubmit(success)();
  });
  const writes = requests().filter(({ method }) => method !== 'GET');
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual({
    method: 'DELETE',
    url: '/un_registered_groups/31',
    body: undefined,
  });
  expect(writes[1]).toMatchObject({ method: 'POST', body: undefined });
  const url = new URL(writes[1].url, 'http://api.test');
  expect(url.pathname).toBe('/sub_reps');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    group_id: '20',
    name: viceRep.name,
    student_id: '12345678',
    grade_id: '1',
    department_id: '1',
    email: viceRep.email,
    tel: viceRep.tel,
  });
  expect(success).toHaveBeenCalledOnce();
});

// 各フォームの既存catch経路とfinally後の再送を確認する。
// 従業員「申請しない」は旧実装から登録結果success:falseを無視するため対象外（README参照）。
test.each(
  scenarios.filter(
    ({ label }) => !['従業員・申請しない', '副代表・一人参加'].includes(label)
  )
)(
  '$label はHTTPエラーを成功通知せず、入力を保持して再送できる',
  async ({ useFlow, url, method }) => {
    let failure = true;
    const writes = () =>
      requests().filter(
        (r) => r.url.split('?')[0] === url && r.method === method
      );
    fetchMock.mockImplementation(async (input, options) => {
      const path = new URL(String(input)).pathname;
      if (path === url && options?.method === method)
        return failure ? json({ message: 'invalid' }, 422) : reply({ id: 11 });
      if (path === '/health_center_submission_statuses')
        return reply({ submissions: [] });
      return options?.method === 'GET' ? reply() : noContent();
    });
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderApiHook(useFlow);
    await waitFor(() => expect(result.current.ready).not.toBe(false));
    const flow = result.current as Flow & { selectIndividual?: () => void };
    if (flow.selectIndividual) act(() => flow.selectIndividual?.());
    await act(async () => {
      await result.current.submit();
    });
    await waitFor(() => expect(writes()).toHaveLength(1));
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
    const original = writes()[0];
    failure = false;
    await act(async () => {
      await result.current.submit();
    });
    await waitFor(() => expect(writes()).toHaveLength(2));
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(writes()[1]).toEqual(original);
    expect(toast.success).toHaveBeenCalled();
  }
);

// この2経路は旧実装でもsuccess:falseを無視する。期待する仕様として固定しない。
test.fails.each(
  scenarios.filter(({ label }) =>
    ['従業員・申請しない', '副代表・一人参加'].includes(label)
  )
)(
  '既存不具合: $label の未登録POST失敗時に成功を表示してしまう',
  async ({ useFlow, url, method }) => {
    vi.mocked(toast.success).mockClear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockImplementation(async (input, options) => {
      const path = new URL(String(input)).pathname;
      if (path === url && options?.method === method) return json({}, 422);
      if (path === '/health_center_submission_statuses')
        return reply({ submissions: [] });
      return options?.method === 'GET' ? reply() : reply({ id: 19 });
    });
    const { result } = renderApiHook(useFlow);
    const flow = result.current as Flow & { selectIndividual?: () => void };
    if (flow.selectIndividual) act(() => flow.selectIndividual?.());
    await act(async () => {
      await result.current.submit();
    });
    expect(requests()).toContainEqual(expect.objectContaining({ method, url }));
    expect(toast.success).not.toHaveBeenCalled();
  }
);
