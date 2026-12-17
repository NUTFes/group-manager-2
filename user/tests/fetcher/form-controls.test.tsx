// 表示層の接続試験: hookの入力状態を制御し、実コンポーネントと実Buttonのdisabledを確認する。
// HTTPとguardの実動作はsubmission-guards.test.tsxで別に検証する。
import type { ReactNode } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, expect, test, vi } from 'vitest';
import Employees from '@/components/Applications/Employees/Employees';
import FireEquipment from '@/components/Applications/FireEquipment/FireEquipment';
import RentItemsForm from '@/components/Applications/MultiItemForms/RentItems/RentItemsForm/RentItemsForm';
import Power from '@/components/Applications/Power/Power';
import PurchaseLists from '@/components/Applications/PurchaseLists/PurchaseLists';
import StageForm from '@/components/Applications/Stage/StageForm/StageForm';
import VenueApplicationForm from '@/components/Applications/VenueApplication/VenueApplicationForm/VenueApplicationForm';
import ViceRepresentativeForm from '@/components/Applications/ViceRepresentative/ViceRepresentativeForm/ViceRepresentativeForm';
import { fetchMock, json } from './fixtures';

const view = vi.hoisted(() => ({ busy: false, affirmative: true }));
vi.mock('next-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'ja' } }),
}));
vi.mock('react-toastify', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/components/AccordionMenu/AccordionMenu', () => ({
  default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/hooks/useSubmitGuard', () => ({
  useSubmitGuard: () => ({ isSubmitting: view.busy, guard: <T,>(fn: T) => fn }),
}));
vi.mock('@/components/Applications/Stage/hooks', async (original) => {
  const actual =
    await original<typeof import('@/components/Applications/Stage/hooks')>();
  return {
    ...actual,
    useStageFormHooks: (
      ...args: Parameters<typeof actual.useStageFormHooks>
    ) => ({ ...actual.useStageFormHooks(...args), isValid: true }),
  };
});
vi.mock(
  '@/components/Applications/MultiItemForms/RentItems/hooks',
  async (original) => {
    const actual =
      await original<
        typeof import('@/components/Applications/MultiItemForms/RentItems/hooks')
      >();
    return {
      ...actual,
      useRentItemsFormHooks: (
        ...args: Parameters<typeof actual.useRentItemsFormHooks>
      ) => ({
        ...actual.useRentItemsFormHooks(...args),
        hasItems: view.affirmative,
        isValid: true,
        isEditMode: true,
      }),
    };
  }
);
vi.mock(
  '@/components/Applications/Power/hooks/usePowerApplication',
  async (original) => {
    const actual =
      await original<
        typeof import('@/components/Applications/Power/hooks/usePowerApplication')
      >();
    return {
      ...actual,
      usePowerApplication: (
        ...args: Parameters<typeof actual.usePowerApplication>
      ) => {
        const hook = actual.usePowerApplication(...args);
        return {
          ...hook,
          state: { ...hook.state, applyPower: view.affirmative ? 'yes' : 'no' },
          powerForm: { ...hook.powerForm, isValid: true },
        };
      },
    };
  }
);
vi.mock('@/components/Applications/FireEquipment/hooks', async (original) => {
  const actual =
    await original<
      typeof import('@/components/Applications/FireEquipment/hooks')
    >();
  return {
    ...actual,
    useFireEquipmentHooks: (
      ...args: Parameters<typeof actual.useFireEquipmentHooks>
    ) => {
      const hook = actual.useFireEquipmentHooks(...args);
      return { ...hook, state: { ...hook.state, applyFireEquipment: 'no' } };
    },
  };
});
vi.mock('@/components/Applications/Employees/hooks', async (original) => {
  const actual =
    await original<
      typeof import('@/components/Applications/Employees/hooks')
    >();
  return {
    ...actual,
    useEmployeesApplicationHooks: (
      ...args: Parameters<typeof actual.useEmployeesApplicationHooks>
    ) => {
      const hook = actual.useEmployeesApplicationHooks(...args);
      return {
        ...hook,
        form: { ...hook.form, watch: () => (view.affirmative ? 'yes' : 'no') },
        formState: {
          ...hook.formState,
          needApplication: view.affirmative ? 'yes' : 'no',
          isSubmitDisabled: false,
        },
      };
    },
  };
});
vi.mock('@/components/Applications/PurchaseLists/hooks', async (original) => {
  const actual =
    await original<
      typeof import('@/components/Applications/PurchaseLists/hooks')
    >();
  return {
    ...actual,
    usePurchaseListsState: (
      ...args: Parameters<typeof actual.usePurchaseListsState>
    ) => ({ ...actual.usePurchaseListsState(...args), isEditing: true }),
  };
});

