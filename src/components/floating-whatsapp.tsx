"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { MessageCircle } from "lucide-react";
import { AppLink } from "./app-link";

/** Yield to page controls when scrolling brings them beneath the floating link. */
export function FloatingWhatsApp({ href }: { href: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [hidden, setHidden] = useState(true);
  useLayoutEffect(() => {
    const covered = () => {
        const node = ref.current;
        if (!node) return true;
        const bounds = node.getBoundingClientRect();
        return Array.from(document.querySelectorAll<HTMLElement>("a[href],button,input,textarea,summary,p,h1,h2,h3,label,li,figcaption,td,th")).some(el => {
          if (el === node || node.contains(el)) return false;
          if (el.closest('[aria-hidden="true"]')) return false;
          if (!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false;
          const closed = el.closest("details:not([open])");
          if (closed && !closed.querySelector(":scope > summary")?.contains(el)) return false;
          const rect = el.getBoundingClientRect();
          if (!rect.width || !rect.height || getComputedStyle(el).visibility === "hidden") return false;
          return Math.min(rect.right,bounds.right)-Math.max(rect.left,bounds.left)>0 && Math.min(rect.bottom,bounds.bottom)-Math.max(rect.top,bounds.top)>0;
        });
    };
    // Visibility never changes layout, so this cannot create a resize loop.
    // Commit before paint when zoom/scroll moves page content under the link.
    const measure = () => flushSync(() => setHidden(covered()));
    const focusMeasure = () => setHidden(covered());
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener("scroll",measure,true);
    window.addEventListener("resize",measure);
    document.addEventListener("focusin",focusMeasure);
    document.addEventListener("focusout",focusMeasure);
    setHidden(covered());
    return () => {observer.disconnect();window.removeEventListener("scroll",measure,true);window.removeEventListener("resize",measure);document.removeEventListener("focusin",focusMeasure);document.removeEventListener("focusout",focusMeasure);};
  }, []);
  return <AppLink ref={ref} href={href} className="site-whatsapp-float" aria-label="Chat with Lab Sarthi on WhatsApp" style={{visibility:hidden?"hidden":undefined}}>
    <MessageCircle size={20}/><span>WhatsApp</span>
  </AppLink>;
}
