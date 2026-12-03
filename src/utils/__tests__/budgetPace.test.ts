import { budgetPace } from '../budgetPace';

it('matches the monthly pace and daily allowance in the reference', () => {
  const pace = budgetPace('2026-12', '2026-12-03', 160, 8.26)!;
  expect(pace.day).toBe(3);
  expect(pace.days).toBe(31);
  expect(pace.daily).toBeCloseTo(5.16129);
  expect(pace.delta).toBeCloseTo(7.22387);
  expect(pace.marker).toBeCloseTo(9.67742);
  expect(pace.under).toBe(true);
});
it('handles leap years and spending ahead of pace', () => {
  const pace = budgetPace('2028-02', '2028-02-29', 290, 300)!;
  expect(pace.days).toBe(29);
  expect(pace.daily).toBe(10);
  expect(pace.marker).toBe(100);
  expect(pace.delta).toBe(10);
  expect(pace.under).toBe(false);
});
it('does not apply another month’s budget to today', () => {
  expect(budgetPace('2026-11', '2026-12-03', 160, 8.26)).toBeNull();
  expect(budgetPace('2026-12', '2026-12-03', null, 8.26)).toBeNull();
});
it('handles zero budgets and rejects invalid dates and amounts', () => {
  expect(budgetPace('2026-12', '2026-12-03', 0, 8)?.daily).toBe(0);
  expect(budgetPace('2026-13', '2026-13-03', 160, 8)).toBeNull();
  expect(budgetPace('2026-02', '2026-02-30', 160, 8)).toBeNull();
  expect(budgetPace('2026-12', '2026-12-03', NaN, 8)).toBeNull();
});
