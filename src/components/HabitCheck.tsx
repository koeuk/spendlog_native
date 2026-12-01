import { Check } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';

import { apiErrorMessage } from '@/api/client';
import { useCheckIn } from '@/hooks/habits';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { useTheme } from '@/theme/useTheme';
import type { Habit } from '@/types/api';
import { categoryColor } from '@/utils/categoryStyle';
import { rgba } from '@/utils/color';

/** Today's tick for one habit. A measurable habit is marked as its full target. */
export function HabitCheck({ habit, disabled = false }: { habit: Habit; disabled?: boolean }) {
  const t = useT();
  const theme = useTheme();
  const check = useCheckIn();
  const tint = categoryColor(habit.color);
  const done = habit.done_today;

  const toggle = async () => {
    try {
      await check.mutateAsync({ habit, done: !done });
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
    }
  };

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done, disabled: disabled || check.isPending }}
      accessibilityLabel={done ? t('Mark :name not done today', { name: habit.name }) : t('Mark :name done today', { name: habit.name })}
      disabled={disabled || check.isPending}
      hitSlop={8}
      onPress={toggle}
      style={[styles.box, { borderColor: tint, backgroundColor: done ? tint : rgba(tint, 0.08), opacity: check.isPending ? 0.5 : 1 }]}>
      {done ? <Check size={20} color="#FFFFFF" strokeWidth={3} /> : <Check size={20} color={rgba(tint, theme.isDark ? 0.5 : 0.35)} strokeWidth={2.5} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { width: 40, height: 40, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
