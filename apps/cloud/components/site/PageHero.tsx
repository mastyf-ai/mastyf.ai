import type { ReactNode } from 'react';
import { BgVideo } from './BgVideo';

type Meta = { n: string; l: string };

/**
 * Footage-led page header used across the site: real footage under a dark gradient, kicker, title, lead,
 * actions and an optional row of facts. `size="tall"` for product pages, `"compact"` for utility pages.
 */
export function PageHero({ media, kicker, title, lead, children, meta, size = 'tall', id }: {
  media: string; kicker?: ReactNode; title: ReactNode; lead?: ReactNode; children?: ReactNode; meta?: Meta[];
  size?: 'full' | 'tall' | 'compact'; id?: string;
}) {
  return (
    <section className={`s-hero s-hero--${size}`} aria-labelledby={id ?? 'page-title'}>
      <BgVideo src={`/media/${media}.mp4`} poster={`/media/${media}.jpg`} />
      <div className="s-hero__shade" aria-hidden="true" />
      <div className="s-hero__inner">
        {kicker && <p className="kicker">{kicker}</p>}
        <h1 id={id ?? 'page-title'}>{title}</h1>
        {lead && <p className="s-hero__lead">{lead}</p>}
        {children && <div className="s-hero__actions">{children}</div>}
        {meta && meta.length > 0 && (
          <div className="s-hero__meta">{meta.map((m) => <div key={m.l}><strong>{m.n}</strong><span>{m.l}</span></div>)}</div>
        )}
      </div>
    </section>
  );
}
