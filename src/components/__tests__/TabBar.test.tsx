import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabBar, useTabBarClearance } from '../TabBar';

const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({
  usePathname: jest.fn(() => '/'), useRouter: () => ({ dismissTo: mockDismissTo }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../LiquidGlass', () => ({ LiquidGlass: ({ children }: { children: unknown }) => children }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));
// Navigation tests run animations synchronously; native animation timing needs a device.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View, Text: jest.requireActual('react-native').Text },
  interpolateColor: (progress: number, _input: number[], output: string[]) => (progress >= 1 ? output[1] : output[0]),
  useSharedValue: (initial: number) => {
    const ref = jest.requireActual('react').useRef(initial);
    return { get: () => ref.current, set: (value: number) => { ref.current = value; } };
  },
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: number) => value,
  withSpring: (value: number) => value,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: jest.fn(() => ({ top: 0, right: 0, bottom: 0, left: 0 })),
}));
jest.mock('@/i18n', () => ({ useT: () => (key: string) => key }));
jest.mock('@/theme/useTheme', () => ({
  useTheme: () => ({
    surface: '#FFFFFF', accent: '#2F6B3D', accentSoft: '#E6EDE8',
    isDark: false, faint: () => '#64748B', font: () => 'Inter_400Regular',
  }),
}));

function setup(index = 0, prevented = false) {
  const navigateToTab = jest.fn();
  const onMenu = jest.fn();
  const emit = jest.fn(() => ({ defaultPrevented: prevented }));
  const routes = ['(dashboard)', 'expenses', 'budgets', 'reports', '(profile)'].map((name) => ({ name, key: name }));
  const props = {
    state: { routes, index }, emitter: { emit }, navigateToTab, onMenu,
  } as unknown as ComponentProps<typeof TabBar>;
  return { props, navigateToTab, onMenu, emit };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(usePathname).mockReturnValue('/');
  jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, left: 0, right: 0, bottom: 0 });
});

it('switches tabs after emitting a preventable tabPress', async () => {
  const test = setup();
  await render(<TabBar {...test.props} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Expenses' }));
  expect(test.emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'expenses', canPreventDefault: true });
  expect(test.navigateToTab).toHaveBeenCalledWith('expenses');
});

it('respects prevented navigation', async () => {
  const test = setup(0, true);
  await render(<TabBar {...test.props} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Expenses' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'Home' }));
  expect(test.navigateToTab).not.toHaveBeenCalled();
  expect(mockDismissTo).not.toHaveBeenCalled();
});

it('returns Home to the dashboard when reselected from a nested menu screen', async () => {
  jest.mocked(usePathname).mockReturnValue('/income');
  const test = setup();
  await render(<TabBar {...test.props} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Home' }));
  expect(mockDismissTo).toHaveBeenCalledWith('/');
  expect(test.navigateToTab).not.toHaveBeenCalled();
});

it('opens the menu sheet without navigating to the profile branch', async () => {
  const test = setup();
  await render(<TabBar {...test.props} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Menu' }));
  expect(test.onMenu).toHaveBeenCalledTimes(1);
  expect(test.navigateToTab).not.toHaveBeenCalled();
  expect(mockDismissTo).not.toHaveBeenCalled();
});

it.each(['/income', '/borrowings/123', '/savings'])('marks only Menu selected at %s', async (pathname) => {
  jest.mocked(usePathname).mockReturnValue(pathname);
  await render(<TabBar {...setup().props} />);
  expect(screen.getByRole('tab', { name: 'Menu', selected: true })).toBeTruthy();
  expect(screen.getAllByRole('tab', { selected: true })).toHaveLength(1);
});

it('marks Menu selected on profile screens', async () => {
  jest.mocked(usePathname).mockReturnValue('/settings');
  await render(<TabBar {...setup(4).props} />);
  expect(screen.getByRole('tab', { name: 'Menu', selected: true })).toBeTruthy();
});

it('emits long presses for tab listeners', async () => {
  const test = setup();
  await render(<TabBar {...test.props} />);
  await fireEvent(screen.getByRole('tab', { name: 'Reports' }), 'longPress');
  expect(test.emit).toHaveBeenCalledWith({ type: 'tabLongPress', target: 'reports' });
});

it('clears the floating capsule: its height, its lift into the home-indicator area, and a gap', async () => {
  jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, left: 44, right: 44, bottom: 34 });
  const { result } = await renderHook(() => useTabBarClearance());
  // 60 bar + (34 − 14) lift + 12 gap
  expect(result.current).toBe(92);
});

it('floats at least 12 above the edge on a phone without a home indicator', async () => {
  const { result } = await renderHook(() => useTabBarClearance());
  expect(result.current).toBe(60 + 12 + 12);
});
