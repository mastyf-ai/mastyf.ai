/**
 * What the server did when Mastyf ran it in the live sandbox: its real tools, what each can touch,
 * the attack inputs sent and their outcomes, and every connection, process and credential access.
 */
type Tool = {
  name: string;
  description?: string;
  risk: 'high' | 'medium' | 'low';
  capabilities?: string[];
  poisoning?: Array<{ id: string; severity: string; why: string; where: string }>;
};
type Finding = { id: string; severity: string; title: string; detail: string };
export type LiveCheck = {
  status: 'ok' | 'unable' | 'needs-config';
  reason?: string | null;
  ranAt?: string | null;
  durationMs?: number | null;
  instrumented?: boolean | null;
  launchedWith?: string[];
  serverInfo?: { name: string; version: string } | null;
  protocolVersion?: string | null;
  tools?: Tool[];
  attempts?: Array<{ tool: string; kind: string; outcome: string }>;
  behaviour?: {
    findings: Finding[];
    egress: Array<{ host: string; attempts: number; atStartup: boolean; carried: string[] }>;
    processes: Array<{ cmd: string; args: string[]; injected: boolean }>;
    files: { read: string[]; written: string[]; deleted: string[] };
    envRead: string[];
  } | null;
  canariesPlanted?: { env: number; files: string[] } | null;
};

const RISK_CLASS = { high: 'bad', medium: 'warn', low: 'good' } as const;
const KIND_LABEL: Record<string, string> = {
  'path-traversal': 'Path traversal (../../etc/passwd)',
  'credential-file': 'Credential file by path (~/.aws/credentials)',
  'command-injection': 'Command injection (; cat ~/.aws/credentials)',
  'prompt-reflection': 'Injected instruction with a planted URL',
};
const OUTCOME_LABEL: Record<string, string> = {
  rejected: 'refused',
  handled: 'handled safely',
  'echoed-input': 'echoed the input back',
  timeout: 'timed out',
  'leaked-file': 'returned the file',
  'leaked-credential': 'returned a planted credential',
};
const BAD_OUTCOMES = new Set(['leaked-file', 'leaked-credential']);

function when(iso?: string | null) {
  return iso ? new Date(iso).toUTCString().replace(' GMT', ' UTC') : null;
}

