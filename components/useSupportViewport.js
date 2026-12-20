'use client';

import { useEffect } from 'react';

export function useSupportViewport(ref, enabled) {
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    const resize = () => {
      element.style.setProperty('--support-viewport-height', `${viewport?.height || window.innerHeight}px`);
      element.style.setProperty('--support-viewport-top', `${viewport?.offsetTop || 0}px`);
    };
    resize(); window.addEventListener('resize', resize); viewport?.addEventListener('resize', resize); viewport?.addEventListener('scroll', resize);
    return () => { window.removeEventListener('resize', resize); viewport?.removeEventListener('resize', resize); viewport?.removeEventListener('scroll', resize); element.style.removeProperty('--support-viewport-height'); element.style.removeProperty('--support-viewport-top'); };
  }, [ref, enabled]);
}

export function useSupportComposer(ref, body, enabled, scroll, nearBottom) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    const resize = () => {
      const input = ref.current;
      if (!input) return;
      if (window.matchMedia?.('(max-width: 860px)').matches) {
        input.style.height = 'auto';
        input.style.height = `${Math.max(44, Math.min(input.scrollHeight, 120, (viewport?.height || window.innerHeight) * .24))}px`;
        if (nearBottom.current) scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'auto' });
      } else input.style.removeProperty('height');
    };
    resize(); window.addEventListener('resize', resize); viewport?.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); viewport?.removeEventListener('resize', resize); };
  }, [ref, body, enabled, scroll, nearBottom]);
}
