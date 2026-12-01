import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';
import { categoryColor } from '@/utils/categoryStyle';
import { rgba } from '@/utils/color';
import { dateParam } from '@/utils/dates';

interface HabitHeatmapProps {
  completed: string[];
  color: string;
  /** Columns of weeks, oldest on the left; today's column is last. */
  weeks?: number;
  cell?: number;
}

/** The last few months as a grid, Monday at the top: filled where the habit was done. */
export function HabitHeatmap({ completed, color, weeks = 12, cell = 14 }: HabitHeatmapProps) {
  const theme = useTheme();
  const done = new Set(completed);
  const tint = categoryColor(color);
  const today = new Date();
  const todayStr = dateParam(today);
  const mondayOffset = (today.getDay() + 6) % 7;
  const start = new Date(today);
  start.setDate(today.getDate() - mondayOffset - (weeks - 1) * 7);

  const columns = Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = new Date(start);
      day.setDate(start.getDate() + w * 7 + d);
      return dateParam(day);
    }),
  );

  return (
    <View style={styles.grid} accessibilityLabel={`${completed.length} days done`}>
      {columns.map((days, w) => (
        <View key={w} style={styles.column}>
          {days.map((day) => (
            <View
              key={day}
              style={{
                width: cell,
                height: cell,
                borderRadius: 3,
                backgroundColor: day > todayStr ? 'transparent' : done.has(day) ? tint : rgba(tint, theme.isDark ? 0.12 : 0.1),
                borderWidth: day === todayStr ? 1.5 : 0,
                borderColor: theme.text,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', gap: 3 },
  column: { gap: 3 },
});
