import type { Metadata } from 'next';
import Link from 'next/link';
import { DocCode } from '@/components/docs/DocCode';
import { DocPage, DocSection } from '@/components/docs/DocPage';
import { FRAMEWORKS } from '@/lib/compliance/frameworks';

export const metadata: Metadata = {
  title: 'Compliance evidence — Mastyf docs',
  description:
    'A compliance evidence pack for AI agents: the EU AI Act, India’s DPDP Act and Rules, the RBI FREE-AI framework, the CERT-In Directions and SOC 2, provision by provision, against what Mastyf records.',
};

const CLI = `mastyf-ai compliance --open                    # this machine: HTML pack, opens in your browser
mastyf-ai compliance --data-location IN --open  # say where this machine is (CERT-In Direction (iv))
mastyf-ai compliance --framework soc2            # only some frameworks (soc2, eu-ai-act, dpdp, rbi-free-ai, cert-in)
mastyf-ai compliance --json > evidence.json     # the raw evidence and every assessment`;

export default function ComplianceDocs() {
  return (
    <DocPage slug="compliance">
      <DocSection id="what" title="What the pack is">
        <p>
          AI agents act through tools: they move money, change access, delete records and send data out. The rules that now
          apply to those actions ask for the same few things: records of what the AI did, people able to step in, security
          against manipulation, an inventory, incident reporting on a clock, and logs kept long enough, in the right place.
        </p>
        <p>
          The compliance pack takes each provision of five frameworks and shows, with numbers, what your Mastyf deployment
          already evidences, what is missing and how to close it. It is one page you can print to PDF and hand to an auditor or
          counsel. It is an evidence map, not legal advice: whether a provision applies depends on your organisation and use case.
        </p>
        <p>
          Every provision gets one of four statuses: <b>Evidenced</b>, <b>Partly evidenced</b>, <b>Gap</b> (with the fix), or{' '}
          <b>Your process</b> for duties no tool can prove, such as staff training or a board policy. Mastyf never marks those as met.
        </p>
      </DocSection>

      <DocSection id="provisions" title="Provisions covered">
        {FRAMEWORKS.map((f) => (
          <div key={f.id}>
            <h3>{f.name}</h3>
            <p className="dim">
              {f.instrument}. {f.scope}
            </p>
            <ul>
              {f.provisions.map((p) => (
                <li key={p.id}>
                  <b>{p.citation}</b> {p.title}: {p.obligation}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </DocSection>

      <DocSection id="evidence" title="What counts as evidence">
        <ul>
          <li>
            <b>Decision log.</b> Every tool call Mastyf checked, with server, tool, decision and rule. It is kept for 365 days by
            default, which meets the DPDP Rules (one year), CERT-In (180 days) and Art. 26(6) of the EU AI Act (six months).
          </li>
          <li>
            <b>Signed receipts, verified.</b> The proxy signs a receipt for every decision with the machine&apos;s Ed25519 key, chained to
            the one before. The pack verifies every chain against the stored public key, so an edited, removed or re-signed
            receipt shows up as a gap. Shield&apos;s hash-chained ledger and Foresight-L&apos;s signed receipts are verified the same way.
          </li>
          <li>
            <b>Controls before execution.</b> Policy rules that block or hold a call before it runs, and how often they did.
          </li>
          <li>
            <b>Inventory.</b> The MCP servers your agents use, with their Mastyf Certified scores.
          </li>
          <li>
            <b>Clock.</b> On each machine the pack measures the clock against the NIC and NPL time servers (samay1.nic.in,
            samay2.nic.in, time.nplindia.org) and reads which time server the machine uses (CERT-In Direction (i)).
          </li>
          <li>
            <b>Where logs are kept.</b> For a workspace, the database region; for a machine, what you confirm with{' '}
            <code>--data-location</code> (CERT-In Direction (iv)).
          </li>
          <li>
            <b>Incident clocks.</b> Every blocked action in the last 30 days, with when a CERT-In 6-hour and a DPDP 72-hour report
            would be due if it turns out to be reportable.
          </li>
        </ul>
        <p>Each pack carries a SHA-256 of its evidence; the JSON download holds exactly what that digest covers.</p>
      </DocSection>

      <DocSection id="run" title="Get a pack">
        <ul>
          <li>
            <b>Whole workspace</b> (Team and Enterprise): <Link href="/dashboard/compliance">Dashboard → Compliance</Link>. One pack for
            every connected machine, from the decisions they already send to mastyf.ai, with signed Foresight-L receipts verified.
          </li>
          <li>
            <b>Mastyf Shield</b>: <i>Agents → Compliance pack…</i> builds it for the machine, including Shield&apos;s ledger.
          </li>
          <li>
            <b>Open-source CLI</b> (free, any machine):
          </li>
        </ul>
        <DocCode code={CLI} label="Terminal" />
      </DocSection>

      <DocSection id="limits" title="Limits">
        <ul>
          <li>It evidences what Mastyf sees: AI agents acting through tools. Other AI systems in your organisation need their own records.</li>
          <li>
            RBI FREE-AI recommendations are cited by number from the Committee&apos;s report of 13 August 2025. Recommendations aimed at
            regulators, and those about policy and capacity, are not listed.
          </li>
          <li>A workspace pack cannot measure each machine&apos;s clock; run the CLI or Shield&apos;s Compliance item on each machine for that.</li>
          <li>Whether an event must be reported, and reporting it, stays with your incident-response team.</li>
          <li>
            SOC 2 is a report a licensed CPA firm issues after testing your controls. The pack maps the Trust Services Criteria that
            agents acting through tools touch (CC6, CC7, CC4.1, CC9.2, C1.2) to evidence your auditor can sample; it is not the report,
            and organisation-wide criteria (CC1–CC3, CC5, CC8) stay with your process. For a Type II period, keep the log at least as
            long as the period: 365 days by default covers a 12-month window.
          </li>
        </ul>
      </DocSection>
    </DocPage>
  );
}
