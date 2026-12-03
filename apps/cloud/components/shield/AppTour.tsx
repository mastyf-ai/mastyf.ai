'use client';

import { useState } from 'react';

type V = 'allow' | 'block' | 'hold';
const TRACE: { agent: string; call: string; v: V; rule: string; ms: string }[] = [
  { agent: 'claude-code', call: 'filesystem.read_file', v: 'allow', rule: 'policy', ms: '1.4 ms' },
  { agent: 'cursor', call: 'terminal.run_command', v: 'block', rule: 'Download and run', ms: '1.6 ms' },
  { agent: 'claude', call: 'github.create_issue', v: 'block', rule: 'Prompt injection', ms: '2.0 ms' },
  { agent: 'claude-code', call: 'postgres.query', v: 'allow', rule: 'policy', ms: '1.3 ms' },
  { agent: 'windsurf', call: 'payments.issue_refund', v: 'hold', rule: 'Amount does not match the request', ms: '—' },
  { agent: 'cursor', call: 'fetch.get → answer', v: 'block', rule: 'Instruction hidden in a tool result', ms: '—' },
  { agent: 'claude', call: 'filesystem.list_directory', v: 'allow', rule: 'policy', ms: '1.2 ms' },
];
const MARK = { allow: '●', block: '×', hold: '▲' } as const;

const RULES = [
  { name: 'Block secret files (.env, id_rsa, *.pem)', action: 'block' },
  { name: 'Block download-and-run in shell commands', action: 'block' },
  { name: 'Hold payments over $500 for approval', action: 'hold' },
  { name: 'Block writes outside the project folder', action: 'block' },
  { name: 'Allow read-only database queries', action: 'allow' },
];

const ASK = [
  { q: 'What did Shield block today?', a: '3 calls. Two prompt-injection attempts in GitHub issue text from Claude Desktop, and one download-and-run command from Cursor. Open Activity → Blocked to see each one.', src: 'From this PC’s records' },
  { q: 'Is Claude Code fully protected?', a: 'Yes. Both of its MCP servers start through Shield, and the hook for its own shell commands and file edits is installed.', src: 'From this PC’s records' },
  { q: 'Write a rule that holds refunds over $200', a: 'Here is a draft. Review it in Policy → Test & Simulate before you turn it on:\n\n- tool: payments.issue_refund\n  when: { amount: { gt: 200 } }\n  action: hold', src: 'Written by your model (your own API key)' },
];

const TABS = ['Home', 'Activity', 'Policy', 'Servers', 'Ask Mastyf'] as const;
type Tab = (typeof TABS)[number];

