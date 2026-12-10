import { Metadata } from 'next';
import Link from 'next/link';
import { SiteNav } from '@/components/SiteNav';
import { PageHero } from '@/components/site/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { GITHUB_REPO_URL } from '@/lib/github-links';
import { safeAuth } from '@/lib/safe-auth';
import '../landing.css';

export const metadata: Metadata = {
  title: 'Developers & Quickstart — Mastyf AI Agent Security Platform',
  description:
    'Protect your first AI agent in under 10 minutes with the free Mastyf library: npm install @mastyf_ai/guard or pip install mastyf-ai. Every tool call checked before it runs, on your own machine.',
};

export default async function DevelopersPage() {
  const session = await safeAuth();

  const steps = [
    {
      num: '1',
      title: 'Install the Free Library',
      code: 'npm install @mastyf_ai/guard\n\n# Python instead:\npip install mastyf-ai',
    },
    {
      num: '2',
      title: 'See a Check Work',
      code: `npx @mastyf_ai/check test read_file '{"path":"/etc/passwd"}'\n# "decision": "block", "rule": "semantic-path-guard"  (exit code 2)`,
    },
    {
      num: '3',
      title: "Wrap Your Agent's Tools",
      code: "// Mastra: '@mastyf_ai/guard/mastra'   OpenAI Agents SDK: '@mastyf_ai/guard/openai-agents'\nimport { guardTools } from '@mastyf_ai/guard/langchain';\n\nconst agent = createReactAgent({ llm, tools: guardTools([search, readFile]) });\n// Every call is checked before it runs, every result before the model reads it.\n// The checks start on your machine by themselves; nothing is sent to Mastyf.",
    },
    {
      num: '4',
      title: 'Or Put the Checks in Front of an MCP Server',
      code: '// claude_desktop_config.json or .cursor/mcp.json\n{\n  "mcpServers": {\n    "github": {\n      "command": "npx",\n      "args": [\n        "-y", "@mastyf_ai/check", "proxy", "--",\n        "npx", "-y", "@modelcontextprotocol/server-github"\n      ]\n    }\n  }\n}',
    },
  ];

  return (
    <div className="landing">
      <SiteNav session={!!session} overlay />
      <PageHero media="page-developers" size="compact" kicker="Developers" title="Protect your first agent in under ten minutes" lead="Install the free library, wrap your agent's tools, and every call is checked before it runs." />
      <main className="page-main">
        <div className="lp-section">

          <div className="lp-quickstart-steps max-w-4xl mx-auto my-8 flex flex-col gap-6">
            {steps.map((st) => (
              <div key={st.num} className="card p-6">
                <div className="flex items-center gap-3 mb-3">
                  <span className="w-8 h-8 rounded-full bg-amber-400/20 text-amber-400 font-bold flex items-center justify-center text-sm">
                    {st.num}
                  </span>
                  <h3 className="text-lg font-bold text-white m-0">{st.title}</h3>
                </div>
                <pre className="bg-slate-950/80 p-4 rounded-lg border border-slate-800 text-xs font-mono text-emerald-400 overflow-x-auto leading-relaxed">
                  <code>{st.code}</code>
                </pre>
              </div>
            ))}
          </div>

          <div className="card max-w-4xl mx-auto p-8 text-center mt-10">
            <h3 className="text-xl font-bold text-white mb-2">Explore the Open-Source Repository</h3>
            <p className="text-sm muted mb-6">
              The check engine, the YAML policy engine, the npm and Python libraries, test fixtures and documentation
              are all public on GitHub.
            </p>
            <div className="flex justify-center gap-4 flex-wrap">
              <a
                href={GITHUB_REPO_URL}
                className="btn btn-primary btn-pill"
                target="_blank"
                rel="noopener noreferrer"
              >
                View on GitHub (AGPL-3.0) →
              </a>
              <Link href="/pricing" className="btn btn-secondary btn-pill">
                Explore Enterprise Features &amp; Support
              </Link>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
