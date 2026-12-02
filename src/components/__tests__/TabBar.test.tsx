import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { usePathname } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BOTTOM_NAV_CLEARANCE, DESTINATIONS, TabBar, tabColors, useTabBarClearance } from '../TabBar';

const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({
  usePathname: jest.fn(() => '/'), useRouter: () => ({ dismissTo: mockDismissTo }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
// The drag-to-select gesture needs a device; taps are what these tests cover.
jest.mock('react-native-gesture-handler', () => {
  const chain: Record<string, unknown> = {};
  for (const name of ['runOnJS', 'activeOffsetX', 'failOffsetY', 'onUpdate', 'onEnd', 'onFinalize']) chain[name] = () => chain;
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: { children: unknown }) => children };
});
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
  withSequence: (...values: number[]) => values[values.length - 1],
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

describe('clearance', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  it('on iOS lifts floating buttons above the system bar and the home indicator', async () => {
    Platform.OS = 'ios';
    jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, left: 0, right: 0, bottom: 34 });
    const { result } = await renderHook(() => useTabBarClearance());
    expect(result.current).toBe(50 + 34);
  });

  it('on Android leaves nothing: the system bar sits below the content', async () => {
    Platform.OS = 'android';
    const { result } = await renderHook(() => useTabBarClearance());
    expect(result.current).toBe(0);
  });

  it('on web clears the dock: 60 + 6 + 12 plus 0.4 of the bottom inset', async () => {
    Platform.OS = 'web';
    jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 0, left: 0, right: 0, bottom: 20 });
    const { result } = await renderHook(() => useTabBarClearance());
    expect(BOTTOM_NAV_CLEARANCE).toBe(78);
    expect(result.current).toBe(78 + 8);
  });
});

it('uses an outline / filled Ionicons pair for every tab, with Menu last', () => {
  expect(DESTINATIONS.map((d) => d.label)).toEqual(['Home', 'Expenses', 'Budgets', 'Reports', 'Menu']);
  for (const d of DESTINATIONS) expect(d.icon).toBe(`${d.activeIcon}-outline`);
});

it('uses navy on light and soft blue on dark', () => {
  expect(tabColors(false)).toEqual({ selected: '#081D58', idle: '#5C5C5C' });
  expect(tabColors(true)).toEqual({ selected: '#8FB3FF', idle: '#A3A3A3' });
});
