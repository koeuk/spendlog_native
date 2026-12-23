/**
 * The shared Supabase services, typed loosely for TypeScript callers.
 *
 * They are plain JavaScript copied from the web app (`../budget`), so TS infers
 * their parameter types from defaults (`categoryId = null` → `null`). The
 * adapters in `src/api/endpoints` own the real types; this barrel just lets
 * them call in without fighting that inference.
 */
 
import { activityService } from './services/activity';
import { balanceService } from './services/balance';
import { borrowingsService } from './services/borrowings';
import { budgetsService } from './services/budgets';
import { categoriesService } from './services/categories';
import { dashboardService } from './services/dashboard';
import { expensesService } from './services/expenses';
import { expenseSummaryService } from './services/expenseSummary';
import { habitsService } from './services/habits';
import { incomesService } from './services/incomes';
import { lenderTypesService } from './services/lenderTypes';
import { lendingsService } from './services/lendings';
import { notesService } from './services/notes';
import { recurringService } from './services/recurring';
import { reportsService } from './services/reports';
import { savingsService } from './services/savings';
import { sessionService } from './services/sessionService';
import { settingsService } from './services/settings';
import { trendService } from './services/trend';

type Loose = Record<string, (...args: any[]) => any>;

export const svc = {
  activity: activityService as unknown as Loose,
  balance: balanceService as unknown as Loose,
  borrowings: borrowingsService as unknown as Loose,
  budgets: budgetsService as unknown as Loose,
  categories: categoriesService as unknown as Loose,
  dashboard: dashboardService as unknown as Loose,
  expenses: expensesService as unknown as Loose,
  expenseSummary: expenseSummaryService as unknown as Loose,
  habits: habitsService as unknown as Loose,
  incomes: incomesService as unknown as Loose,
  lenderTypes: lenderTypesService as unknown as Loose,
  lendings: lendingsService as unknown as Loose,
  notes: notesService as unknown as Loose,
  recurring: recurringService as unknown as Loose,
  reports: reportsService as unknown as Loose,
  savings: savingsService as unknown as Loose,
  sessions: sessionService as unknown as Loose,
  settings: settingsService as unknown as Loose,
  trend: trendService as unknown as Loose,
};
