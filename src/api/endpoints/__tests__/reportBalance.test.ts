import { svc } from '@/backend';
import { getReportBalance } from '../reports';

jest.mock('@/backend', () => ({ svc: { balance: { getPeriodBalance: jest.fn() } } }));
jest.mock('@/backend/lib/authUser', () => ({ requireUserId: jest.fn() }));
jest.mock('@/store/locale', () => ({ useLocaleStore: { getState: () => ({ locale: 'en' }) } }));

it('reads the selected period from the shared ledger and excludes repayments from net spending', async () => {
  jest.mocked(svc.balance.getPeriodBalance).mockResolvedValue({ mode: 'month', start_date: '2026-01-01', opening_balance: 100, carryover: 300, period_income: 200, period_spent: 150, period_paid: 75, closing_balance: 275 });
  const balance = await getReportBalance({ period: 'month', at: '2026-12' }, '150.00');
  expect(svc.balance.getPeriodBalance).toHaveBeenCalledWith({ period: 'month', at: '2026-12', preloadedPeriodSpent: 150 });
  expect(balance).toEqual({ mode: 'month', startDate: '2026-01-01', opening: '100.00', carryover: '300.00', income: '200.00', spent: '150.00', repaid: '75.00', closing: '275.00', net: '50.00' });
});
it('preserves negative balances and the tracking baseline for current-balance mode', async () => {
  jest.mocked(svc.balance.getPeriodBalance).mockResolvedValue({ mode: 'now', start_date: '2026-12-01', opening_balance: 0, carryover: 0, period_income: 20, period_spent: 30, period_paid: 5, closing_balance: -15 });
  const balance = await getReportBalance({ period: 'all' }, '30.00');
  expect(balance.closing).toBe('-15.00');
  expect(balance.net).toBe('-10.00');
  expect(balance.mode).toBe('now');
  expect(balance.startDate).toBe('2026-12-01');
});
