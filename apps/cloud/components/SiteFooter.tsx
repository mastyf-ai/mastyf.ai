import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { BgVideo } from '@/components/site/BgVideo';
import { GITHUB_REPO_URL } from '@/lib/github-links';
import { MARKETPLACES } from '@/lib/marketplaces';
import { SITE_NAME } from '@/lib/product-links';
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from '@/lib/support';

type FooterLink = { href: string; label: string; external?: boolean };

const COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: 'Platform',
    links: [
      { href: '/shield', label: 'Mastyf Shield' },
      { href: '/foresight', label: 'Foresight-L' },
      { href: '/try', label: 'Try Guard, no signup' },
      { href: '/download', label: 'Download Shield' },
      { href: '/docs', label: 'Documentation' },
      { href: '/certified', label: 'Certified MCPs' },
      { href: '/docs/how-it-works#components', label: 'Mastyf Gateway' },
      { href: '/docs/how-it-works#components', label: 'Mastyf Swarm' },
      { href: '/trust', label: 'Mastyf Trust' },
      { href: '/docs/how-it-works#components', label: 'Control plane' },
      { href: '/pricing', label: 'Pricing and license' },
    ],
  },
  {
    title: 'Solutions',
    links: [
      { href: '/solutions#mcp-security', label: 'MCP security' },
      { href: '/solutions#coding-agents', label: 'Autonomous coding agents' },
      { href: '/solutions#enterprise-agents', label: 'Enterprise data stores' },
      { href: '/developers', label: 'Developer quickstart' },
      { href: '/assessment', label: 'Free security assessment' },
      { href: GITHUB_REPO_URL, label: 'GitHub repository', external: true },
    ],
  },
  {
    title: 'Research and trust',
    links: [
      { href: '/research', label: 'Read the paper' },
      { href: '/docs/security-model#guarantees', label: 'Guarantees and limitations' },
      { href: '/trust', label: 'Trust center and compliance' },
      { href: '/about', label: 'About Mastyf' },
      { href: '/status', label: 'Status' },
      { href: '/funding', label: 'Funding and support' },
      { href: '/pilot', label: 'Pilot programme' },
      { href: '/terms', label: 'Terms of service' },
      { href: '/data', label: 'Data and retention' },
      { href: '/privacy', label: 'Privacy policy' },
    ],
  },
  {
    title: 'Get Mastyf',
    links: MARKETPLACES.map((m) => ({ href: m.href, label: m.name, external: true })),
  },
];

function FooterAnchor({ link }: { link: FooterLink }) {
  if (link.external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer">
        {link.label}
        <ArrowUpRight size={12} strokeWidth={1.75} aria-hidden="true" />
      </a>
    );
  }
  return <Link href={link.href}>{link.label}</Link>;
}

export function SiteFooter() {
  return (
    <footer className="sfoot" id="contact">
      <section className="sfoot__cta" aria-labelledby="sfoot-cta-title">
        <BgVideo src="/media/earth-night.mp4" poster="/media/earth-night.jpg" className="sfoot__video" />
        <div className="sfoot__shade" aria-hidden="true" />
        <div className="sfoot__cta-inner">
          <p className="kicker">Built in India · for agents everywhere</p>
          <h2 id="sfoot-cta-title">Put a boundary between your AI agents and the systems they can change.</h2>
          <div className="sfoot__cta-actions">
            <Link href="/pilot" className="sbtn sbtn--primary">Start a pilot <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" /></Link>
            <Link href="/pilot#contact" className="sbtn sbtn--ghost">Talk to us</Link>
          </div>
        </div>
      </section>

      <div className="sfoot__main">
        <div className="sfoot__brand">
          <div className="sfoot__mark">
            <Image src="/brand/mark-64.png" alt="" width={28} height={28} className="brand-mark" />
            <span>mastyf.ai</span>
          </div>
          <p>Your AI can reason. Mastyf controls what it can execute: an externally enforced security layer for AI agent tool execution.</p>
          <a href={SUPPORT_MAILTO} className="sfoot__email">{SUPPORT_EMAIL}</a>
        </div>
        {COLUMNS.map((column) => (
          <nav key={column.title} className="sfoot__col" aria-label={column.title}>
            <h2 className="sfoot__heading">{column.title}</h2>
            <ul>
              {column.links.map((link) => (
                <li key={link.href + link.label}><FooterAnchor link={link} /></li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="sfoot__bottom">
        <span>© {new Date().getFullYear()} {SITE_NAME}</span>
        <span className="sfoot__bottom-links">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
        </span>
      </div>
    </footer>
  );
}
