#!/usr/bin/env node
/**
 * The open-source-to-paid funnel, from funnel_events: how many machines or workspaces reached each
 * stage, in funnel order, with the last 7 days alongside.
 *   DATABASE_URL=… node scripts/funnel-report.mjs
 */
import postgres from 'postgres';

const STAGES = [
  'connected', 'certified_check', 'damage_map', 'shadow_enabled', 'first_shadow_verdict', 'first_would_block',
  'weekly_report', 'compliance_pack', 'ci_check', 'shield_handoff', 'foresight_key', 'second_user', 'paid',
];

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Set DATABASE_URL');
  process.exit(1);
}
const sql = postgres(url, { max: 1 });
try {
  const rows = await sql`
    SELECT stage, count(*)::int AS subjects, count(DISTINCT owner_id)::int AS owners,
           count(*) FILTER (WHERE first_at >= now() - interval '7 days')::int AS last7d
    FROM funnel_events GROUP BY stage
  `;
  const by = new Map(rows.map((r) => [r.stage, r]));
  console.log('stage'.padEnd(22), 'reached'.padStart(8), 'workspaces'.padStart(11), 'last 7d'.padStart(8));
  for (const s of STAGES) {
    const r = by.get(s) ?? { subjects: 0, owners: 0, last7d: 0 };
    console.log(s.padEnd(22), String(r.subjects).padStart(8), String(r.owners).padStart(11), String(r.last7d).padStart(8));
  }
} catch (err) {
  console.error(/funnel_events/.test(String(err)) ? 'No funnel data yet (the table is created on first use).' : String(err));
  process.exitCode = 1;
} finally {
  await sql.end();
}
