/**
 * Host checks for the CERT-In Directions: is this machine's clock in step with the NTP servers of NIC or
 * NPL (Direction (i)), is the host configured to use them, and where is the log kept (Direction (iv))?
 * The clock check sends one SNTP request per server (UDP 123) and nothing else; skip it with --offline.
 */
import dgram from 'node:dgram';
import fs from 'node:fs';

/** The NTP servers CERT-In names: National Informatics Centre and National Physical Laboratory. */
export const NIC_NPL_SERVERS = ['samay1.nic.in', 'samay2.nic.in', 'time.nplindia.org'];

const NTP_EPOCH = 2208988800; // seconds between 1900 and 1970

/** Offset of the local clock from `server` in ms (positive: local clock is behind), or null. */
export function sntpOffset(server: string, timeoutMs = 3000): Promise<{ server: string; offsetMs: number; rttMs: number } | null> {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4');
    const done = (v: { server: string; offsetMs: number; rttMs: number } | null) => {
      clearTimeout(timer);
      try {
        sock.close();
      } catch {
        /* already closed */
      }
      resolve(v);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    const req = Buffer.alloc(48);
    req[0] = 0x23; // LI 0, version 4, mode 3 (client)
    const t1 = Date.now();
    sock.on('error', () => done(null));
    sock.on('message', (msg) => {
      const t4 = Date.now();
      if (msg.length < 48) return done(null);
      const ts = (off: number) => (msg.readUInt32BE(off) - NTP_EPOCH) * 1000 + (msg.readUInt32BE(off + 4) / 2 ** 32) * 1000;
      const t2 = ts(32); // server receive
      const t3 = ts(40); // server transmit
      done({ server, offsetMs: Math.round(((t2 - t1) + (t3 - t4)) / 2), rttMs: (t4 - t1) - (t3 - t2) });
    });
    sock.send(req, 123, server, (err) => {
      if (err) done(null);
    });
  });
}

/** Time servers the host is configured with, from the usual config files (best effort, no privileges). */
export function configuredTimeServers(files: string[] = ['/etc/ntp.conf', '/etc/chrony.conf', '/etc/chrony/chrony.conf', '/etc/systemd/timesyncd.conf', '/etc/ntpd.conf']): string[] {
  const out = new Set<string>();
  for (const f of files) {
    let text = '';
    try {
      text = fs.readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split('\n')) {
      const l = line.trim();
      if (!l || l.startsWith('#')) continue;
      const m = /^(?:server|pool|peer)\s+(\S+)/i.exec(l);
      if (m) out.add(m[1]!.toLowerCase());
      const ts = /^(?:NTP|FallbackNTP)\s*=\s*(.+)$/i.exec(l);
      if (ts) for (const s of ts[1]!.split(/\s+/)) if (s) out.add(s.toLowerCase());
    }
  }
  return [...out];
}

export interface ClockCheck {
  checked: boolean;
  /** Offset from the NIC/NPL servers that answered (median), ms. */
  offsetMs: number | null;
  answered: string[];
  configured: string[];
  usesNicNpl: boolean;
}

export async function checkClock(opts: { offline?: boolean; servers?: string[]; configured?: string[] } = {}): Promise<ClockCheck> {
  const configured = opts.configured ?? configuredTimeServers();
  const usesNicNpl = configured.some((s) => NIC_NPL_SERVERS.includes(s));
  if (opts.offline) return { checked: false, offsetMs: null, answered: [], configured, usesNicNpl };
  const results = (await Promise.all((opts.servers ?? NIC_NPL_SERVERS).map((s) => sntpOffset(s)))).filter(
    (r): r is { server: string; offsetMs: number; rttMs: number } => r !== null,
  );
  const offsets = results.map((r) => r.offsetMs).sort((a, b) => a - b);
  return {
    checked: results.length > 0,
    offsetMs: offsets.length ? offsets[Math.floor(offsets.length / 2)]! : null,
    answered: results.map((r) => r.server),
    configured,
    usesNicNpl,
  };
}

export { locationCheck, regionFromHost, type LocationCheck } from './location.js';
