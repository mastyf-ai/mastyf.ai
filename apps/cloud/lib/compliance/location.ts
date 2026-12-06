// GENERATED from src/growth/compliance/location.ts by scripts/sync-compliance.mjs. Edit the source, then re-run.
/**
 * Where a compliance pack's evidence is kept, for CERT-In Direction (iv) (logs within India). Pure: the
 * mastyf.ai dashboard uses an identical copy.
 */

export interface LocationCheck {
  /** Where the evidence is kept: this machine, or the mastyf.ai workspace's database. */
  storedAt: 'this machine' | 'mastyf.ai workspace';
  /** Region of the store when it can be read (cloud database host), else null. */
  region: string | null;
  timezone: string;
  /** India, as far as can be told: a database region in India, or the operator said so (--data-location IN). */
  inIndia: boolean | null;
  basis: string;
}

/** AWS / GCP / Azure region names in India, as they appear in database host names. */
const INDIA_REGION = /(ap-south-[12]|asia-south[12]|centralindia|southindia|westindia|jioindia|mumbai|hyderabad|\bbom\d?\b|\bdel\d?\b)/i;

export function regionFromHost(host: string | null | undefined): string | null {
  if (!host) return null;
  const m = /\b(ap-south-[12]|asia-south[12]|centralindia|southindia|westindia|(?:us|eu|ap|sa|ca|me|af|il|mx)-(?:north|south|east|west|central|northeast|northwest|southeast|southwest)-\d)\b/i.exec(host);
  return m ? m[1]!.toLowerCase() : null;
}

export function locationCheck(opts: { storedAt: LocationCheck['storedAt']; host?: string | null; attested?: string | null; timezone?: string }): LocationCheck {
  const timezone = opts.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'unknown';
  const region = regionFromHost(opts.host);
  const attested = (opts.attested ?? '').trim().toUpperCase();
  if (region) {
    const inIndia = INDIA_REGION.test(region);
    return { storedAt: opts.storedAt, region, timezone, inIndia, basis: `database region ${region}` };
  }
  if (attested) {
    return { storedAt: opts.storedAt, region: null, timezone, inIndia: attested === 'IN', basis: `confirmed by the operator (data location ${attested})` };
  }
  return { storedAt: opts.storedAt, region: null, timezone, inIndia: null, basis: `not confirmed; this machine's time zone is ${timezone}` };
}
