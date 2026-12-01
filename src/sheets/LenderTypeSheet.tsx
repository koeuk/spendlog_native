import { StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { Input } from '@/components/Input';
import { PillButton } from '@/components/PillButton';
import { Sheet, type SheetRef } from '@/components/Sheet';
import { StylePicker } from '@/components/StylePicker';
import { Txt } from '@/components/Txt';
import { useDeleteLenderType, useSaveLenderType } from '@/hooks/borrowings';
import { useForm } from '@/hooks/useForm';
import { useT } from '@/i18n';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import type { LenderTypeOption } from '@/types/api';
import { confirm } from '@/utils/confirm';

interface LenderTypeSheetProps {
  sheetRef: SheetRef;
  type: LenderTypeOption | null;
}

/** A lender type: built-ins can be renamed or hidden per account; custom ones made and removed. */
export function LenderTypeSheet({ sheetRef, type }: LenderTypeSheetProps) {
  const t = useT();
  return (
    <Sheet sheetRef={sheetRef} title={type ? t('Edit lender type') : t('New lender type')}>
      <LenderTypeForm key={type?.id ?? 'new'} type={type} close={() => sheetRef.current?.dismiss()} />
    </Sheet>
  );
}

function LenderTypeForm({ type, close }: { type: LenderTypeOption | null; close: () => void }) {
  const t = useT();
  const save = useSaveLenderType();
  const remove = useDeleteLenderType();
  const canDelete = useCan('borrowings.delete');
  const form = useForm({ name: type?.label ?? '', color: String(type?.color ?? 'slate'), icon: type?.icon ?? 'landmark' });

  const submit = () =>
    form.submit(
      async () => {
        await save.mutateAsync({ id: type?.id, payload: { name: form.values.name, color: form.values.color, icon: form.values.icon } });
        toast(t(type ? 'Lender type updated.' : 'Lender type added.'), 'success');
        close();
      },
      () => ({ name: form.values.name.trim() ? undefined : t('Enter a name.') }),
    );

  const destroy = async () => {
    if (!type) return;
    const ok = await confirm({
      title: t('Remove this lender type?'),
      message: t('Borrowings already filed under it keep their type and amounts.'),
      confirmLabel: t('Remove'),
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove.mutateAsync(type.id);
      toast(t('Lender type removed.'), 'success');
      close();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  return (
    <View style={styles.form}>
      <Input sheet label={t('Name')} value={form.values.name} onChangeText={(text) => form.set('name', text)} error={form.errors.name} autoFocus={!type} maxLength={60} />
      {type?.default ? (
        <Txt variant="label" faint={0.55}>
          {t('A built-in type. Renaming it changes the label for your account only.')}
        </Txt>
      ) : null}
      <StylePicker color={form.values.color} icon={form.values.icon} onColor={(c) => form.set('color', c)} onIcon={(i) => form.set('icon', i)} />
      <PillButton label={t('Save')} onPress={submit} loading={form.submitting} block />
      {type && canDelete ? <PillButton label={t('Remove')} onPress={destroy} loading={remove.isPending} variant="danger" block /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
});
