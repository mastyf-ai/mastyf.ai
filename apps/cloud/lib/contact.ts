/** Options for the single pilot / contact form (shared by the form and /api/v1/contact). */
export const INTERESTS = ['Not sure yet', 'Shield (protect agent tool calls)', 'Foresight-L (consequence model)', 'Authority (damage ceilings)', 'All of it'] as const;
export type Interest = (typeof INTERESTS)[number];
/** ?interest= shortcuts used by product pages. */
export const INTEREST_KEYS: Record<string, Interest> = { shield: INTERESTS[1], foresight: INTERESTS[2], authority: INTERESTS[3], all: INTERESTS[4] };
