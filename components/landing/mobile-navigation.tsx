'use client';

import { useEffect, useRef } from 'react';
import { Menu } from 'lucide-react';

export default function MobileNavigation() {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  return <details className="launch-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape' && menu.current?.open) {
      menu.current.open = false;
      menu.current.querySelector('summary')?.focus();
    }
  }}>
    <summary aria-label="Navigation menu"><Menu size={23}/></summary>
    <nav aria-label="Mobile navigation" onClick={event => {
      if (menu.current && event.target instanceof Element && event.target.closest('a')) menu.current.open = false;
    }}>
      <a href="#workflows">Planning tools</a>
      <a href="#case-study">Case study</a>
      <a href="/help">Resources</a>
      <a href="/login">Sign in</a>
    </nav>
  </details>;
}
