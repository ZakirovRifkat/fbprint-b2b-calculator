/**
 * Иконки сайта. Контуры перенесены из `index.html` и `js/*.js` текущего сайта.
 * Сетка 24 × 24, только линии: заливки нет, цвет — `currentColor`.
 */
export type IconShape =
  { readonly path: string } | { readonly circle: readonly [cx: number, cy: number, r: number] };

export const ICONS = {
  plus: [{ path: 'M12 5v14M5 12h14' }],
  close: [{ path: 'M6 6l12 12M18 6 6 18' }],
  search: [{ path: 'm21 21-4.35-4.35m2.35-5.65a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z' }],
  trash: [
    {
      path: 'M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
    },
  ],
  eye: [{ path: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z' }, { circle: [12, 12, 3] }],
  'eye-off': [
    {
      path: 'M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
    },
  ],
  mail: [{ path: 'M4 6h16v12H4zM4 7l8 6 8-6' }],
  table: [{ path: 'M4 5h16v14H4zM4 10h16M4 15h16M10 10v9' }],
  download: [{ path: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14' }],
  upload: [{ path: 'M12 15V3m0 0-4 4m4-4 4 4M5 15v4h14v-4' }],
  'chevron-down': [{ path: 'm6 9 6 6 6-6' }],
  'check-circle': [{ circle: [12, 12, 9] }, { path: 'm8 12.5 2.8 2.8L16.5 9' }],
} as const satisfies Record<string, readonly IconShape[]>;

export type IconName = keyof typeof ICONS;

export const ICON_NAMES = Object.keys(ICONS) as IconName[];