/** A guided look at the Shield desktop app: the same screens, with sample data. */
export function AppTour() {
  const [tab, setTab] = useState<Tab>('Home');
  const [filter, setFilter] = useState<'all' | V>('all');
  const [rules, setRules] = useState(() => RULES.map(() => true));
  const [ask, setAsk] = useState(0);
  const rows = TRACE.filter((r) => filter === 'all' || r.v === filter);

  return (
    <div className="sh-app">
      <div className="sh-app__chrome" aria-hidden="true">
        <span /><span /><span />
        <b>Mastyf Shield</b>
        <em>Sample data</em>
      </div>
      <div className="sh-app__body">
        <nav className="sh-app__side" aria-label="Shield screens">
          {TABS.map((t) => (
            <button key={t} type="button" className={t === tab ? 'is-on' : ''} onClick={() => setTab(t)} aria-pressed={t === tab}>{t}</button>
          ))}
        </nav>

        <div className="sh-app__main" key={tab}>
          {tab === 'Home' && (
            <>
              <p className="sh-app__verdict">Partly protected</p>
              <p className="sh-app__sentence">9 of 10 MCP servers across 6 agents run through Shield; one was added to Windsurf by hand. 3 calls were stopped today and 1 is waiting for you.</p>
              <div className="sh-app__figs">
                <div><strong>1,284</strong><span>checked</span></div>
                <div><strong>1,262</strong><span>allowed</span></div>
                <div><strong>4</strong><span>held</span></div>
                <div><strong>18</strong><span>blocked</span></div>
              </div>
              <span className="sh-label">Live decisions</span>
              <ul className="sh-trace">
                {TRACE.slice(0, 5).map((r, i) => (
                  <li key={i} className={`v-${r.v}`}><span>{r.agent}</span><code>{r.call}</code><b>{MARK[r.v]} {r.v.toUpperCase()}</b><em>{r.rule}</em><i>{r.ms}</i></li>
                ))}
              </ul>
            </>
          )}

          {tab === 'Activity' && (
            <>
              <div className="sh-chips" role="group" aria-label="Filter decisions">
                {(['all', 'block', 'hold', 'allow'] as const).map((f) => (
                  <button key={f} type="button" className={f === filter ? 'is-on' : ''} onClick={() => setFilter(f)} aria-pressed={f === filter}>
                    {f === 'all' ? 'All' : f === 'block' ? 'Blocked' : f === 'hold' ? 'Held' : 'Allowed'}
                  </button>
                ))}
              </div>
              <ul className="sh-trace sh-trace--full">
                {rows.map((r, i) => (
                  <li key={i} className={`v-${r.v}`}><span>{r.agent}</span><code>{r.call}</code><b>{MARK[r.v]} {r.v.toUpperCase()}</b><em>{r.rule}</em><i>{r.ms}</i></li>
                ))}
              </ul>
              <p className="sh-app__hint">Open any request to see its path and what blocked it. Every row is a hash-chained receipt you can export.</p>
            </>
          )}

          {tab === 'Policy' && (
            <>
              <div className="sh-app__band">
                <div><span className="sh-label">Mode</span><strong>Block</strong></div>
                <div><span className="sh-label">Rules on</span><strong>{rules.filter(Boolean).length} of {RULES.length}</strong></div>
                <div><span className="sh-label">Your edits</span><strong>Kept on update</strong></div>
              </div>
              <ul className="sh-rules">
                {RULES.map((r, i) => (
                  <li key={r.name} className={rules[i] ? '' : 'is-off'}>
                    <span className={`sh-pill sh-pill--${r.action}`}>{r.action}</span>
                    <span>{r.name}</span>
                    <button type="button" role="switch" aria-checked={rules[i]} aria-label={`Turn rule ${rules[i] ? 'off' : 'on'}: ${r.name}`}
                      className="sh-mini" onClick={() => setRules((x) => x.map((y, j) => (j === i ? !y : y)))}><span /></button>
                  </li>
                ))}
              </ul>
              <p className="sh-app__hint">Write a rule in plain words, then try any tool call against it in Test &amp; Simulate before it goes live.</p>
            </>
          )}

          {tab === 'Servers' && (
            <>
              <ul className="sh-srv">
                {[
                  ['Claude Code', 'postgres', 'Protected'], ['Claude Code', 'linear', 'Protected · web address'], ['Cursor', 'filesystem', 'Protected'],
                  ['Cursor', 'sentry', 'Protected · web address'], ['Claude Desktop', 'github', 'Protected'], ['VS Code', 'playwright', 'Protected'],
                  ['Windsurf', 'scratch-db', 'Direct'],
                ].map(([a, s, st]) => (
                  <li key={a + s}><span>{a}</span><code>{s}</code><b className={st === 'Direct' ? 'is-direct' : ''}>{st}</b></li>
                ))}
              </ul>
              <p className="sh-app__hint">Add server asks one question per step, refuses a blank command or a <code>{'${…}'}</code> placeholder, and writes the server into the agent’s own settings already wrapped, with a backup.</p>
            </>
          )}

          {tab === 'Ask Mastyf' && (
            <>
              <div className="sh-chips" role="group" aria-label="Questions">
                {ASK.map((x, i) => <button key={x.q} type="button" className={i === ask ? 'is-on' : ''} onClick={() => setAsk(i)} aria-pressed={i === ask}>{x.q}</button>)}
              </div>
              <div className="sh-ask">
                <p className="sh-ask__q">{ASK[ask].q}</p>
                <pre className="sh-ask__a">{ASK[ask].a}</pre>
                <span className="sh-ask__src">{ASK[ask].src}</span>
              </div>
              <p className="sh-app__hint">Answers say whether a model wrote them or they came from this PC’s records. Your AI key is encrypted with the operating system’s key store, and Ask Mastyf never picks up a key set elsewhere.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
