import type { Role } from '@/types/api';
export const TOKEN_COOKIE = 'pos_token';
export const ROUTES = { login: '/login', register: '/register', orders: '/orders', kitchen: '/kitchen' } as const;
export const homeFor = (role: Role) => (role === 'kitchen' ? ROUTES.kitchen : ROUTES.orders);
export const LATE_TICKET_MS = 10 * 60 * 1000;
// Category tile colours (letter colour, tint). Cycles when a restaurant has more categories.
export const CATEGORY_THEMES = [
  { a: 'var(--pos-color-b45309)', t: 'var(--pos-color-fef3c7)' }, { a: 'var(--pos-color-047857)', t: 'var(--pos-color-d1fae5)' }, { a: 'var(--pos-color-c2410c)', t: 'var(--pos-color-ffedd5)' },
  { a: 'var(--pos-color-be185d)', t: 'var(--pos-color-fce7f3)' }, { a: 'var(--pos-color-0369a1)', t: 'var(--pos-color-e0f2fe)' }, { a: 'var(--pos-color-6d28d9)', t: 'var(--pos-color-ede9fe)' }
];
export const themeAt = (i: number) => CATEGORY_THEMES[i % CATEGORY_THEMES.length];
