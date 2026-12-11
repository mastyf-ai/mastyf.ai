/** Options for the single pilot / contact form (shared by the form and /api/v1/contact). */
export const INTERESTS = [
  'Not sure yet',
  'Agent Action Audit',
  'Pilot (2 weeks free, shadow mode)',
  'Foresight-L API access',
  'Shield (protect agent tool calls)',
  'Authority (damage ceilings)',
  'Enterprise / private deployment',
  'Just join the Foresight-L 1B waitlist',
] as const;
/** Choosing this interest turns the form into the short waitlist sign-up (posts to /api/v1/waitlist instead). */
export const WAITLIST_ONLY: Interest = 'Just join the Foresight-L 1B waitlist';
export type Interest = (typeof INTERESTS)[number];
/** ?interest= shortcuts used by product and pricing pages. */
export const INTEREST_KEYS: Record<string, Interest> = {
  audit: 'Agent Action Audit',
  pilot: 'Pilot (2 weeks free, shadow mode)',
  foresight: 'Foresight-L API access',
  api: 'Foresight-L API access',
  shield: 'Shield (protect agent tool calls)',
  authority: 'Authority (damage ceilings)',
  enterprise: 'Enterprise / private deployment',
  all: 'Pilot (2 weeks free, shadow mode)',
  waitlist: 'Just join the Foresight-L 1B waitlist',
};
