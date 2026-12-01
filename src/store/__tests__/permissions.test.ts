import type { User } from '@/types/api';

import { homeHref, userCan } from '../permissions';

jest.mock('../session', () => ({ useSessionStore: jest.fn() }));

const base: User = {
  uuid: 'u1',
  name: 'Dara',
  username: null,
  email: 'dara@example.com',
  phone: null,
  avatar_url: null,
  is_admin: false,
  status: 'active',
  permissions: ['expenses.view', 'budgets.view'],
  email_verified_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
};

describe('userCan', () => {
  it('grants exactly what the account holds', () => {
    expect(userCan(base, 'expenses.view')).toBe(true);
    expect(userCan(base, 'budgets.create')).toBe(false);
  });

  it('lets an active admin do anything and a suspended account nothing', () => {
    expect(userCan({ ...base, is_admin: true, permissions: [] }, 'settings.manage')).toBe(true);
    expect(userCan({ ...base, status: 'suspended' }, 'expenses.view')).toBe(false);
    expect(userCan(null, 'expenses.view')).toBe(false);
  });
});

describe('homeHref (AUDIT #7)', () => {
  it('lands on the first tab the account may open instead of a 403', () => {
    expect(homeHref({ ...base, permissions: ['dashboard.view'] })).toBe('/');
    expect(homeHref(base)).toBe('/expenses');
    expect(homeHref({ ...base, permissions: [] })).toBe('/settings');
  });
});
