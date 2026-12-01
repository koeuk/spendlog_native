// This catalog is shared by the editor, navigation and route guards. Database
// enforcement lives in 202611010003_user_permissions.sql.
const crud = (module, label) => [
    { value: `${module}.view`, label: `View ${label}` },
    { value: `${module}.create`, label: `Create ${label}` },
    { value: `${module}.update`, label: `Edit ${label}` },
    { value: `${module}.delete`, label: `Delete ${label}` },
];

export const PERMISSION_GROUPS = {
    Overview: [
        { value: 'dashboard.view', label: 'View dashboard' },
        { value: 'reports.view', label: 'View reports' },
        { value: 'chat.use', label: 'Use AI chat' },
    ],
    Expenses: [
        ...crud('expenses', 'own expenses'),
        { value: 'expenses.view_any', label: 'View all users’ expenses' },
        { value: 'expenses.update_any', label: 'Edit other users’ expenses' },
        { value: 'expenses.delete_any', label: 'Delete other users’ expenses' },
    ],
    Categories: [
        { value: 'categories.view', label: 'View categories' },
        { value: 'categories.create', label: 'Create categories' },
        { value: 'categories.manage', label: 'Edit and delete own categories' },
    ],
    Budgets: crud('budgets', 'own budgets'),
    Incomes: crud('incomes', 'own incomes and sources'),
    Savings: crud('savings', 'own savings'),
    Borrowings: crud('borrowings', 'own borrowings and repayments'),
    Notes: crud('notes', 'own notes and note types'),
    Habits: crud('habits', 'own habits and check-ins'),
    Settings: [
        { value: 'settings.view', label: 'View app settings and unpublished pages' },
        { value: 'settings.manage', label: 'Manage app settings, FAQs and pages' },
    ],
};

export const PERMISSIONS = Object.values(PERMISSION_GROUPS).flat().map(item => item.value);
export const DEFAULT_PERMISSIONS = PERMISSIONS.filter(value => ![
    'expenses.view_any', 'expenses.update_any', 'expenses.delete_any',
    'categories.manage', 'settings.view', 'settings.manage',
].includes(value));

export const PERMISSION_DEPENDENCIES = Object.fromEntries(PERMISSIONS.map(value => {
    const [module, action] = value.split('.');
    if (['view', 'use'].includes(action)) return [value, []];
    if (['update_any', 'delete_any'].includes(action)) return [value, ['expenses.view_any']];
    return [value, [`${module}.view`]];
}));

const LEGACY_ALIASES = {
    ...Object.fromEntries(['budgets', 'incomes', 'savings', 'borrowings', 'habits'].map(module => [
        `${module}.manage`, ['create', 'update', 'delete'].map(action => `${module}.${action}`),
    ])),
    'settings.branding': ['settings.view', 'settings.manage'],
    'settings.faq': ['settings.view', 'settings.manage'],
    'settings.pages': ['settings.view', 'settings.manage'],
};

export function normalizePermissions(values) {
    const selected = new Set();
    for (const value of Array.isArray(values) ? values : []) {
        for (const key of LEGACY_ALIASES[value] || [value]) {
            if (PERMISSIONS.includes(key)) selected.add(key);
        }
    }
    // Apply prerequisites transitively (e.g. edit any -> view any -> view).
    for (const key of selected) {
        for (const dependency of PERMISSION_DEPENDENCIES[key]) selected.add(dependency);
    }
    return PERMISSIONS.filter(key => selected.has(key));
}

export function togglePermissions(values, keys, checked) {
    const selected = new Set(normalizePermissions(values));
    for (const key of keys) checked ? selected.add(key) : selected.delete(key);
    if (!checked) {
        let changed;
        do {
            changed = false;
            for (const key of selected) {
                if (PERMISSION_DEPENDENCIES[key].some(dependency => !selected.has(dependency))) {
                    selected.delete(key);
                    changed = true;
                }
            }
        } while (changed);
    }
    return normalizePermissions([...selected]);
}

export function canAccess(profile, permission) {
    if (!profile || profile.status !== 'active') return false;
    if (['admin', 'super_admin'].includes(profile.role)) return true;
    return normalizePermissions(profile.permissions).includes(permission);
}

export function routePermission(name) {
    if (name === 'dashboard') return 'dashboard.view';
    if (name === 'chat.index') return 'chat.use';
    if (name === 'reports.index') return 'reports.view';
    const [module, ...parts] = String(name || '').split('.');
    if (['expenses', 'budgets', 'incomes', 'savings', 'borrowings', 'notes', 'categories', 'habits'].includes(module)) {
        const action = parts.at(-1);
        if (action === 'create') return `${module}.create`;
        if (action === 'edit') return module === 'categories' ? 'categories.manage' : `${module}.update`;
        return `${module}.view`;
    }
    if (module === 'recurring') {
        const action = parts.at(-1);
        if (action === 'create') return 'expenses.create';
        if (action === 'edit') return 'expenses.update';
        return 'expenses.view';
    }
    if (['branding', 'colors', 'spending', 'faqs', 'pages'].includes(module) && name !== 'pages.show') {
        return parts.at(-1) === 'create' || name === 'faqs.edit' ? 'settings.manage' : 'settings.view';
    }
    return null;
}
