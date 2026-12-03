'use client';

import { useEffect } from 'react';

/** Adds `is-in` to every `.s-rise` element as it scrolls into view (once). DOM changes are rescanned at most once
 *  per animation frame, so heavy client re-renders never trigger repeated full-page queries. */
export function Rise() {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    const scan = () => document.querySelectorAll('.s-rise:not(.is-in):not([data-rise-watch])').forEach((el) => { el.setAttribute('data-rise-watch', ''); io.observe(el); });
    let queued = 0;
    const mo = new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; scan(); }); });
    scan();
    mo.observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); cancelAnimationFrame(queued); };
  }, []);
  return null;
}
