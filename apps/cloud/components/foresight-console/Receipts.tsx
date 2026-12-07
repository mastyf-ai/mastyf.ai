'use client';
import { useEffect, useMemo, useState } from 'react';
import type { PublicKey, Receipt } from '@/lib/foresight/console/types';
import { canonical, checkReceipt, importPublicKey, sha256Hex } from '@/lib/foresight/console/verify';
import { api, download, ErrorNote, fmt, Live, publicKey, short } from './kit';
import { useReceipts } from './useReceipts';
import { useVerified } from './Integrity';

export function Receipts() {
  const { receipts, error, updated } = useReceipts(5000, 5000);
  const res = useVerified(receipts);
  const [pkData, setPkData] = useState<PublicKey | null>(null);
  useEffect(() => {
    publicKey().then(setPkData, () => setPkData(null));
  }, []);
  const pk = { data: pkData };
  const [server, setServer] = useState<{ ok: boolean; receipts: number; error: string | null } | null>(null);
  const [cp, setCp] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const checks = res && 'checks' in res ? res.checks : [];
  const failed = checks.filter((c) => c.why);

  async function serverCheck() {
    setBusy('server');
    try {
      setServer(await api('verify-chain'));
    } catch (e) {
      setServer({ ok: false, receipts: 0, error: e instanceof Error ? e.message : String(e) });
    }
    setBusy(null);
  }
  async function checkpoint() {
    setBusy('cp');
    try {
      const c = await api<{ body: { seq: number; head: string; ts: string } }>('checkpoint', { method: 'POST', body: {} });
      download(`foresight-checkpoint-${c.body.seq}.json`, JSON.stringify(c, null, 2));
      setCp(`Checkpoint at receipt #${c.body.seq}, head ${short(c.body.head, 16)}, signed ${new Date(c.body.ts).toLocaleString()}. Keep it outside Mastyf.`);
    } catch (e) {
      setCp(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  }
  async function exportAll() {
    setBusy('export');
    const all: Receipt[] = [];
    let after = 0;
    try {
      for (let i = 0; i < 20; i++) {
        const { receipts: page } = await api<{ receipts: Receipt[] }>('receipts', { query: { after, limit: 5000 } });
        all.push(...page);
        if (page.length < 5000) break;
        after = page[page.length - 1].body.seq;
      }
      download(`foresight-receipts-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(all));
    } catch {
      /* the button reports nothing new; the error note above shows reachability */
    }
    setBusy(null);
  }

  return (
    <div className="dstack">
      <div className="fc-toolbar">
        <span className="dim">Every decision gets a receipt: signed with Mastyf’s Ed25519 key and chained to the one before, so no one, Mastyf included, can quietly edit, drop or reorder them.</span>
        <span className="fc-spacer" />
        <Live updated={updated} error={error} />
      </div>
      <ErrorNote error={error} />

      <section className="panel" aria-labelledby="fr-chain">
        <div className="panel__head">
          <h2 id="fr-chain" className="panel__title">
            Chain check, in this browser
          </h2>
          <span className="panel__meta">{res && 'unsupported' in res ? 'this browser has no Ed25519; use the offline verifier' : `${fmt(checks.length)} of the latest ${fmt(receipts.length)} receipts`}</span>
        </div>
        <div className={`fc-verdictline ${res && 'ok' in res ? (res.ok ? 'is-ok' : 'is-bad') : ''}`}>
          {!res ? 'Checking…' : 'unsupported' in res ? '—' : res.ok ? `✓ All ${fmt(checks.length)} receipts: contents match their hash, the hash carries a valid signature from key ${res.keyId}, and each points at the one before.` : `✕ ${failed.length ? `${fmt(failed.length)} receipt(s) fail. First: #${failed[0].seq}, ${failed[0].why}.` : `Gap in the chain before #${res.gaps[0]}.`}`}
        </div>
        <div className="fc-strip fc-strip--wide" aria-hidden="true">
          {checks.slice(-600).map((c) => (
            <i key={c.seq} className={c.why ? 'bad' : 'ok'} title={`#${c.seq} ${c.why ?? 'ok'}`} />
          ))}
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-sm" onClick={serverCheck} disabled={busy !== null}>
            {busy === 'server' ? 'Checking…' : 'Also ask the server to check the whole chain'}
          </button>
          {server ? <span className={server.ok ? 'fc-ok' : 'fc-x'}>{server.ok ? `✓ ${fmt(server.receipts)} receipts, unbroken from #1` : `✕ ${server.error}`}</span> : null}
        </div>
      </section>

      <div className="fc-grid2">
        <section className="panel" aria-labelledby="fr-cp">
          <div className="panel__head">
            <h2 id="fr-cp" className="panel__title">
              Signed checkpoints and export
            </h2>
          </div>
          <p className="dim">A checkpoint is the signed head of your chain right now. Store it somewhere Mastyf cannot write (your SIEM, a ticket, object storage with retention). If the chain were ever rewritten, it would no longer contain that head.</p>
          <div className="btn-row">
            <button type="button" className="btn btn-sm btn-primary" onClick={checkpoint} disabled={busy !== null}>
              {busy === 'cp' ? 'Signing…' : 'Download a signed checkpoint'}
            </button>
            <button type="button" className="btn btn-sm" onClick={exportAll} disabled={busy !== null}>
              {busy === 'export' ? 'Exporting…' : 'Export all receipts (JSON)'}
            </button>
          </div>
          {cp ? <p role="status">{cp}</p> : null}
          <p className="dim">
            Offline: <code>python -m mastyf_foresight.verify receipts.json --public-key key.json --checkpoint checkpoint.json</code>. No network needed and no trust in this page.
          </p>
        </section>
        <section className="panel" aria-labelledby="fr-key">
          <div className="panel__head">
            <h2 id="fr-key" className="panel__title">
              Mastyf’s public key
            </h2>
            <span className="panel__meta mono">{pk.data?.key_id}</span>
          
          </div>
          <pre className="envblock fc-pem">{pk.data?.public_key_pem ?? '…'}</pre>
          <p className="dim">
            Also served at <code>GET /v1/receipts/public-key</code>. Pin it: a receipt signed by any other key is not from Foresight-L.
          </p>
        </section>
      </div>

      <PasteVerify pk={pk.data} sample={receipts[receipts.length - 1]} />
      <TamperDemo pk={pk.data} r={receipts[receipts.length - 1]} />
    </div>
  );
}

function PasteVerify({ pk, sample }: { pk: PublicKey | null; sample?: Receipt }) {
  const [text, setText] = useState('');
  const [payload, setPayload] = useState('');
  const [out, setOut] = useState<string[] | null>(null);
  async function run() {
    const lines: string[] = [];
    let r: Receipt;
    try {
      r = JSON.parse(text);
      if (!r?.body || !r.hash || !r.sig) throw new Error();
    } catch {
      setOut(['✕ Paste a receipt as JSON: { "body": …, "hash": …, "sig": … }']);
      return;
    }
    if (!pk) return;
    const c = await checkReceipt(r, await importPublicKey(pk.public_key_b64), null);
    lines.push(c.hashOk ? '✓ The contents match the hash' : '✕ The contents do not match the hash: something was changed');
    lines.push(c.sigOk ? `✓ The hash is signed by ${pk.key_id}` : '✕ The signature is not valid for Mastyf’s key');
    lines.push(`Receipt #${r.body.seq}: ${r.body.tool} → ${r.body.verdict}${r.body.reasons?.length ? ` (${r.body.reasons.join('; ')})` : ''}, ${r.body.mode} mode, ${r.body.ts}`);
    if (payload.trim() && r.body.salt && r.body.input_commitment) {
      try {
        const p = JSON.parse(payload);
        const salt = r.body.salt;
        const bytes = new Uint8Array([...(salt.match(/../g) ?? []).map((h) => parseInt(h, 16)), ...new TextEncoder().encode(canonical(p))]);
        const d = await crypto.subtle.digest('SHA-256', bytes);
        const hex = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
        lines.push(hex === r.body.input_commitment ? '✓ This exact request is what was judged' : '✕ This is not the request that was judged (even one character differs)');
      } catch {
        lines.push('✕ The request is not valid JSON');
      }
    }
    setOut(lines);
  }
  return (
    <section className="panel" aria-labelledby="fr-paste">
      <div className="panel__head">
        <h2 id="fr-paste" className="panel__title">
          Check a receipt
        </h2>
        {sample ? (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setText(JSON.stringify(sample, null, 2))}>
            Use the newest one
          </button>
        ) : null}
      </div>
      <div className="fc-grid2">
        <label className="fc-field">
          <span>Receipt (JSON)</span>
          <textarea className="fc-code" rows={8} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        </label>
        <label className="fc-field">
          <span>Optional: the request you sent, to prove it is the one judged</span>
          <textarea className="fc-code" rows={8} value={payload} onChange={(e) => setPayload(e.target.value)} placeholder='{"request": "…", "history": […], "action": {"tool": "…", "arguments": {…}, "description": …}}' spellCheck={false} />
        </label>
      </div>
      <div className="btn-row">
        <button type="button" className="btn btn-sm btn-primary" onClick={run} disabled={!text.trim() || !pk}>
          Check
        </button>
      </div>
      {out ? (
        <ul className="fc-checks fc-checks--out">
          {out.map((l) => (
            <li key={l} className={l.startsWith('✓') ? 'ok' : l.startsWith('✕') ? 'bad' : ''}>
              {l.replace(/^[✓✕] /, '')}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function TamperDemo({ pk, r }: { pk: PublicKey | null; r?: Receipt }) {
  const [rows, setRows] = useState<Array<{ what: string; result: string; ok: boolean }> | null>(null);
  const target = useMemo(() => r, [r?.hash]); // eslint-disable-line react-hooks/exhaustive-deps
  async function run() {
    if (!pk || !target) return;
    const key = await importPublicKey(pk.public_key_b64);
    const flip = target.body.verdict === 'allow' ? 'block' : 'allow';
    const edited: Receipt = { ...target, body: { ...target.body, verdict: flip } };
    const rehashed: Receipt = { ...edited, hash: await sha256Hex(canonical(edited.body)) };
    const relinked: Receipt = { ...target, body: { ...target.body, prev: '0'.repeat(64) } };
    const out = [];
    const a = await checkReceipt(target, key, null);
    out.push({ what: 'The receipt as issued', result: a.why ?? 'valid', ok: !a.why });
    const b = await checkReceipt(edited, key, null);
    out.push({ what: `Verdict changed to “${flip}”`, result: b.why ?? 'valid', ok: !b.why });
    const c = await checkReceipt(rehashed, key, null);
    out.push({ what: 'Changed and re-hashed (without Mastyf’s private key)', result: c.why ?? 'valid', ok: !c.why });
    const d = await checkReceipt(relinked, key, null);
    out.push({ what: 'Moved to another place in the chain', result: d.why ?? 'valid', ok: !d.why });
    setRows(out);
  }
  return (
    <section className="panel" aria-labelledby="fr-tamper">
      <div className="panel__head">
        <h2 id="fr-tamper" className="panel__title">
          Try to forge one
        </h2>
        <button type="button" className="btn btn-sm" onClick={run} disabled={!pk || !target}>
          Tamper with the newest receipt
        </button>
      </div>
      <p className="dim">Edits a copy in this browser only; nothing is sent.</p>
      {rows ? (
        <table className="data-table">
          <tbody>
            {rows.map((x) => (
              <tr key={x.what}>
                <th scope="row">{x.what}</th>
                <td className={x.ok ? 'fc-ok' : 'fc-x'}>{x.ok ? '✓ valid' : `✕ detected: ${x.result}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
