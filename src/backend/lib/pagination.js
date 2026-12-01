export function paginationParams(page = 1, perPage = 25) {
    const currentPage = Math.max(1, Math.floor(Number(page)) || 1);
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(perPage)) || 25));
    return { page: currentPage, perPage: pageSize, from: (currentPage - 1) * pageSize, to: currentPage * pageSize - 1 };
}

export function paginationMeta(total, params, path, query = {}, returnedCount = params.perPage) {
    const lastPage = Math.max(1, Math.ceil(total / params.perPage));
    const url = (page) => `${path}?${new URLSearchParams({ ...query, page: String(page), per_page: String(params.perPage) })}`;
    return {
        total,
        per_page: params.perPage,
        per_page_options: [10, 25, 50, 100],
        current_page: params.page,
        last_page: lastPage,
        from: returnedCount ? params.from + 1 : 0,
        to: returnedCount ? params.from + returnedCount : 0,
        prev_page_url: params.page > 1 ? url(params.page - 1) : null,
        next_page_url: params.page < lastPage ? url(params.page + 1) : null,
    };
}
