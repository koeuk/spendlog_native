import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';

interface ProgressBarProps {
  /** 0–100; the API already caps `bar_percent` so it cannot overflow. */
  percent: number;
  color: string;
  height?: number;
  border?: boolean;
  /** The unfilled part; defaults to a faint wash of the text colour. */
  trackColor?: string;
}

export function ProgressBar({ percent, color, height = 8, border = false, trackColor }: ProgressBarProps) {
  const theme = useTheme();
  const width = Math.max(0, Math.min(100, percent));
  return (
    <View style={[styles.track, { height, borderRadius: height / 2, backgroundColor: trackColor ?? theme.faint(0.08) }, border && { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.hairline }]}>
      <View style={[styles.fill, { width: `${width}%`, backgroundColor: color, borderRadius: height / 2 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { overflow: 'hidden', width: '100%' },
  fill: { height: '100%' },
});
