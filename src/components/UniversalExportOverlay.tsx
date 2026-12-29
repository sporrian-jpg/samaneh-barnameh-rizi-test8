import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExportActionsMenu } from './ExportActionsMenu';

/**
 * Finds the best title for an automatically detected table/section container
 * by looking for the nearest heading text inside or just above the table.
 */
function inferContainerTitle(container: HTMLElement): string {
  const explicit = container.getAttribute('data-export-title');
  if (explicit) return explicit;

  const heading = container.querySelector('h1, h2, h3, h4, h5, caption');
  if (heading?.textContent?.trim()) {
    return heading.textContent.replace(/\s+/g, ' ').trim().slice(0, 70);
  }

  // Look at previous sibling or parent card header
  let cur: HTMLElement | null = container;
  for (let depth = 0; depth < 3 && cur; depth += 1) {
    const prev = cur.previousElementSibling as HTMLElement | null;
    if (prev) {
      const prevHeading = prev.matches('h1,h2,h3,h4,h5')
        ? prev
        : prev.querySelector('h1,h2,h3,h4,h5');
      if (prevHeading?.textContent?.trim()) {
        return prevHeading.textContent.replace(/\s+/g, ' ').trim().slice(0, 70);
      }
      const txt = prev.textContent?.replace(/\s+/g, ' ').trim();
      if (txt && txt.length >= 4 && txt.length <= 70) {
        return txt;
      }
    }
    cur = cur.parentElement;
  }

  return 'گزارش جدول سامانه';
}

/**
 * Non-mutating global overlay that attaches a compact cascading export dropdown
 * (PNG, Print, PDF, Excel) to any table across the app that does not already
 * render its own explicit ExportActionsMenu (marked with data-export-managed="true").
 */
export const UniversalExportOverlay: React.FC = () => {
  const [target, setTarget] = useState<{
    el: HTMLElement;
    title: string;
    top: number;
    left: number;
    hasTable: boolean;
  } | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);

  const updatePosition = useCallback((el: HTMLElement | null) => {
    if (!el || !el.isConnected) {
      activeElRef.current = null;
      setTarget(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 60) {
      activeElRef.current = null;
      setTarget(null);
      return;
    }
    const top = Math.max(8, Math.min(window.innerHeight - 40, rect.top + 6));
    const left = Math.max(8, Math.min(window.innerWidth - 96, rect.left + 8));
    setTarget(prev => ({
      el,
      title: prev?.el === el ? prev.title : inferContainerTitle(el),
      top,
      left,
      hasTable: true
    }));
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const node = e.target as HTMLElement | null;
      if (!node) return;
      // Keep overlay open while interacting with its own button or portalized dropdown menu
      if (overlayRef.current?.contains(node)) return;
      if (node.closest('[data-export-popover="true"]')) return;
      if (document.querySelector('[data-export-popover="true"]')) return;

      // Never overlap an explicit ExportActionsMenu container
      const managed = node.closest('[data-export-managed="true"]');
      if (managed) {
        if (activeElRef.current) {
          activeElRef.current = null;
          setTarget(null);
        }
        return;
      }

      const table = node.closest('table') as HTMLElement | null;
      if (!table) {
        // Allow hovering slightly above an already active table without flickering
        if (activeElRef.current) {
          const r = activeElRef.current.getBoundingClientRect();
          const inside =
            e.clientX >= r.left - 8 &&
            e.clientX <= r.right + 8 &&
            e.clientY >= r.top - 8 &&
            e.clientY <= r.bottom + 8;
          if (inside) return;
          activeElRef.current = null;
          setTarget(null);
        }
        return;
      }

      // Skip tiny/decorative tables or tables inside explicit managed sections
      if (table.closest('[data-export-managed="true"]') || table.closest('#universal-print-root')) {
        return;
      }

      const wrapper = (table.parentElement as HTMLElement | null) || table;
      const targetEl = wrapper.tagName === 'DIV' ? wrapper : table;
      if (activeElRef.current !== targetEl) {
        activeElRef.current = targetEl;
        updatePosition(targetEl);
      }
    };

    const handleScrollOrResize = () => {
      if (activeElRef.current) {
        updatePosition(activeElRef.current);
      }
    };

    document.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('scroll', handleScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [updatePosition]);

  if (!target) return null;

  return (
    <div
      ref={overlayRef}
      data-export-ignore="true"
      className="fixed z-[90] print:hidden transition-opacity duration-150"
      style={{ top: `${target.top}px`, left: `${target.left}px` }}
    >
      <ExportActionsMenu
        title={target.title}
        getTargetElement={() => target.el}
        hasExcel={target.hasTable}
        variant="subtle"
        size="xs"
        align="right"
      />
    </div>
  );
};
