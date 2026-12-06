// The free check service keeps no local tool-list cache (that feeds `mastyf-ai damage` on a user's machine).
export function recordToolList(_server: string, _tools: unknown, _home?: string): void {}

/** Marks this as the free service's stand-in (checked by the tests). */
export const __mastyfCheckStub = true;
