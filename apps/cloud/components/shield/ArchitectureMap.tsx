'use client';

import { useState } from 'react';
import { NODES } from './data';

const byId = Object.fromEntries(NODES.map((n) => [n.id, n]));

function Node({ id, sel, onSel, tone }: { id: string; sel: string; onSel: (id: string) => void; tone?: 'core' | 'advice' | 'cloud' }) {
  const n = byId[id];
  return (
    <button type="button" className={`sh-node sh-node--${tone ?? 'plain'} ${sel === id ? 'is-on' : ''}`} style={tone === 'cloud' ? undefined : { gridArea: id }}
      onClick={() => onSel(id)} aria-pressed={sel === id}>
      <strong>{n.name}</strong>
      <span>{n.role}</span>
    </button>
  );
}

/**
 * Everything Shield runs, where it runs, and what each part is never allowed to do. The top row is the path a
 * tool call takes; select any part to read its job.
 */
export function ArchitectureMap() {
  const [sel, setSel] = useState('gateway');
  const n = byId[sel];
  return (
    <div className="sh-arch">
      <div className="sh-arch__map">
        <div className="sh-zone sh-zone--pc">
          <span className="sh-zone__label">On your computer</span>
          <div className="sh-arch__grid">
            <Node id="agents" sel={sel} onSel={setSel} />
            <span className="sh-wire sh-wire--a" aria-hidden="true"><i /></span>
            <Node id="proxy" sel={sel} onSel={setSel} tone="core" />
            <span className="sh-wire sh-wire--b" aria-hidden="true"><i /></span>
            <Node id="gateway" sel={sel} onSel={setSel} tone="core" />
            <span className="sh-wire sh-wire--c" aria-hidden="true"><i /><em>allow only</em></span>
            <div className="sh-node sh-node--tools" style={{ gridArea: 'tools' }}>
              <strong>Your MCP servers</strong>
              <span>Unchanged. They only ever receive allowed calls.</span>
            </div>
            <Node id="hooks" sel={sel} onSel={setSel} />
            <Node id="guard" sel={sel} onSel={setSel} tone="advice" />
            <Node id="ledger" sel={sel} onSel={setSel} />
            <Node id="app" sel={sel} onSel={setSel} />
          </div>
        </div>
        <div className="sh-zone sh-zone--cloud">
          <span className="sh-zone__label">mastyf.ai</span>
          <div className="sh-arch__cloud">
            <Node id="px" sel={sel} onSel={setSel} tone="cloud" />
            <Node id="records" sel={sel} onSel={setSel} tone="cloud" />
            <Node id="licence" sel={sel} onSel={setSel} tone="cloud" />
          </div>
        </div>
      </div>

      <div className="sh-arch__detail" key={n.id} aria-live="polite">
        <span className="sh-label">{n.where === 'pc' ? 'On your computer' : 'At mastyf.ai'}</span>
        <h3>{n.name}</h3>
        <p className="sh-arch__role">{n.role}</p>
        <p>{n.detail}</p>
        {n.never && <p className="sh-arch__never"><span>Never</span>{n.never}</p>}
      </div>
    </div>
  );
}
