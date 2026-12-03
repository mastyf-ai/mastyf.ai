'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, Download, Menu, X } from 'lucide-react';
import { GITHUB_REPO_URL } from '@/lib/github-links';
import { ThemeToggle } from '@/components/shell/ThemeToggle';

type Props = {
  session: boolean;
  /** Float over a full-bleed hero (no spacer, transparent until the page scrolls). */
  overlay?: boolean;
};

const PRIMARY = [
  { href: '/foresight', label: 'Foresight-L' },
  { href: '/protocol-x', label: 'Protocol X' },
  { href: '/authority', label: 'Authority' },
  { href: '/research', label: 'Research' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/docs', label: 'Docs' },
];
const MORE = [
  { href: '/certified', label: 'Certified MCPs', note: 'Trust scores for MCP packages' },
  { href: '/attack-lab', label: 'Attack Lab', note: 'Try to break an agent' },
  { href: '/trust', label: 'Trust center', note: 'Security and compliance' },
  { href: '/funding', label: 'Funding', note: 'Grants and support' },
  { href: '/pilot', label: 'Pilot', note: '30-day guided pilot' },
];

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNav({ session, overlay = false }: Props) {
  const account = session ? { href: '/dashboard', label: 'Dashboard' } : { href: '/login', label: 'Sign in' };
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [solid, setSolid] = useState(!overlay);
  const [hidden, setHidden] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); setMore(false); }, [pathname]);

  // Transparent over the hero, frosted once the page moves; hides on fast downward scroll, returns on the way up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setSolid(!overlay || y > 24);
      setHidden(y > 320 && y > last + 4);
      if (y < last - 4) setHidden(false);
      last = y;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [overlay]);

  useEffect(() => {
    if (!open && !more) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setMore(false); } };
    const onDown = (e: MouseEvent) => { if (more && moreRef.current && !moreRef.current.contains(e.target as Node)) setMore(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    document.documentElement.classList.toggle('snav-locked', open);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onDown); document.documentElement.classList.remove('snav-locked'); };
  }, [open, more]);

  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <header className={`snav${solid ? ' is-solid' : ''}${hidden && !open ? ' is-hidden' : ''}${overlay ? ' is-overlay' : ''}${open ? ' is-open' : ''}`}>
        <div className="snav__inner">
          <Link href="/" className="snav__brand" aria-label="Mastyf home">
            <Image src="/brand/mark-64.png" alt="" width={26} height={26} priority className="brand-mark" />
            <span>mastyf<em>.ai</em></span>
          </Link>

          <nav className="snav__links" aria-label="Primary">
            {PRIMARY.map((l) => (
              <Link key={l.href} href={l.href} className={`snav__link${isActive(pathname, l.href) ? ' is-active' : ''}`}
                aria-current={isActive(pathname, l.href) ? 'page' : undefined}>
                {l.label}
              </Link>
            ))}
            <div className="snav__more" ref={moreRef}>
              <button type="button" className={`snav__link${more ? ' is-active' : ''}`} aria-expanded={more} aria-haspopup="true" onClick={() => setMore((x) => !x)}>
                More <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>
              {more && (
                <div className="snav__menu" role="menu">
                  {MORE.map((l) => (
                    <Link key={l.href} href={l.href} role="menuitem" className="snav__menuitem">
                      <strong>{l.label}</strong><span>{l.note}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>

          <div className="snav__actions">
            <span className="snav__theme"><ThemeToggle /></span>
            <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer" className="snav__link snav__gh" aria-label="GitHub (opens in a new tab)">
              GitHub <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
            </a>
            <Link href={account.href} className="snav__link snav__account">{account.label}</Link>
            <Link href="/download" className="snav__cta">
              <Download size={14} strokeWidth={2} aria-hidden="true" />
              <span>Download Shield</span>
            </Link>
            <button type="button" className="snav__toggle" aria-expanded={open} aria-controls="snav-sheet" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen((x) => !x)}>
              {open ? <X size={20} strokeWidth={1.75} /> : <Menu size={20} strokeWidth={1.75} />}
            </button>
          </div>
        </div>

        <div id="snav-sheet" className="snav__sheet" hidden={!open} data-lenis-prevent>
          <nav aria-label="Primary mobile">
            {[...PRIMARY, ...MORE].map((l) => (
              <Link key={l.href} href={l.href} className={`snav__sheetlink${isActive(pathname, l.href) ? ' is-active' : ''}`}>{l.label}</Link>
            ))}
            <Link href={account.href} className="snav__sheetlink">{account.label}</Link>
          </nav>
          <div className="snav__sheetfoot">
            <span className="snav__sheettheme">Theme <ThemeToggle /></span>
            <Link href="/download" className="snav__cta snav__cta--lg"><Download size={15} strokeWidth={2} aria-hidden="true" />Download Shield</Link>
          </div>
        </div>
      </header>
      {!overlay && <div className="snav-spacer" aria-hidden="true" />}
    </>
  );
}
