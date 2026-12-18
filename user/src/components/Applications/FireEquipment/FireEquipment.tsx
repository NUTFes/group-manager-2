import { FC } from 'react';
import {
  HealthCenterSubmissionStatus,
  isResubmissionStatus,
} from '@/api/healthCenterSubmissionStatusApi';
import { useTranslation } from 'next-i18next';
import { MdOutlineAccessTime } from 'react-icons/md';
import AccordionMenu from '@/components/AccordionMenu';
import Button from '@/components/Button/Button';
import Radio from '@/components/Form/Radio/Radio';
import FormList from '@/components/FormList/FormList';
import { FormItem } from '@/components/FormList/type';
import FireEquipmentForm from './FireEquipmentForm';
import { FireEquipmentApplyOption, useFireEquipmentHooks } from './hooks';

type FireEquipmentProps = {
  canAdd?: boolean;
  canEdit?: boolean;
  isRegistered?: boolean | undefined;
  groupId: number;
  status?: HealthCenterSubmissionStatus;
};

type FireEquipmentDisplayMode =
  | 'negativeUndecided'
  | 'negativeRegister'
  | 'negativeDisplay'
  | 'deadlineNoData'
  | 'summary'
  | 'form';

const getDisplayMode = (
  applyFireEquipment: FireEquipmentApplyOption,
  hasExisting: boolean,
  isEditing: boolean,
  hasUnregistered: boolean,
  canSubmit: boolean
): FireEquipmentDisplayMode => {
  if (!canSubmit) {
    if (hasUnregistered) return 'negativeDisplay';
    if (hasExisting) return 'summary';
    return 'deadlineNoData';
  }
  if (applyFireEquipment === 'undecided') return 'negativeUndecided';
  if (applyFireEquipment === 'no' && !hasUnregistered)
    return 'negativeRegister';
  if (applyFireEquipment === 'no' && hasUnregistered) return 'negativeDisplay';
  if (hasExisting && !isEditing) return 'summary';
  return 'form';
};

const FireEquipment: FC<FireEquipmentProps> = ({
  groupId,
  canAdd = false,
  canEdit = false,
  isRegistered,
  status,
}) => {
  const { t } = useTranslation('common');
  const isResubmission = isResubmissionStatus(status);

  const {
    state,
    isLoading,
    hasExisting,
    hasUnregistered,
    fireEquipmentOrders,
    handleRadioChange,
    handleApplyNegative,
    isApplyingNegative,
    handleDeleteOrder,
    handleCancelUnregistered,
    prepareFormForEditing,
    handleFormComplete,
    getRadioValue,
  } = useFireEquipmentHooks(groupId);

  const { isEditing, applyFireEquipment } = state;

  const hasAnyRegistration = hasExisting || hasUnregistered;
  // 他申請の複数登録対応が実装され次第、この権限判定を共通化する。
  const canRegisterNewFireEquipmentApplication = canAdd || isResubmission;
  const canEditExistingFireEquipmentApplication = canEdit || isResubmission;
  const canSubmit =
    canRegisterNewFireEquipmentApplication ||
    canEditExistingFireEquipmentApplication;

  const mode = getDisplayMode(
    applyFireEquipment,
    hasExisting,
    isEditing,
    hasUnregistered,
    canSubmit
  );

  const radioOptions = [
    { id: 1, name: t('applications.fireEquipment.radio.options.yes') },
    { id: 2, name: t('applications.fireEquipment.radio.options.no') },
  ];

  const noApplicationItems: FormItem[] = [
    {
      label: t('applications.fireEquipment.summary.noApplication.label'),
      content: t(
        'applications.fireEquipment.summary.noApplication.description'
      ),
    },
  ];

  let content;
  switch (mode) {
    case 'negativeUndecided':
      content = (
        <div className="flex flex-col gap-6">
          <Radio
            label={t('applications.fireEquipment.radio.question')}
            value={getRadioValue(applyFireEquipment)}
            onChange={handleRadioChange}
            required
            options={radioOptions}
          />
          <p className="max-w-[400px] break-words text-xs text-[#484848]">
            {t('applications.fireEquipment.notes.excludedItems')}
          </p>
        </div>
      );
      break;

    case 'negativeRegister':
      content = (
        <div className="flex flex-col gap-6">
          <Radio
            label={t('applications.fireEquipment.radio.question')}
            value={getRadioValue(applyFireEquipment)}
            onChange={handleRadioChange}
            required
            options={radioOptions}
          />
          <p className="max-w-[400px] break-words text-xs text-[#484848]">
            {t('applications.fireEquipment.notes.excludedItems')}
          </p>
          <div className="flex justify-center">
            <Button
              type="button"
              size="pc"
              color="main"
              isDisable={isApplyingNegative}
              onClick={handleApplyNegative}
            >
              {t('form.actions.register')}
            </Button>
          </div>
        </div>
      );
      break;

    case 'negativeDisplay':
      content = (
        <FormList
          items={noApplicationItems}
          isEdit={canEditExistingFireEquipmentApplication}
          onEdit={
            canEditExistingFireEquipmentApplication
              ? handleCancelUnregistered
              : undefined
          }
        />
      );
      break;

    case 'deadlineNoData':
      content = (
        <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
          <div className="rounded-lg border border-gray-300 bg-gray-50 p-6">
            <div className="mb-4">
              <MdOutlineAccessTime className="mx-auto size-12 text-gray-400" />
            </div>
            <h3 className="mb-2 text-lg font-semibold text-gray-800">
              {t('applications.fireEquipment.deadline.title')}
            </h3>
            <p className="text-sm text-gray-600">
              {t('applications.fireEquipment.deadline.description')}
            </p>
          </div>
        </div>
      );
      break;

    case 'summary':
      content = (
        <FireEquipmentForm
          groupId={groupId}
          existingOrders={fireEquipmentOrders}
          onDeleteOrder={
            canEditExistingFireEquipmentApplication
              ? handleDeleteOrder
              : undefined
          }
          toEdit={
            canEditExistingFireEquipmentApplication
              ? prepareFormForEditing
              : undefined
          }
          isViewMode
        />
      );
      break;

    case 'form':
    default:
      content = (
        <div className="flex flex-col gap-6">
          <Radio
            label={t('applications.fireEquipment.radio.question')}
            value={getRadioValue(applyFireEquipment)}
            onChange={handleRadioChange}
            required
            options={radioOptions}
          />
          <p className="max-w-[400px] break-words text-xs text-[#484848]">
            {t('applications.fireEquipment.notes.excludedItems')}
          </p>
          <FireEquipmentForm
            groupId={groupId}
            existingOrders={isEditing ? fireEquipmentOrders : undefined}
            onComplete={handleFormComplete}
            canAdd={canRegisterNewFireEquipmentApplication}
            canEdit={canEditExistingFireEquipmentApplication}
          />
        </div>
      );
      break;
  }

  const isExist = isLoading ? isRegistered : hasAnyRegistration;

  return (
    <AccordionMenu
      title={t('applications.fireEquipment.title')}
      isEdit={canSubmit}
      isExist={isExist}
      required={true}
      status={status}
    >
      {isLoading ? (
        <p className="text-sm text-gray-400">{t('general.loading')}</p>
      ) : (
        content
      )}
    </AccordionMenu>
  );
};

export default FireEquipment;
