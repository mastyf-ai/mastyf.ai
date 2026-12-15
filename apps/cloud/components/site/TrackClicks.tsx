'use client';

import { useEffect } from 'react';
import { track } from '@vercel/analytics';

/** Funnel: any link or button with data-track="name" sends one analytics event when clicked (no personal data). */
export function TrackClicks() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-track]');
      if (el?.dataset.track) track(el.dataset.track, { path: window.location.pathname });
    };
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);
  return null;
}
