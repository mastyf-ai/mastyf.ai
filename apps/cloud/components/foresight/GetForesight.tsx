import { ArrowUpRight } from 'lucide-react';
import { FORESIGHT_POSTMAN_URL } from '@/lib/product-links';

const README = 'https://github.com/mastyf-ai/mastyf.ai/tree/main/packages/foresight-python#readme';

/** Every way to reach Foresight-L, with the one line it takes. All need an API key; the model runs on our servers. */
const CHANNELS = [
  { tag: 'Python', t: 'Python SDK', code: 'pip install mastyf-foresight', href: 'https://pypi.org/project/mastyf-foresight/', link: 'PyPI' },
  { tag: 'JavaScript', t: 'JavaScript SDK', code: 'npm install @mastyf_ai/foresight', href: 'https://www.npmjs.com/package/@mastyf_ai/foresight', link: 'npm' },
  { tag: 'MCP', t: 'MCP server', code: 'npx -y @mastyf_ai/foresight-mcp', href: 'https://registry.modelcontextprotocol.io/v0/servers?search=io.github.mastyf-ai/foresight', link: 'Official MCP Registry', note: 'Listed as io.github.mastyf-ai/foresight. Lets an agent ask before it acts; for enforcement use an SDK or a gateway.' },
  { tag: 'Claude Code', t: 'Mastyf Guard for Claude Code', code: '/plugin install mastyf-guard@mastyf', href: 'https://github.com/mastyf-ai/claude-plugins', link: 'Plugin on GitHub', note: 'First run /plugin marketplace add mastyf-ai/claude-plugins. A free, offline seatbelt against agent accidents: destructive commands and secret reads ask you first; secret leaks and remote shells are blocked. Not a full attack detector; add a key for Foresight-L on grey cases. New: /mastyf-guard:canaries plant adds decoy credentials, and any agent that tries to use or send them is blocked.' },
  { tag: 'Postman', t: 'Try every endpoint', code: 'Fork the collection, set apiKey', href: FORESIGHT_POSTMAN_URL, link: 'Public Postman collection' },
  { tag: 'LiteLLM', t: 'LiteLLM guardrail', code: 'api_base: https://api.mastyf.ai/v1/integrations/litellm', href: README, link: 'Setup', note: 'Generic Guardrail, modes pre_call and post_call.' },
  { tag: 'Portkey', t: 'Portkey guardrail', code: 'Webhook: https://api.mastyf.ai/v1/integrations/portkey', href: README, link: 'Setup', note: 'Native Portkey plugin submitted upstream; until it is merged, attach the webhook as an output guardrail.' },
];

export function GetForesight() {
  return (
    <div className="fsn-get" id="get">
      <h3>Get Foresight-L</h3>
      <p className="fsn-get__lead">Every route needs an API key from a plan above; the model runs on our servers and nothing is installed but a small client.</p>
      <div className="fsn-get__grid">
        {CHANNELS.map((c) => (
          <a key={c.t} className="fsn-get__card" href={c.href} target="_blank" rel="noopener noreferrer">
            <span>{c.tag}</span>
            <h4>{c.t}</h4>
            <code>{c.code}</code>
            {c.note ? <p>{c.note}</p> : null}
            <em>{c.link} <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" /></em>
          </a>
        ))}
      </div>
    </div>
  );
}
