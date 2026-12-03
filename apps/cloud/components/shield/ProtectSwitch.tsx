'use client';

import { useState } from 'react';
import { AGENTS } from './data';

/** What a local server entry looks like before and after Shield wraps it (shape of the real wrapped entry). */
function entry(name: string, on: boolean) {
  if (!on) {
    return `"${name}": {
  "command": "npx",
  "args": ["-y", "@modelcontextprotocol/server-${name}"]
}`;
  }
  return `"${name}": {
  "command": "…/Mastyf Shield/node",
  "args": ["…/launcher", "proxy",
           "--config", "…/servers/${name}.json",
           "--policy", "…/policy.yaml",
           "--blocking-mode", "block"],
  "_mastyf": {
    "managed": true,
    "original_command": "npx",
    "original_sha256": "9f2c…e41a"
  }
}`;
}

/**
 * Shield finds the agents on this computer and, with one switch, starts their MCP servers through itself.
 * Pick an agent to see its settings entry change; switch protection off and the original comes back.
 */
export function ProtectSwitch() {
  const [on, setOn] = useState(false);
  const [sel, setSel] = useState(AGENTS[0].id);
  const a = AGENTS.find((x) => x.id === sel)!;
  const local = a.servers.find((s) => s.kind === 'local') ?? a.servers[0];
  const count = AGENTS.reduce((n, x) => n + x.servers.length, 0);

  return (
    <div className={`sh-protect ${on ? 'is-on' : ''}`}>
      <div className="sh-protect__bar">
        <div>
          <span className="sh-label">Home</span>
          <p className="sh-protect__verdict">{on ? 'Protected' : 'Not protected'}</p>
          <p className="sh-protect__line">
            {on
              ? `${AGENTS.length} agents, ${count} MCP servers routed through Shield. Every call is checked and recorded.`
              : `Found ${AGENTS.length} agents and ${count} MCP servers on this computer. Nothing has been changed yet.`}
          </p>
        </div>
        <button type="button" className="sh-switch" role="switch" aria-checked={on} onClick={() => setOn((x) => !x)}>
          <span className="sh-switch__track"><span className="sh-switch__knob" /></span>
          <span>Route MCP servers through Shield</span>
        </button>
      </div>

      <div className="sh-protect__grid">
        <ul className="sh-agents" aria-label="Agents found on this computer">
          {AGENTS.map((x) => (
            <li key={x.id}>
              <button type="button" className={x.id === sel ? 'is-on' : ''} onClick={() => setSel(x.id)} aria-pressed={x.id === sel}>
                <span className="sh-agents__name">{x.name}</span>
                <span className="sh-agents__servers">
                  {x.servers.map((s) => (
                    <span key={s.name} className={`sh-tag ${on ? 'sh-tag--on' : ''}`}>
                      {s.name}
                      <small>{on ? (s.kind === 'url' ? 'Protected · web address' : 'Protected') : s.kind === 'url' ? 'Web address' : 'Direct'}</small>
                    </span>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="sh-diff">
          <div className="sh-diff__head">
            <span className="sh-label">{a.name} · <code>{a.file}</code></span>
            <span className={`sh-pill sh-pill--${on ? 'allow' : 'wait'}`}>{on ? 'wrapped' : 'original'}</span>
          </div>
          <pre key={`${sel}-${on}`} className="sh-diff__code">{entry(local.name, on)}</pre>
          <ul className="sh-diff__notes">
            {on ? (
              <>
                <li>A timestamped backup of <code>{a.file}</code> was saved next to it first.</li>
                <li>Your licence token stays in Shield’s own files, never in the agent’s settings, which get synced and pasted around.</li>
                {a.servers.some((s) => s.kind === 'url') && <li>Web-address servers are reached through a local bridge, so they are checked too.</li>}
                {a.hook && <li>A hook also checks {a.name}’s own shell commands and file reads and writes.</li>}
                <li>A server you add from Shield’s Add server form is written into {a.name}’s settings already wrapped, so it is protected from its first run.</li>
              </>
            ) : (
              <>
                <li>Shield reads the agents’ settings to list them. It changes nothing until you switch protection on.</li>
                <li>Switching off later puts every original entry back. Entries you edited yourself in the meantime are left alone.</li>
              </>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
