'use client';

import { useEffect } from 'react';

export function useSupportViewport(ref, enabled, portalTarget = null) {
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    const media = window.matchMedia?.('(max-width: 860px)');
    let unlock;
    const lockBackground = () => {
      if (unlock || typeof document === 'undefined' || !document.body || !document.documentElement) return;
      const body = document.body.style, html = document.documentElement.style, scrollY = window.scrollY || 0;
      const saved = Object.fromEntries(['position', 'top', 'left', 'right', 'width', 'overflow'].map(key => [key, body[key]]));
      const htmlOverflow = html.overflow, overscroll = html.overscrollBehavior;
      Object.assign(body, { position: 'fixed', top: `${-scrollY}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
      html.overflow = 'hidden'; html.overscrollBehavior = 'none';
      unlock = () => { Object.assign(body, saved); html.overflow = htmlOverflow; html.overscrollBehavior = overscroll; window.scrollTo?.(0, scrollY); unlock = undefined; };
    };
    const resize = () => {
      element.style.setProperty('--support-viewport-height', `${viewport?.height || window.innerHeight}px`);
      element.style.setProperty('--support-viewport-top', `${Math.max(0, viewport?.offsetTop || 0)}px`);
      element.style.setProperty('--support-safe-bottom', window.innerHeight - (viewport?.height || window.innerHeight) > 140 ? '0px' : 'env(safe-area-inset-bottom, 0px)');
      if (media?.matches) lockBackground(); else unlock?.();
      const top = element.getBoundingClientRect?.().top || 0;
      element.style.setProperty('--support-workspace-height', `${Math.max(300, window.innerHeight - top - 16)}px`);
    };
    resize(); window.addEventListener('resize', resize); viewport?.addEventListener('resize', resize); viewport?.addEventListener('scroll', resize); media?.addEventListener?.('change', resize);
    return () => { window.removeEventListener('resize', resize); viewport?.removeEventListener('resize', resize); viewport?.removeEventListener('scroll', resize); media?.removeEventListener?.('change', resize); unlock?.(); ['--support-viewport-height', '--support-viewport-top', '--support-safe-bottom', '--support-workspace-height'].forEach(key => element.style.removeProperty(key)); };
  }, [ref, enabled, portalTarget]);
}

export function useSupportComposer(ref, body, enabled, scroll, nearBottom) {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const viewport = window.visualViewport;
    const resize = () => {
      const input = ref.current;
      if (!input) return;
      if (window.matchMedia?.('(max-width: 860px)')?.matches) {
        input.style.height = 'auto';
        input.style.height = `${Math.max(44, Math.min(input.scrollHeight, 120, (viewport?.height || window.innerHeight) * .24))}px`;
        if (nearBottom.current) scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: 'auto' });
      } else input.style.removeProperty('height');
    };
    resize(); window.addEventListener('resize', resize); viewport?.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); viewport?.removeEventListener('resize', resize); };
  }, [ref, body, enabled, scroll, nearBottom]);
}
