import { StyleSheet, View } from 'react-native';

import { DateField } from '@/components/DateField';
import { FormActions } from '@/components/FormActions';
import { FormScreen } from '@/components/FormScreen';
import { Input } from '@/components/Input';
import { MoneyInput } from '@/components/MoneyInput';
import { PillButton } from '@/components/PillButton';
import { useAddLendingRepayment } from '@/hooks/lendings';
import { useForm } from '@/hooks/useForm';
import { useMoneySettings } from '@/hooks/useMoneySettings';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import type { Currency, Lending } from '@/types/api';
import { isFutureYmd, parseYmd, todayYmd } from '@/utils/dates';
import { amountNumber, formatMoney } from '@/utils/money';

/** Someone paid me back some (or all) of a loan. Capped at what they still owe. */
export function LendingRepaymentForm({ title, lending, onDone }: { title: string; lending: Lending; onDone: () => void }) {
  const t = useT();
  const money = useMoneySettings();
  const add = useAddLendingRepayment();
  const form = useForm({ amount: '', currency: money.default_currency as Currency, paid_on: todayYmd(), note: '' });

  const submit = () =>
    form.submit(
      async () => {
        const { amount, currency, paid_on, note } = form.values;
        await add.mutateAsync({ lendingUuid: lending.uuid, payload: { amount, currency, paid_on, note: note.trim() || null } });
        toast(t('Payment recorded.'), 'success');
        onDone();
      },
      () => ({
        amount: amountNumber(form.values.amount) > 0 ? undefined : t('Enter an amount.'),
        paid_on: !form.values.paid_on
          ? t('Pick a date.')
          : isFutureYmd(form.values.paid_on)
            ? t('The date cannot be in the future.')
            : form.values.paid_on < lending.lent_on
              ? t('The payment cannot be dated before you lent the money.')
              : undefined,
      }),
    );

  return (
    <FormScreen title={title} footer={<FormActions saveLabel={t('Save payment')} onSave={submit} saving={form.submitting} />}>
      <View style={styles.form}>
        <MoneyInput
          label={t('How much did they give back?')}
          value={form.values.amount}
          onChangeText={(text) => form.set('amount', text)}
          currency={form.values.currency}
          onCurrencyChange={(currency) => form.set('currency', currency)}
          error={form.errors.amount}
          hint={t(':name still owes :amount', { name: lending.borrower, amount: formatMoney(lending.remaining) })}
          autoFocus
        />
        <PillButton
          label={t('Paid it all back')}
          variant="tonal"
          size="sm"
          onPress={() => {
            form.set('currency', 'USD');
            form.set('amount', lending.remaining);
          }}
        />
        <DateField label={t('Paid on')} value={form.values.paid_on} onChange={(value) => form.set('paid_on', value ?? '')} maximumDate={new Date()} minimumDate={parseYmd(lending.lent_on) ?? undefined} error={form.errors.paid_on} />
        <Input label={t('Note')} value={form.values.note} onChangeText={(text) => form.set('note', text)} multiline maxLength={500} />
      </View>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
});
