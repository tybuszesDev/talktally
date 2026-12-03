// Design tokens from docs/DESIGN.md: the only colours, type sizes, weights, radius and spacing of
// the apps. The web apps use them through theme.css (Tailwind); the mobile app imports them here.
export const colors = {
  /** Page background. */
  background: '#FFFFFF',
  /** Subtle grouping: cards, table headers. */
  surface: '#FAFAFA',
  /** Hairline separators (1 px), used instead of shadows. */
  border: '#E5E5E5',
  /** Primary text and primary buttons. */
  text: '#0A0A0A',
  /** Secondary text (contrast about 5.3:1 on white). */
  textMuted: '#6B6B6B',
  /** The only colour: errors and destructive confirmations. */
  danger: '#B42318',
} as const;

/** Font sizes in px. */
export const fontSizes = { xs: 12, sm: 14, base: 16, lg: 20, xl: 24, '2xl': 32 } as const;

export const fontWeights = { normal: 400, medium: 500, semibold: 600 } as const;

/** Spacing grid in px: every margin and padding is a multiple. */
export const spacingUnit = 4;

/** Corner radius in px. */
export const radius = 6;

/** Longest animation in ms; only for changes that need explaining. */
export const maxMotionMs = 200;
