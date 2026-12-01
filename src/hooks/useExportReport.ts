import { useMutation } from '@tanstack/react-query';

import { reportRows, type ReportParams } from '@/api/endpoints/reports';
import type { ExportFormat } from '@/types/api';
import { shareCsv } from '@/utils/csv';

interface ExportRequest {
  format: ExportFormat;
  params: Omit<ReportParams, 'page' | 'per_page'>;
  /** Names the file: `spendlog-2026-07.csv`. */
  anchor: string;
}

/** Every expense in the period as a CSV, built on the device and handed to the share sheet. */
async function exportReport({ params, anchor }: ExportRequest): Promise<void> {
  const rows = await reportRows(params);
  await shareCsv(
    `spendlog-${anchor || 'all'}.csv`,
    ['Date', 'Item', 'Category', 'Amount (USD)'],
    rows.map((row) => [row.spent_on, row.item, row.category, Number(row.price).toFixed(2)]),
  );
}

export function useExportReport() {
  return useMutation({ mutationFn: exportReport });
}
