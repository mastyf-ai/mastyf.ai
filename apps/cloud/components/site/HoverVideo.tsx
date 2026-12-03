'use client';

import { useRef } from 'react';

/** Card media: a still poster that comes alive (muted loop) while the card is hovered or focused. */
export function HoverVideo({ src, poster, alt }: { src: string; poster: string; alt: string }) {
  const v = useRef<HTMLVideoElement>(null);
  const play = () => { if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) v.current?.play().catch(() => {}); };
  const stop = () => { v.current?.pause(); };
  return (
    <span className="s-card__media" onMouseEnter={play} onMouseLeave={stop} onFocus={play} onBlur={stop}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={poster} alt={alt} loading="lazy" />
      <video ref={v} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1}><source src={src} type="video/mp4" /></video>
    </span>
  );
}
