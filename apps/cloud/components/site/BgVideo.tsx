'use client';

import { useEffect, useRef, useState } from 'react';

type Conn = { saveData?: boolean; effectiveType?: string };

/**
 * True when the visitor asked for less motion or less data, or is on 2G: show the poster only.
 * Chrome reports "3g" for any connection with high latency (common on Indian mobile networks and some
 * Wi-Fi), so 3G still gets footage: the clips are small (0.1–0.9 MB) and only load near the viewport.
 */
export function wantsPosterOnly(reducedMotion: boolean, c?: Conn): boolean {
  return reducedMotion || Boolean(c?.saveData || (c?.effectiveType && /(^|-)2g$/.test(c.effectiveType)));
}

function posterOnly() {
  return wantsPosterOnly(
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    (navigator as Navigator & { connection?: Conn }).connection,
  );
}

/** Resolves once the page has finished loading, so footage never competes with the first paint. */
function afterLoad() {
  return new Promise<void>((resolve) => {
    if (document.readyState === 'complete') resolve();
    else window.addEventListener('load', () => resolve(), { once: true });
  });
}

/**
 * Muted looping background footage, loaded lazily. The poster (a still of the same footage) paints immediately
 * as its own layer; the video file is only requested after the page has loaded and the element is near the
 * viewport, plays while visible and pauses when it scrolls away.
 *
 * The video stays transparent until it has really started playing and then fades in over the poster, so the
 * switch from still to footage never flashes black or jumps between frames. `className` positions the whole
 * stack (poster + video), so opacity set by a section (ambient footage) applies once, not twice.
 */
export function BgVideo({ src, poster, className = 's-video' }: { src: string; poster: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || posterOnly()) return;
    let loaded = false, cancelled = false;
    const onPlaying = () => setLive(true);
    v.addEventListener('playing', onPlaying);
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
    return () => { cancelled = true; io.disconnect(); v.removeEventListener('playing', onPlaying); };
  }, [src]);
  return (
    <div className={`s-media ${className}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="s-media__poster" src={poster} alt="" decoding="async" />
      <video ref={ref} className={`s-media__video${live ? ' is-live' : ''}`} muted loop playsInline preload="none" tabIndex={-1} />
    </div>
  );
}
