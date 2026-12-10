import { ApiResponse } from '@/api/stageOptionApi';
import {
  Place,
  PlaceOrder,
  usePlacesData,
  usePlacesOrderMutations,
  useUpdatePlacesOrderMutations,
} from '@/api/venueApplication';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'next-i18next';
import { useForm } from 'react-hook-form';
import { toast } from 'react-toastify';
import { KeyedMutator, mutate } from 'swr';
import { useSubmitGuard } from '@/hooks/useSubmitGuard';
import {
  DEFAULT_ID,
  VenueApplicationType,
  venueApplicationFormSchema,
} from './schema';

export const useVenueApplicationFormHooks = (
  groupId: number,
  placeOrderMutate: KeyedMutator<ApiResponse<PlaceOrder>>,
  placeOrder?: PlaceOrder,
  handleClose?: () => void
) => {
  const { t } = useTranslation('common');
  const first = placeOrder?.first ?? DEFAULT_ID;
  const second = placeOrder?.second ?? DEFAULT_ID;
  const third = placeOrder?.third ?? DEFAULT_ID;
  const isEdit = !!placeOrder;

  const {
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
  } = useForm<VenueApplicationType>({
    resolver: zodResolver(venueApplicationFormSchema),
    defaultValues: {
      groupId: groupId,
      first: first,
      second: second,
      third: third,
      remark: placeOrder?.remark || '',
    },
  });
  const {
    trigger: registerTrigger,
    error,
    isMutating,
  } = usePlacesOrderMutations();

  const {
    trigger: updateTrigger,
    isMutating: isUpdating,
    error: updateError,
  } = useUpdatePlacesOrderMutations(placeOrder?.id ?? 0);

  const isLoading = isMutating || isUpdating;

  const { places, placesLoading } = usePlacesData(groupId);
  const values = watch();

  const options = convertPlacesToOptions(places);
  const disableOptions = extractDisableOptions([
    values.first,
    values.second,
    values.third,
  ]);

  const venueApplicationFormTexts = {
    loading: t('applications.venue.loading'),
    fields: {
      firstChoice: t('applications.venue.fields.firstChoice'),
      secondChoice: t('applications.venue.fields.secondChoice'),
      thirdChoice: t('applications.venue.fields.thirdChoice'),
      remark: t('applications.venue.fields.remark'),
    },
    actions: {
      cancel: t('form.actions.cancel'),
      edit: t('form.actions.edit'),
      register: t('form.actions.register'),
    },
  };

  const submitHandler = async (formData: VenueApplicationType) => {
    if (isEdit) {
      await updateTrigger({
        body: { place_order: formData },
      });
    } else {
      await registerTrigger({
        body: { place_order: formData },
      });
    }
  };

  // 送信の二度押しを防ぐ
  const { isSubmitting, guard } = useSubmitGuard();

  const onSubmit = guard(async (formData: VenueApplicationType) => {
    if (errors.first || errors.second || errors.third || errors.remark) {
      console.error(errors);
      toast.error(t('form.validation.inputError'));
      return;
    }

    try {
      await submitHandler(formData);
      toast.success(t('form.messages.registerSuccess'));
      if (placeOrderMutate) {
        placeOrderMutate();
      }
      if (handleClose) {
        handleClose();
      }
      mutate(`/check_all_registered/${formData.groupId}`);
    } catch {
      console.error(error);
      console.error(updateError);
      toast.error(t('form.messages.registerFailed'));
    }
  });

  const validateEdit = () => {
    if (placeOrder && values) {
      if (
        placeOrder.first === values.first &&
        placeOrder.second === values.second &&
        placeOrder.third === values.third &&
        placeOrder.remark === values.remark
      ) {
        return true;
      }
    }
    return false;
  };

  return {
    placesLoading,
    isLoading,
    options,
    values,
    errors,
    setValue,
    onSubmit,
    isSubmitting,
    handleSubmit,
    disableOptions,
    validateEdit,
    venueApplicationFormTexts,
  };
};

const convertPlacesToOptions = (places: Place[]) => {
  return places.map((place) => {
    return { id: place.id, name: place.name };
  });
};

const extractDisableOptions = (values: number[]) => {
  return values.filter((value) => value !== DEFAULT_ID);
};
