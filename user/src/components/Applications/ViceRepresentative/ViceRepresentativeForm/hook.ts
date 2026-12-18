import { useState } from 'react';
import {
  useDepartmentOptions,
  useGradeOptions,
} from '@/api/gradeDepartmentApi';
import {
  ORDER_TYPES,
  useGetUnregisteredGroup,
  useMutateUnregisteredGroup,
} from '@/api/unRegisteredGroupApi';
import {
  ViceRepresentativeResponse,
  useCreateViceRepresentative,
  useDeleteViceRepresentative,
  useUpdateViceRepresentative,
} from '@/api/viceRepresentativesApi';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'next-i18next';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { viceRepresentativeLabels } from '@/components/Applications/label';
import { useSubmitGuard } from '@/hooks/useSubmitGuard';
import { ViceRepresentativeForm, viceRepresentativeSchema } from './schema';

export const useViceRepresentativeFormHook = (
  viceRepresentative: ViceRepresentativeResponse | undefined,
  groupId: number,
  mutatedViceRepresentative: () => void,
  mutateCheckAllRegistered: () => void
) => {
  const { t } = useTranslation('common');
  // 副代表申請のAPIを呼び出すためのフック
  const { trigger: create } = useCreateViceRepresentative();
  const { trigger: update } = useUpdateViceRepresentative(
    viceRepresentative?.id
  );
  const { trigger: deleteViceRep } = useDeleteViceRepresentative(
    viceRepresentative?.id
  );

  // 申請しないを登録するためのAPIを呼び出すためのフック
  const { registerUnregisteredGroup } = useMutateUnregisteredGroup(
    ORDER_TYPES.SUB_REP
  );
  const { deleteUnregisteredGroup } = useMutateUnregisteredGroup(
    ORDER_TYPES.SUB_REP
  );
  const { unregisteredData, mutateUnregisteredGroup } = useGetUnregisteredGroup(
    groupId,
    ORDER_TYPES.SUB_REP
  );

  // 一人での参加かどうかを管理するstate
  const [isIndividual, setIsIndividual] = useState(() => {
    if (unregisteredData !== null) {
      return true;
    } else if (viceRepresentative) {
      return false;
    } else {
      return undefined;
    }
  });

  const setIsIndividualById = (id: number) => {
    setIsIndividual(id === 1);
  };

  const {
    handleSubmit,
    setValue,
    getValues,
    formState: { errors },
    reset,
    watch,
  } = useForm<ViceRepresentativeForm>({
    resolver: isIndividual
      ? async (values: ViceRepresentativeForm) => ({
          values,
          errors: {},
        })
      : zodResolver(viceRepresentativeSchema),
    defaultValues: {
      groupId: groupId,
      name: viceRepresentative?.name || '',
      studentId: viceRepresentative?.studentId || 0,
      gradeId: viceRepresentative?.gradeId || 0,
      departmentId: viceRepresentative?.departmentId || 0,
      email: viceRepresentative?.email || '',
      tel: viceRepresentative?.tel || '',
    },
  });

  const values = watch();

  // 送信の二度押しを防ぐ
  const { isSubmitting, guard } = useSubmitGuard();

  const onSubmit = (onSuccess: () => void) =>
    handleSubmit(
      guard(async (data: ViceRepresentativeForm) => {
        try {
          // 一人での参加の場合
          if (isIndividual) {
            // 未登録データが存在しなければ、未登録グループの登録処理を実行
            if (unregisteredData === null) {
              await registerUnregisteredGroup(data.groupId);
            }
            // 副代表の削除処理を実行と未登録データのキャッシュ更新
            await deleteViceRep({});
            await mutateUnregisteredGroup();
          } else {
            // 二人以上の場合
            // 既存の未登録グループを削除する処理とキャッシュの更新を実行
            await deleteUnregisteredGroup(unregisteredData);
            await mutateUnregisteredGroup();
            // 副代表が存在する場合の分岐
            if (viceRepresentative) {
              await update({ query: data });
              await mutatedViceRepresentative();
            } else {
              // 副代表が存在しない場合、未登録グループの新規作成処理を実行し、副代表・登録済みのキャッシュを更新
              await create({ query: data });
              await mutatedViceRepresentative();
              await mutateCheckAllRegistered();
            }
          }
          toast.success(
            t('applications.viceRepresentative.messages.submitSuccess')
          );
          onSuccess();
        } catch {
          toast.error(
            t('applications.viceRepresentative.messages.submitFailed')
          );
        }
      })
    );

  return {
    setValue,
    getValues,
    errors,
    reset,
    watch,
    onSubmit,
    isSubmitting,
    isIndividual,
    setIsIndividualById,
    values,
  };
};

export const useViceRepresentativeFormTexts = () => {
  const { t } = useTranslation('common');
  const { options: gradeOptions } = useGradeOptions();
  const { options: departmentOptions } = useDepartmentOptions();
  const labels = viceRepresentativeLabels.map((labelKey) => t(labelKey));
  const radioOptions = [
    {
      id: 1,
      name: t('applications.viceRepresentative.radio.options.individual'),
    },
    {
      id: 0,
      name: t('applications.viceRepresentative.radio.options.group'),
    },
  ];

  return {
    labels,
    notes: {
      name: t('applications.viceRepresentative.notes.name'),
      studentId: t('applications.viceRepresentative.notes.studentId'),
      email: t('applications.viceRepresentative.notes.email'),
      tel: t('applications.viceRepresentative.notes.tel'),
    },
    buttons: {
      register: t('form.actions.register'),
    },
    radioOptions,
    gradeOptions,
    departmentOptions,
  };
};
