import { balanceService } from '../balance';

const mockTables: Record<string, Record<string, unknown>[]> = {};

// A query builder that ignores filters: each test seeds only one user's rows.
function mockQuery(table: string) {
  const result = { data: mockTables[table] ?? [], error: null };
  const builder: any = {
    select: () => builder,
    eq: () => builder,
    gte: () => builder,
    lte: () => builder,
    then: (resolve: (value: typeof result) => unknown) => resolve(result),
  };
  return builder;
}

jest.mock('@/backend/lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockQuery(table),
    auth: {
      getSession: async () => ({
        data: { session: { user: { user_metadata: { balance_config: { opening_balance: 0, mode: 'month', start_date: '2026-11-01' } } } } },
      }),
    },
  },
}));
jest.mock('@/backend/lib/authUser', () => ({ requireUserId: async () => 'user-1' }));
jest.mock('../expenseSummary', () => ({
  expenseSummaryService: {
    // Expenses are summed from the seeded rows within the asked span.
    get: async (_userId: string, { startDate, endDate }: { startDate: string | null; endDate: string | null }) => ({
      total: (mockTables.expenses ?? [])
        .filter((row: any) => (!startDate || row.spent_on >= startDate) && (!endDate || row.spent_on <= endDate))
        .reduce((sum: number, row: any) => sum + Number(row.price), 0),
    }),
  },
}));

// The service is plain JS, so its `at = null` default reads as type null.
const periodBalance = (at: string) =>
  (balanceService.getPeriodBalance as unknown as (options: Record<string, unknown>) => Promise<Record<string, number>>)({ period: 'month', at });

function seed(next: Record<string, Record<string, unknown>[]>) {
  for (const key of Object.keys(mockTables)) delete mockTables[key];
  Object.assign(mockTables, next);
}

describe('balanceService.getPeriodBalance', () => {
  it('carries last month’s unspent money into this month', async () => {
    seed({
      incomes: [{ amount: '100', received_on: '2026-11-05' }],
      expenses: [
        { price: '30', spent_on: '2026-11-10' },
        { price: '8.26', spent_on: '2026-12-02' },
      ],
    });
    const result = await periodBalance('2026-12');
    expect(result.carryover).toBe(70);
    expect(result.closing_balance).toBe(61.74);
    expect(result.current_balance).toBe(61.74);
  });

  it('counts borrowed cash in and repayments out', async () => {
    seed({
      borrowings: [{ id: 'b1', amount: '45', borrowed_on: '2026-12-01' }],
      borrowing_repayments: [{ amount: '20', paid_on: '2026-12-02' }],
      expenses: [{ price: '8.26', spent_on: '2026-12-02' }],
    });
    const result = await periodBalance('2026-12');
    expect(result.closing_balance).toBe(16.74);
  });

  it('moves savings deposits out of cash and withdrawals back in', async () => {
    seed({
      incomes: [{ amount: '100', received_on: '2026-12-01' }],
      savings_entries: [
        { amount: '40', saved_on: '2026-12-01' },
        { amount: '-10', saved_on: '2026-12-02' },
      ],
    });
    const result = await periodBalance('2026-12');
    expect(result.closing_balance).toBe(70);
    expect(result.total_paid).toBe(30);
  });

  it('leaves rows dated after today out of the current balance', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-03T12:00:00'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    seed({
      incomes: [
        { amount: '50', received_on: '2026-12-01' },
        { amount: '160', received_on: '2027-01-15' },
      ],
      expenses: [{ price: '8.26', spent_on: '2026-12-02' }],
    });
    const result = await periodBalance('2026-12');
    jest.useRealTimers();
    expect(result.current_balance).toBe(41.74);
    expect(result.closing_balance).toBe(41.74);
  });
});