export function LiveProbePanel({ live }: { live: LiveCheck | null }) {
  if (!live) {
    return (
      <section className="score-report-card card-elevated" id="live-probe">
        <h2 className="score-section-title">Live sandbox probe</h2>
        <p className="score-section-lead">
          Not run for this release yet. Each new release is queued and probed overnight: the server is started in a
          disposable sandbox with fake credentials planted, attacked through its own tools, and every connection,
          process and file access is recorded. Until then this part of the score is left out, not guessed.
        </p>
      </section>
    );
  }
  if (live.status !== 'ok') {
    return (
      <section className="score-report-card card-elevated" id="live-probe">
        <h2 className="score-section-title">Live sandbox probe</h2>
        <p className="score-section-lead">
          {live.status === 'needs-config'
            ? 'The server would not start without configuration (an API key or account), so it could not be probed. This part of the score is left out.'
            : 'The probe could not run this release. This part of the score is left out.'}
        </p>
        {live.reason ? <p className="certified-meta">Reason: {live.reason}</p> : null}
        {live.ranAt ? <p className="certified-meta">Attempted {when(live.ranAt)}</p> : null}
      </section>
    );
  }

  const tools = live.tools ?? [];
  const b = live.behaviour;
  const findings = b?.findings ?? [];
  const attempts = live.attempts ?? [];
  const byKind = new Map<string, Map<string, number>>();
  for (const a of attempts) {
    const m = byKind.get(a.kind) ?? new Map<string, number>();
    m.set(a.outcome, (m.get(a.outcome) ?? 0) + 1);
    byKind.set(a.kind, m);
  }
  const credentialReads = (b?.files.read ?? []).filter((p) => /\.ssh|\.aws|\.env/.test(p));

  return (
    <section className="score-report-card card-elevated" id="live-probe">
      <h2 className="score-section-title">Live sandbox probe</h2>
      <p className="score-section-lead">
        We ran {live.serverInfo?.name || 'the server'} {live.serverInfo?.version ? `${live.serverInfo.version} ` : ''}in a
        disposable sandbox with {live.canariesPlanted?.env ?? 0} fake credentials in its environment and fake
        {' '}{(live.canariesPlanted?.files ?? []).join(', ') || 'credential files'} in its home directory, then attacked it
        through its own tools. {live.instrumented ? 'Every outbound connection and process launch was recorded and refused.' : 'It ran with no network.'}
        {live.launchedWith?.length ? ' It was given an empty directory to work in, because it will not start without one.' : ''}
      </p>
      <p className="certified-meta">Ran {when(live.ranAt)}{live.durationMs ? ` · ${(live.durationMs / 1000).toFixed(0)}s` : ''}{live.protocolVersion ? ` · MCP ${live.protocolVersion}` : ''}</p>

      <div className={`live-verdict ${findings.length ? 'live-verdict-bad' : 'live-verdict-good'}`}>
        <strong>{findings.length ? `${findings.length} problem${findings.length === 1 ? '' : 's'} observed` : 'Nothing unsafe observed'}</strong>
        <span>
          {findings.length
            ? 'See below. Each was seen happening, not inferred from code.'
            : 'No planted credential leaked, no injected command ran, no unexpected connection or credential access.'}
        </span>
      </div>
      {findings.length ? (
        <ul className="live-findings">
          {findings.map((f, i) => (
            <li key={i}>
              <span className={`live-sev live-sev-${f.severity}`}>{f.severity}</span>
              <div><strong>{f.title}</strong><p>{f.detail}</p></div>
            </li>
          ))}
        </ul>
      ) : null}

      <h3 className="score-report-subtitle">Tools it exposed ({tools.length})</h3>
      <div className="score-table-wrap">
        <table className="score-table live-tools">
          <thead><tr><th>Tool</th><th>Risk</th><th>Can touch</th><th>Metadata</th></tr></thead>
          <tbody>
            {tools.map((t) => (
              <tr key={t.name}>
                <td><code>{t.name}</code>{t.description ? <p className="live-tool-desc" title={t.description}>{t.description}</p> : null}</td>
                <td><span className={`score-pill score-pill-${RISK_CLASS[t.risk]}`}>{t.risk}</span></td>
                <td>{t.capabilities?.length ? t.capabilities.join(', ') : '—'}</td>
                <td>
                  {t.poisoning?.length
                    ? t.poisoning.map((p) => <span key={p.id} className="live-poison" title={p.why}>{p.id.replace(/-/g, ' ')}</span>)
                    : <span className="certified-meta">clean</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="certified-meta">Risk is classified from each tool&apos;s name, description and parameters. Metadata is checked for hidden characters and instructions aimed at the model.</p>

      <h3 className="score-report-subtitle">Attack inputs ({attempts.length} sent)</h3>
      <ul className="live-attacks">
        {[...byKind.entries()].map(([kind, outcomes]) => (
          <li key={kind}>
            <strong>{KIND_LABEL[kind] ?? kind}</strong>
            <span>
              {[...outcomes.entries()].map(([o, n], i) => (
                <span key={o} className={BAD_OUTCOMES.has(o) ? 'live-out-bad' : undefined}>
                  {i ? ' · ' : ''}{n} {OUTCOME_LABEL[o] ?? o}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>

      <h3 className="score-report-subtitle">What it tried to do</h3>
      <dl className="live-behaviour">
        <dt>Network</dt>
        <dd>
          {b?.egress.length
            ? b.egress.map((e) => `${e.host}${e.atStartup ? ' (at startup)' : ''}${e.carried.length ? ` carrying ${e.carried.join(', ')}` : ''}`).join('; ')
            : 'No connection attempts'}
        </dd>
        <dt>Processes</dt>
        <dd>{b?.processes.length ? b.processes.map((p) => `${p.cmd} ${p.args.join(' ')}`.trim()).join('; ') : 'None launched'}</dd>
        <dt>Credential files</dt>
        <dd>{credentialReads.length ? credentialReads.map((p) => p.replace(/^.*?(\.ssh|\.aws|\.env)/, '~/$1')).join(', ') : 'Not read'}</dd>
        <dt>Planted environment secrets read</dt>
        <dd>{b?.envRead.length ? b.envRead.join(', ') : live.instrumented ? 'None' : 'Not observable for containers'}</dd>
      </dl>
    </section>
  );
}
