import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { apiErrorMessage, fieldErrors } from '@/api/client';
import { resendVerificationCode, verifyEmail } from '@/api/endpoints/auth';
import { AuthShell } from '@/components/AuthShell';
import { Input } from '@/components/Input';
import { PillButton } from '@/components/PillButton';
import { Txt } from '@/components/Txt';
import { useForm } from '@/hooks/useForm';
import { useT } from '@/i18n';
import { useSessionStore } from '@/store/session';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';

/**
 * After sign-up, before there is a session: Supabase mailed a six-digit code,
 * and a good one both confirms the email and signs the account in.
 */
export default function ConfirmEmailScreen() {
  const t = useT();
  const theme = useTheme();
  const router = useRouter();
  const { email = '' } = useLocalSearchParams<{ email?: string }>();
  const signIn = useSessionStore((state) => state.signIn);
  const form = useForm({ code: '' });
  const [resending, setResending] = useState(false);

  const submit = () =>
    form.submit(
      async () => {
        const response = await verifyEmail(form.values.code.trim(), email);
        toast(t('Email verified.'), 'success');
        await signIn({ token: '', user: response.user });
      },
      () => ({ code: /^\d{6}$/.test(form.values.code.trim()) ? undefined : t('Enter the six-digit code.') }),
    );

  const resend = async () => {
    if (resending) return;
    setResending(true);
    try {
      const response = await resendVerificationCode(email);
      toast(t(response.message), 'success');
    } catch (error) {
      const fields = fieldErrors(error);
      if (fields.code) form.setErrors({ code: fields.code });
      else toast(t(apiErrorMessage(error)), 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell title={t('Verify your email')} subtitle={t('We sent a six-digit code to :email.', { email })}>
      <Input
        placeholder={t('Code')}
        value={form.values.code}
        onChangeText={(text) => form.set('code', text.replace(/\D/g, '').slice(0, 6))}
        error={form.errors.code}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <PillButton label={t('Verify')} onPress={submit} loading={form.submitting} block />
      <Pressable accessibilityRole="button" disabled={resending} onPress={resend} style={styles.link}>
        <Txt variant="label" color={resending ? theme.faint(0.4) : theme.accent} align="center">
          {t('Resend code')}
        </Txt>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/login')} style={styles.link}>
        <Txt variant="label" faint={0.6} align="center">
          {t('Back to sign in')}
        </Txt>
      </Pressable>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  link: { marginTop: 4 },
});
