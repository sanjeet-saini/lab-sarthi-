"use client";
import { useLayoutEffect, type RefObject } from "react";

/** Keep keyboard focus in an open mobile drawer and restore focus on dismissal. */
export function useDrawer(open: boolean, close: () => void, ref: RefObject<HTMLElement | null>, query: string) {
  useLayoutEffect(() => {
    if (!open) return;
    const media = matchMedia(query);
    if (!media.matches) { close(); return; }
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const element = ref.current;
    const fit = () => {
      if (!element) return;
      const scale=(Number(getComputedStyle(document.documentElement).zoom)||1)*(Number(getComputedStyle(document.body).zoom)||1);
      element.style.setProperty("--drawer-height",`${(visualViewport?.height??innerHeight)/scale}px`);
      element.style.setProperty("--drawer-width",`${(visualViewport?.width??innerWidth)/scale}px`);
    };
    fit();
    window.addEventListener("resize",fit);
    visualViewport?.addEventListener("resize",fit);
    const focusable = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(
      'a[href], button, input, summary, [tabindex="0"]',
    ) ?? []).filter(el => el.getClientRects().length && !el.hasAttribute("disabled"));
    focusable()[0]?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key === "Tab") {
        const elements = focusable(), first = elements[0], last = elements.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    const resize = () => { if (!media.matches) close(); };
    document.addEventListener("keydown", keyboard);
    media.addEventListener("change", resize);
    return () => {
      document.body.style.overflow = overflow;
      element?.style.removeProperty("--drawer-height");
      element?.style.removeProperty("--drawer-width");
      window.removeEventListener("resize",fit);
      visualViewport?.removeEventListener("resize",fit);
      document.removeEventListener("keydown", keyboard);
      media.removeEventListener("change", resize);
      previous?.focus();
    };
  }, [open, close, ref, query]);
}
