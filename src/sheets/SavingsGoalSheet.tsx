import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { DateField } from '@/components/DateField';
import { Input } from '@/components/Input';
import { MoneyInput } from '@/components/MoneyInput';
import { PillButton } from '@/components/PillButton';
import { Sheet, type SheetRef } from '@/components/Sheet';
import { StylePicker } from '@/components/StylePicker';
import { Txt } from '@/components/Txt';
import { useContributeToGoal, useDeleteSavingsGoal, useSaveSavingsGoal } from '@/hooks/savings';
import { useForm } from '@/hooks/useForm';
import { useMoneySettings } from '@/hooks/useMoneySettings';
import { useT } from '@/i18n';
import { useCan } from '@/store/permissions';
import { toast } from '@/store/toast';
import type { Currency, SavingsGoal } from '@/types/api';
import { confirm } from '@/utils/confirm';
import { amountNumber, formatMoney } from '@/utils/money';

interface SavingsGoalSheetProps {
  sheetRef: SheetRef;
  goal: SavingsGoal | null;
}

/** A goal to save towards: name, target, optional date, style — and, once it exists, money put towards it. */
export function SavingsGoalSheet({ sheetRef, goal }: SavingsGoalSheetProps) {
  const t = useT();
  return (
    <Sheet sheetRef={sheetRef} title={goal ? goal.name : t('New goal')}>
      <GoalForm key={goal?.uuid ?? 'new'} goal={goal} close={() => sheetRef.current?.dismiss()} />
    </Sheet>
  );
}

function GoalForm({ goal, close }: { goal: SavingsGoal | null; close: () => void }) {
  const t = useT();
  const money = useMoneySettings();
  const save = useSaveSavingsGoal();
  const remove = useDeleteSavingsGoal();
  const contribute = useContributeToGoal();
  const canEdit = useCan(goal ? 'savings.update' : 'savings.create');
  const canDelete = useCan('savings.delete');
  const [addAmount, setAddAmount] = useState('');
  const [addCurrency, setAddCurrency] = useState<Currency>(money.default_currency);
  const form = useForm({
    name: goal?.name ?? '',
    target_amount: goal?.target_amount ?? '',
    currency: (goal ? 'USD' : money.default_currency) as Currency,
    target_date: goal?.target_date ?? null,
    color: goal?.color ?? 'green',
    icon: goal?.icon ?? 'piggy-bank',
  });

  const submit = () =>
    form.submit(
      async () => {
        const v = form.values;
        await save.mutateAsync({
          uuid: goal?.uuid,
          payload: { name: v.name, target_amount: v.target_amount, currency: v.currency, target_date: v.target_date, color: v.color, icon: v.icon },
        });
        toast(t(goal ? 'Goal updated.' : 'Goal added.'), 'success');
        close();
      },
      () => ({
        name: form.values.name.trim() ? undefined : t('Enter a name.'),
        target_amount: amountNumber(form.values.target_amount) > 0 ? undefined : t('Enter an amount.'),
      }),
    );

  const addMoney = async () => {
    if (!goal || amountNumber(addAmount) <= 0) return;
    try {
      await contribute.mutateAsync({ uuid: goal.uuid, amount: addAmount, currency: addCurrency });
      toast(t('Added to the goal.'), 'success');
      setAddAmount('');
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  const destroy = async () => {
    if (!goal) return;
    const ok = await confirm({ title: t('Delete this goal?'), confirmLabel: t('Delete'), destructive: true });
    if (!ok) return;
    try {
      await remove.mutateAsync(goal.uuid);
      toast(t('Goal deleted.'), 'success');
      close();
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  return (
    <View style={styles.form}>
      {goal ? (
        <View style={styles.progress}>
          <Txt variant="xl">
            {formatMoney(goal.current_amount)}
            <Txt faint={0.5}>
              {' '}
              {t('of')} {formatMoney(goal.target_amount)}
            </Txt>
          </Txt>
          {canEdit ? (
            <View style={styles.addRow}>
              <View style={styles.addInput}>
                <MoneyInput sheet label={t('Put towards it')} value={addAmount} onChangeText={setAddAmount} currency={addCurrency} onCurrencyChange={setAddCurrency} />
              </View>
              <PillButton label={t('Add')} onPress={addMoney} loading={contribute.isPending} variant="tonal" />
            </View>
          ) : null}
        </View>
      ) : null}
      {canEdit ? (
        <>
          <Input sheet label={t('Name')} value={form.values.name} onChangeText={(text) => form.set('name', text)} error={form.errors.name} autoFocus={!goal} maxLength={120} />
          <MoneyInput
            sheet
            label={t('Target')}
            value={form.values.target_amount}
            onChangeText={(text) => form.set('target_amount', text)}
            currency={form.values.currency}
            onCurrencyChange={(currency) => form.set('currency', currency)}
            error={form.errors.target_amount}
          />
          <DateField label={t('Target date')} value={form.values.target_date} onChange={(date) => form.set('target_date', date)} minimumDate={new Date()} clearable placeholder={t('Optional')} />
          <StylePicker color={form.values.color} icon={form.values.icon} onColor={(c) => form.set('color', c)} onIcon={(i) => form.set('icon', i)} />
          <PillButton label={t('Save')} onPress={submit} loading={form.submitting} block />
        </>
      ) : null}
      {goal && canDelete ? <PillButton label={t('Delete')} onPress={destroy} loading={remove.isPending} variant="danger" block /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  progress: { gap: 10 },
  addRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  addInput: { flex: 1 },
});