beforeEach(() => {
  view.busy = false;
  view.affirmative = true;
  fetchMock.mockImplementation(async (input) =>
    json({
      status: { code: 200 },
      data: String(input).includes('/health_center_submission_statuses')
        ? { submissions: [] }
        : [],
    })
  );
});
const cases = [
  [
    '物品・はい',
    true,
    () => <RentItemsForm groupId={20} isEditable status="unapproved" />,
  ],
  [
    '物品・いいえ',
    false,
    () => <RentItemsForm groupId={20} isEditable status="unapproved" />,
  ],
  ['電力・はい', true, () => <Power groupId={20} status="unapproved" />],
  ['電力・いいえ', false, () => <Power groupId={20} status="unapproved" />],
  ['火気・いいえ', false, () => <FireEquipment groupId={20} canAdd canEdit />],
  [
    '従業員・はい',
    true,
    () => (
      <Employees
        groupId={20}
        status="unapproved"
        mutateCheckAllRegisteredGroups={vi.fn()}
      />
    ),
  ],
  [
    '従業員・いいえ',
    false,
    () => (
      <Employees
        groupId={20}
        status="unapproved"
        mutateCheckAllRegisteredGroups={vi.fn()}
      />
    ),
  ],
  [
    '購入品・期限前',
    true,
    () => <PurchaseLists groupId={20} isDeadline={false} status="unapproved" />,
  ],
  [
    '購入品・再提出',
    true,
    () => (
      <PurchaseLists groupId={20} isDeadline status="waiting_resubmission" />
    ),
  ],
  ['ステージ', true, () => <StageForm groupId={20} />],
  [
    '会場',
    true,
    () => <VenueApplicationForm groupId={20} placeOrderMutate={vi.fn()} />,
  ],
  [
    '副代表',
    true,
    () => <ViceRepresentativeForm groupId={20} toEdit={vi.fn()} />,
  ],
] as const;

test.each(cases)(
  '%s は送信中だけ登録ボタンをdisabledにし、完了後に戻す',
  async (_label, affirmative, component) => {
    view.affirmative = affirmative;
    const cache = new Map();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => cache, shouldRetryOnError: false }}>
        {children}
      </SWRConfig>
    );
    const screen = render(component(), { wrapper });
    const submit = () =>
      screen.container.querySelector<HTMLButtonElement>(
        'button[type="submit"]'
      ) ??
      (screen
        .queryAllByRole('button')
        .find(
          (b) =>
            b.textContent?.includes('form.actions.register') ||
            b.textContent?.includes('formActions.register')
        ) as HTMLButtonElement | undefined);
    await waitFor(() => {
      expect(submit()).toBeTruthy();
      expect(submit()?.disabled).toBe(false);
    });
    const button = submit()!;
    await act(async () => {
      view.busy = true;
      screen.rerender(component());
    });
    expect(button.isConnected).toBe(true);
    expect(button.disabled).toBe(true);
    await act(async () => {
      view.busy = false;
      screen.rerender(component());
    });
    expect(submit()?.disabled).toBe(false);
  }
);
