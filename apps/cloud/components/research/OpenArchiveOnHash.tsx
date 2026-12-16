'use client';

import { useEffect } from 'react';

/** Opens the research archive when a link points inside it (e.g. /research#correction or #paper). */
export function OpenArchiveOnHash() {
  useEffect(() => {
    const open = () => {
      const id = window.location.hash.slice(1);
      const el = id ? document.getElementById(id) : null;
      const d = el?.closest('details');
      if (d && !d.open) { d.open = true; el?.scrollIntoView(); }
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  return null;
}
