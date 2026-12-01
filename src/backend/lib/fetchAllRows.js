// Build a new query for each batch; callers provide a stable, unique ordering.
export async function fetchAllRows(buildQuery) {
    const rows = [];
    const batchSize = 500;
    for (let offset = 0; ; offset += batchSize) {
        const { data, error } = await buildQuery().range(offset, offset + batchSize - 1);
        if (error) throw error;
        rows.push(...(data || []));
        if (!data || data.length < batchSize) return rows;
    }
}
