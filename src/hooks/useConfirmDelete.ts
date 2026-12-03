import { apiErrorMessage } from '@/api/client';
import { useT } from '@/i18n';
import { toast } from '@/store/toast';
import { confirm } from '@/utils/confirm';

interface ConfirmDeleteOptions {
  /** Untranslated keys: the hook translates them. */
  title: string;
  message?: string;
  /** Defaults to "Delete"; "Remove" where the item only stops being offered. */
  confirmLabel?: string;
  success: string;
  run: () => Promise<unknown>;
}

/**
 * Ask, then delete: what a press-and-hold on any list row does. Same wording
 * and outcome as the item's own Delete button.
 */
export function useConfirmDelete() {
  const t = useT();
  return async ({ title, message, confirmLabel = 'Delete', success, run }: ConfirmDeleteOptions) => {
    const ok = await confirm({ title: t(title), message: message ? t(message) : undefined, confirmLabel: t(confirmLabel), destructive: true });
    if (!ok) return false;
    try {
      await run();
      toast(t(success), 'success');
      return true;
    } catch (error) {
      toast(t(apiErrorMessage(error)), 'error');
      return false;
    }
  };
}
