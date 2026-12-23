import { StyleSheet, View } from 'react-native';

import { Chips } from '@/components/Chips';
import { DateField } from '@/components/DateField';
import { FormActions } from '@/components/FormActions';
import { FormScreen } from '@/components/FormScreen';
import { Input } from '@/components/Input';
import { MoneyInput } from '@/components/MoneyInput';
import { Txt } from '@/components/Txt';
import { useLendingBorrowers, useSaveLending } from '@/hooks/lendings';
import { useForm } from '@/hooks/useForm';
import { useMoneySettings } from '@/hooks/useMoneySettings';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import type { Currency, Lending } from '@/types/api';
import { isFutureYmd, parseYmd, todayYmd } from '@/utils/dates';
import { amountNumber } from '@/utils/money';

/** Money I lent someone: who, how much, when, and when they should pay it back. */
export function LendingForm({ title, lending, onDone }: { title: string; lending: Lending | null; onDone: () => void }) {
  const t = useT();
  const money = useMoneySettings();
  const { data: borrowers } = useLendingBorrowers();
  const save = useSaveLending();
  const form = useForm({
    borrower: lending?.borrower ?? '',
    amount: lending?.amount ?? '',
    currency: (lending ? 'USD' : money.default_currency) as Currency,
    lent_on: lending?.lent_on ?? todayYmd(),
    due_on: lending?.due_on ?? null,
    note: lending?.note ?? '',
  });

  const submit = () =>
    form.submit(
      async () => {
        const { borrower, amount, currency, lent_on, due_on, note } = form.values;
        await save.mutateAsync({
          uuid: lending?.uuid,
          payload: { borrower: borrower.trim(), amount, currency, lent_on, due_on: due_on ?? null, note: note.trim() || null },
        });
        toast(t(lending ? 'Lending updated successfully.' : 'Lending added successfully.'), 'success');
        onDone();
      },
      () => ({
        borrower: form.values.borrower.trim() ? undefined : t('Please enter who you lent the money to.'),
        amount: amountNumber(form.values.amount) > 0 ? undefined : t('Enter an amount.'),
        lent_on: !form.values.lent_on ? t('Pick a date.') : isFutureYmd(form.values.lent_on) ? t('The date cannot be in the future.') : undefined,
        due_on: form.values.due_on && form.values.due_on < form.values.lent_on ? t('The due date cannot be before the day you lent it.') : undefined,
      }),
    );

  return (
    <FormScreen title={title} footer={<FormActions saveLabel={t('Save')} onSave={submit} saving={form.submitting} />}>
      <View style={styles.form}>
        <View style={styles.field}>
          <Input
            label={t('Who did you lend to?')}
            value={form.values.borrower}
            onChangeText={(text) => form.set('borrower', text)}
            error={form.errors.borrower}
            placeholder={t('e.g. Dara, Sokha, my brother')}
            autoFocus={!lending}
            maxLength={255}
          />
          <Chips options={(borrowers ?? []).slice(0, 8)} selected={form.values.borrower} onSelect={(value) => form.set('borrower', value)} />
          <Txt variant="caption" faint={0.5}>
            {t('Use the same name each time so their loans add up together.')}
          </Txt>
        </View>
        <MoneyInput
          label={t('How much?')}
          value={form.values.amount}
          onChangeText={(text) => form.set('amount', text)}
          currency={form.values.currency}
          onCurrencyChange={(currency) => form.set('currency', currency)}
          error={form.errors.amount}
        />
        <DateField label={t('Lent on')} value={form.values.lent_on} onChange={(value) => form.set('lent_on', value ?? '')} maximumDate={new Date()} error={form.errors.lent_on} />
        <DateField
          label={t('Pay back by')}
          value={form.values.due_on}
          onChange={(value) => form.set('due_on', value)}
          placeholder={t('No due date')}
          clearable
          minimumDate={parseYmd(form.values.lent_on) ?? undefined}
          error={form.errors.due_on}
        />
        <Input label={t('Note')} value={form.values.note} onChangeText={(text) => form.set('note', text)} placeholder={t('e.g. for school fees')} multiline maxLength={500} />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
  field: { gap: 8 },
});
