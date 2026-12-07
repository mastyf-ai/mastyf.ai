'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/dashboard/foresight', label: 'Overview' },
  { href: '/dashboard/foresight/live', label: 'Live feed' },
  { href: '/dashboard/foresight/sessions', label: 'Sessions' },
  { href: '/dashboard/foresight/analytics', label: 'Analytics' },
  { href: '/dashboard/foresight/shadow', label: 'Shadow report' },
  { href: '/dashboard/foresight/receipts', label: 'Receipts' },
  { href: '/dashboard/foresight/rules', label: 'Rules' },
  { href: '/dashboard/foresight/playground', label: 'Playground' },
  { href: '/dashboard/foresight/setup', label: 'Setup & key' },
];

export function ConsoleTabs() {
  const path = usePathname();
  return (
    <nav className="fc-tabs" aria-label="Foresight-L console">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
