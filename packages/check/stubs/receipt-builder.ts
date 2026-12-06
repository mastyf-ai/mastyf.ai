// The free check service writes no receipts and keeps no signing key on the user's machine.
export function receiptsEnabled(): boolean { return false; }
export function buildReceipt(): never { throw new Error('receipts are not part of the free check service'); }
export function pruneReceipts(): number { return 0; }

/** Marks this as the free service's stand-in (checked by the tests). */
export const __mastyfCheckStub = true;
