import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { getBudgetSummary } from '@/api/endpoints/budgets';
import { listHabits } from '@/api/endpoints/habits';
import { queryClient } from '@/api/queryClient';
import { svc } from '@/backend';
import { notifyApp } from '@/services/appNotifications';
import { observeNotifications, replaceReminders } from '@/services/deviceNotifications';
import { buildNotificationPlan } from '@/services/notificationPlan';
import { useNotificationStore } from '@/store/notifications';
import { needsEmailVerification, useSessionStore } from '@/store/session';
import { useLocaleStore } from '@/store/locale';
import { currentYm } from '@/utils/dates';

let scheduling = Promise.resolve();
function updateDeviceReminders() {
  // Serialize native operations and read the latest account after previous work.
  scheduling = scheduling.catch(() => {}).then(async () => {
    const state = useNotificationStore.getState();
    await replaceReminders(state.ready && state.preferences.phone ? state.owner : null, state.items.filter((item) => state.preferences[item.kind]));
  });
  void scheduling.catch(() => {});
}
export function useAppNotifications() {
  const owner = useSessionStore((s) => s.status === 'signed-in' && !needsEmailVerification(s.user) ? s.user?.uuid ?? null : null);
  const storeOwner = useNotificationStore((s) => s.owner);
  const ready = useNotificationStore((s) => s.ready);
  const preferences = useNotificationStore((s) => s.preferences);
  const locale = useLocaleStore((s) => s.locale);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => { void useNotificationStore.getState().activate(owner); }, [owner]);
  const source = useQuery({
    queryKey: ['notification-source', owner, currentYm(), locale],
    enabled: !!owner && ready && storeOwner === owner,
    queryFn: async () => {
      const [budgets, habits, debts] = await Promise.all([getBudgetSummary(currentYm()), listHabits(), svc.borrowings.list()]);
      return { budgets, habits, debts };
    },
    refetchInterval: 60_000,
  });
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30_000);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setClock(Date.now());
        void queryClient.invalidateQueries({ queryKey: ['notification-source'] });
        updateDeviceReminders();
      }
    });
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'success') void queryClient.invalidateQueries({ queryKey: ['notification-source'] });
    });
    return () => { clearInterval(timer); appState.remove(); unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!owner || storeOwner !== owner || !ready || !source.data) return;
    const now = new Date(clock);
    const plan = buildNotificationPlan(source.data.budgets, source.data.habits, source.data.debts, preferences, now);
    for (const item of plan.filter((item) => item.at <= clock)) notifyApp(owner, item);
    useNotificationStore.getState().reconcile(owner, plan.filter((item) => item.at > clock), clock);
  }, [owner, storeOwner, ready, source.data, preferences, clock]);
  useEffect(() => {
    const unsubscribe = useNotificationStore.subscribe((state, prev) => {
      if (state.owner !== prev.owner || state.ready !== prev.ready || state.items !== prev.items || state.preferences !== prev.preferences) updateDeviceReminders();
    });
    updateDeviceReminders();
    return unsubscribe;
  }, []);
  useEffect(() => {
    if (!owner || storeOwner !== owner || !ready) return;
    let disposed = false;
    let stop = () => {};
    void observeNotifications((notificationOwner, id) => {
      if (disposed || useNotificationStore.getState().owner !== notificationOwner) return;
      useNotificationStore.getState().markRead(id);
      router.push('/notifications');
    }).then((cleanup) => { if (disposed) cleanup(); else stop = cleanup; }).catch(() => {});
    return () => { disposed = true; stop(); };
  }, [owner, storeOwner, ready]);
}
