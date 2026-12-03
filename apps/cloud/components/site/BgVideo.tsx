'use client';

import { useEffect, useRef } from 'react';

type Conn = { saveData?: boolean; effectiveType?: string };

/** True when the visitor asked for less data or less motion, or is on a slow connection: show the poster only. */
function posterOnly() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
  const c = (navigator as Navigator & { connection?: Conn }).connection;
  return Boolean(c?.saveData || (c?.effectiveType && /(^|-)2g|3g/.test(c.effectiveType)));
}

/** Resolves once the page has finished loading, so footage never competes with the first paint. */
function afterLoad() {
  return new Promise<void>((resolve) => {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', () => resolve(), { once: true });
  });
}

/**
 * Muted looping background footage, loaded lazily. The poster (a still of the same frosted footage) paints
 * immediately; the video file is only requested after the page has loaded and the element is near the
 * viewport, plays while visible and pauses when it scrolls away.
 */
export function BgVideo({ src, poster, className = 's-video' }: { src: string; poster: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v || posterOnly()) return;
    let loaded = false, cancelled = false;
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) { if (loaded) v.pause(); return; }
      if (!loaded) {
        await afterLoad();
        if (cancelled) return;
        v.src = src; loaded = true;
      }
      v.play().catch(() => {});
    }, { rootMargin: '300px 0px', threshold: 0 });
    io.observe(v);
    return () => { cancelled = true; io.disconnect(); };
  }, [src]);
  return <video ref={ref} className={className} muted loop playsInline preload="none" poster={poster} aria-hidden="true" tabIndex={-1} />;
}
