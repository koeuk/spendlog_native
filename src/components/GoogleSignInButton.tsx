import { useState } from 'react';
import type { LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { apiErrorMessage } from '@/api/client';
import { loginWithGoogle } from '@/api/endpoints/auth';
import { useT } from '@/i18n';
import { useSessionStore } from '@/store/session';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';

import { PillButton } from './PillButton';
import { Txt } from './Txt';

/** "or" over a hairline, then Continue with Google: signs in, or creates the account on first use. */
export function GoogleSignInButton() {
  const t = useT();
  const theme = useTheme();
  const signIn = useSessionStore((state) => state.signIn);
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      const auth = await loginWithGoogle();
      if (auth) await signIn(auth);
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View style={styles.or}>
        <View style={[styles.rule, { backgroundColor: theme.hairline }]} />
        <Txt variant="label" faint={0.5}>
          {t('or')}
        </Txt>
        <View style={[styles.rule, { backgroundColor: theme.hairline }]} />
      </View>
      <PillButton label={t('Continue with Google')} icon={GoogleMark as unknown as LucideIcon} variant="outline" onPress={() => void start()} loading={busy} block />
    </>
  );
}

/** Google's four-colour "G" (the standard sign-in mark), sized like the other button icons. */
function GoogleMark({ size = 18 }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  or: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
});
