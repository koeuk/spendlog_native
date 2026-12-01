/** The colour swatches the web app offers (`budget/.../Settings/Colors.vue`). */
export const BUTTON_PRESETS = [
  { value: '#10b981', label: 'Emerald', is_default: true },
  { value: '#06b6d4', label: 'Cyan', is_default: false },
  { value: '#3b82f6', label: 'Blue', is_default: false },
  { value: '#6366f1', label: 'Indigo', is_default: false },
  { value: '#8b5cf6', label: 'Violet', is_default: false },
  { value: '#ec4899', label: 'Pink', is_default: false },
  { value: '#f43f5e', label: 'Rose', is_default: false },
  { value: '#f59e0b', label: 'Amber', is_default: false },
];

export const BODY_PRESETS = [
  { value: '#f8fafc', label: 'Clean White' },
  { value: '#f3f4f6', label: 'Soft Gray' },
  { value: '#f5f5f5', label: 'Neutral' },
  { value: '#fafafa', label: 'Cloud' },
  { value: '#0a0a0a', label: 'Neon Dark' },
  { value: '#fff5f5', label: 'Rose Tint' },
  { value: '#fff9f0', label: 'Warm Peach' },
  { value: '#fffbeb', label: 'Soft Amber' },
  { value: '#f7fee7', label: 'Fresh Lime' },
  { value: '#ecfdf5', label: 'Soft Mint' },
  { value: '#f0fdfa', label: 'Teal Mist' },
  { value: '#eff6ff', label: 'Sky Blue' },
  { value: '#eef2ff', label: 'Cool Indigo' },
  { value: '#f5f3ff', label: 'Lavender' },
  { value: '#faf5ff', label: 'Soft Violet' },
  { value: '#fdf4ff', label: 'Light Fuchsia' },
  { value: '#fff1f2', label: 'Soft Pink' },
];

export const STOCK_BUTTON = '#10b981';
/** Near-white grounds read as the ambient look a client renders its own way. */
export const PLAIN_BODIES = new Set(['#f8fafc', '#ffffff', '#fafafa']);
