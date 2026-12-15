import { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { GuaranteesLimitationsSection } from '@/components/landing/GuaranteesLimitationsSection';
import { safeAuth } from '@/lib/safe-auth';
import '../landing.css';

export const metadata: Metadata = {
  title: 'Trust Center & Security Architecture — Mastyf',
  description:
    'Security architecture, privacy controls, compliance mappings, and threat modeling for the Mastyf AI Agent Security Platform.',
};

export default async function TrustPage() {
  const session = await safeAuth();

  const complianceStandards = [
    {
      framework: 'OWASP Top 10 for Agentic Applications (2026)',
      coverage: 'Self-assessed mapping',
      description:
        'Our own mapping (not an external audit) to Goal Hijacking (ASI01), Tool Misuse (ASI02), Identity Abuse (ASI03), and Cascading Failures (ASI05) through execution-boundary reference monitors.',
    },
    {
      framework: 'NIST Software Agent Security (2026)',
      coverage: 'Self-assessed mapping',
      description:
        'Addresses non-repudiation, granular delegation, and cryptographic auditability for autonomous software agents accessing tools and data stores.',
    },
    {
      framework: 'SOC 2 & ISO 27001 Control Mapping',
      coverage: 'Self-assessed mapping (no audit yet)',
      description:
        'Ed25519-signed, hash-chained decision receipts give auditors tamper-evident records of what was allowed or blocked. We have not been audited for SOC 2 or ISO 27001.',
    },
  ];

  return (
    <div className="landing">
      <SiteNav session={!!session} overlay />
      <PageHero media="page-trust" size="compact" kicker="Trust and compliance" title="Mastyf Trust Center" lead="How Mastyf protects your data, isolates execution environments and meets enterprise compliance standards." />
      <main className="page-main">
        <div className="lp-section">

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 my-10">
            <div className="card p-6">
              <span className="lp-pill text-xs mb-3 inline-block">Architecture</span>
              <h3 className="text-lg font-bold text-white mb-2">Zero-Trust Reference Monitor</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                The reference monitor operates as an independent out-of-band proxy. Compromise of the LLM or agent memory bus cannot bypass transport-level complete mediation.
              </p>
            </div>

            <div className="card p-6">
              <span className="lp-pill text-xs mb-3 inline-block">Privacy</span>
              <h3 className="text-lg font-bold text-white mb-2">Zero Payload Retention</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Mastyf Gateway evaluates payloads ephemerally in memory. Prompt text and tool arguments are never stored or transmitted to external servers without explicit policy configuration.
              </p>
            </div>

            <div className="card p-6">
              <span className="lp-pill text-xs mb-3 inline-block">Cryptography</span>
              <h3 className="text-lg font-bold text-white mb-2">Ed25519 Execution Receipts</h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Every authorization decision generates a signed, non-repudiable cryptographic receipt, ensuring that all agent actions can be independently audited.
              </p>
            </div>
          </div>

          <div className="my-10">
            <h3 className="text-xl font-bold text-white mb-4">Compliance Framework Alignment</h3>
            <div className="flex flex-col gap-4">
              {complianceStandards.map((st) => (
                <div key={st.framework} className="card p-6">
                  <div className="flex justify-between items-center mb-2">
                    <h4 className="text-white font-bold text-base m-0">{st.framework}</h4>
                    <span className="lp-pill lp-pill-gold text-xs">{st.coverage}</span>
                  </div>
                  <p className="text-xs text-slate-300 m-0 leading-relaxed">{st.description}</p>
                </div>
              ))}
            </div>
          </div>

          <GuaranteesLimitationsSection />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
