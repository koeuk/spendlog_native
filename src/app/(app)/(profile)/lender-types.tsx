import { Landmark } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { Card } from '@/components/Card';
import { CategoryBadge } from '@/components/CategoryBadge';
import { Fab } from '@/components/Fab';
import { Header } from '@/components/Header';
import { ListRow } from '@/components/ListRow';
import { RequirePermission } from '@/components/RequirePermission';
import { Screen } from '@/components/Screen';
import { useSheet } from '@/components/Sheet';
import { EmptyState, ErrorState, SkeletonCard } from '@/components/States';
import { useDeleteLenderType, useLenderTypes } from '@/hooks/borrowings';
import { useConfirmDelete } from '@/hooks/useConfirmDelete';
import { useT } from '@/i18n';
import { LenderTypeSheet } from '@/sheets/LenderTypeSheet';
import { useCan } from '@/store/permissions';
import { layout } from '@/theme/tokens';
import type { LenderTypeOption } from '@/types/api';

/** Who you borrow from, by kind: the six built-ins (renamable per account) and your own. */
function LenderTypesScreen() {
  const t = useT();
  const types = useLenderTypes();
  const canCreate = useCan('borrowings.create');
  const canEdit = useCan('borrowings.update');
  const canDelete = useCan('borrowings.delete');
  const remove = useDeleteLenderType();
  const confirmDelete = useConfirmDelete();
  const sheet = useSheet();
  const [editing, setEditing] = useState<LenderTypeOption | null>(null);

  const open = (type: LenderTypeOption | null) => {
    setEditing(type);
    sheet.present();
  };

  return (
    <>
      <Screen
        scroll
        refreshing={types.isRefetching && !types.isPending}
        onRefresh={() => void types.refetch()}
        bottomInset={canCreate ? layout.fabClearance : 0}
        contentContainerStyle={styles.content}
        header={<Header title={t('Lender types')} back />}>
        {types.isPending ? (
          <SkeletonCard lines={5} />
        ) : types.isError ? (
          <Card>
            <ErrorState error={types.error} onRetry={() => void types.refetch()} compact />
          </Card>
        ) : (types.data ?? []).length === 0 ? (
          <EmptyState icon={Landmark} title={t('No lender types')} />
        ) : (
          <Card padded={false} style={styles.card}>
            {(types.data ?? []).map((type, index, all) => (
              <ListRow
                key={type.id}
                leading={<CategoryBadge color={String(type.color)} icon={type.icon} size={38} />}
                title={type.label}
                subtitle={type.default ? t('Built-in') : t('Custom')}
                chevron={canEdit}
                divider={index < all.length - 1}
                onPress={canEdit ? () => open(type) : undefined}
                onLongPress={canDelete && !type.default ? () => void confirmDelete({ title: 'Remove this lender type?', message: 'Borrowings already filed under it keep their type and amounts.', confirmLabel: 'Remove', success: 'Lender type removed.', run: () => remove.mutateAsync(type.id) }) : undefined}
              />
            ))}
          </Card>
        )}
      </Screen>
      {canCreate ? <Fab onPress={() => open(null)} accessibilityLabel={t('New lender type')} /> : null}
      {canCreate || canEdit ? <LenderTypeSheet sheetRef={sheet.ref} type={editing} /> : null}
    </>
  );
}

export default function GatedLenderTypesScreen() {
  return (
    <RequirePermission permission="borrowings.view" title="Lender types">
      <LenderTypesScreen />
    </RequirePermission>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingTop: 4 },
  card: { paddingHorizontal: 14 },
});
