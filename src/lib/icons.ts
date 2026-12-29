/** Symbols a sloka can carry. Drawn by components/sloka-icon.tsx. */
export const SLOKA_ICONS = ["om", "lotus", "diya", "sun", "moon", "bell", "leaf", "mountain", "star", "feather", "book", "heart"] as const;
export type SlokaIconName = (typeof SLOKA_ICONS)[number];
