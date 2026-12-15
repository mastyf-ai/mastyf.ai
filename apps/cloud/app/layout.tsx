import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { Analytics } from '@vercel/analytics/next';
import { TrackClicks } from '@/components/site/TrackClicks';
import { SessionProvider } from '@/components/SessionProvider';
import { RevealManager } from '@/components/shell/RevealManager';
import { PRODUCTION_SITE_URL, SITE_NAME } from '@/lib/product-links';
import { isAuthConfigured } from '@/lib/safe-auth';
import { resolveSiteUrl } from '@/lib/site-url';
import './globals.css';

// Fonts ship with the app (app/fonts, SIL Open Font License) instead of being downloaded from
// Google Fonts at build time, so a Google Fonts hiccup can no longer fail a deploy.
// DM Sans (variable) for display and reading text: calm, neutral, professional.
const fontDisplay = localFont({
  src: [
    { path: './fonts/dm-sans-latin-wght.woff2', weight: '100 1000', style: 'normal' },
    { path: './fonts/dm-sans-latin-wght-italic.woff2', weight: '100 1000', style: 'italic' },
  ],
  display: 'swap',
  variable: '--font-bricolage',
});

const fontUi = localFont({
  src: [
    { path: './fonts/dm-sans-latin-wght.woff2', weight: '100 1000', style: 'normal' },
    { path: './fonts/dm-sans-latin-wght-italic.woff2', weight: '100 1000', style: 'italic' },
  ],
  display: 'swap',
  variable: '--font-ui',
});

const fontMono = localFont({
  src: [
    { path: './fonts/ibm-plex-mono-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/ibm-plex-mono-500.woff2', weight: '500', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-mono',
});

const siteUrl = resolveSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl || PRODUCTION_SITE_URL),
  title: 'Mastyf — AI Agent Security Platform | Control What AI Agents Can Execute',
  description:
    'Your AI can reason. Mastyf controls what it can execute. An externally enforced security layer for AI agent tool execution, combining runtime authorization, adversarial testing, MCP trust, and centralized enterprise fleet governance.',
  icons: {
    icon: '/logo.png',
    apple: '/logo.png',
  },
  openGraph: {
    title: 'Mastyf — AI Agent Security Platform',
    description:
      'The model is not the security boundary. The agent proposes. Mastyf authorizes. Infrastructure executes.',
    images: ['/logo.png'],
  },
  twitter: {
    card: 'summary',
    images: ['/logo.png'],
  },
};

const HEAD_SCRIPT = `document.documentElement.setAttribute('data-theme','dark');document.documentElement.setAttribute('data-intro','skip')`;

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f2ec' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0b' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const authEnabled = isAuthConfigured();
  const content = authEnabled ? <SessionProvider>{children}</SessionProvider> : children;

  return (
    <html
      lang="en"
      className={`${fontDisplay.variable} ${fontUi.variable} ${fontMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Runs while the HTML is parsed, before first paint (next/script's beforeInteractive
            waits for the JS bundle, which flashes the default theme first):
            the site has one theme (dark) and the old home intro is retired, so pages never start
            with scrolling held. */}
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
      </head>
      <body>
        <RevealManager />
        {content}
        <Analytics />
        <TrackClicks />
      </body>
    </html>
  );
}
