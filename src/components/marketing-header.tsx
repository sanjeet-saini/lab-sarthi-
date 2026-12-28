"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { useDrawer } from "./use-drawer";
import { AppLink } from "./app-link";
import { Brand } from "./ui";
import { marketingConfig } from "@/lib/marketing-config";

/** Contact configuration and menu content are rendered by the server shell. */
export function MarketingHeader({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDrawer(open, close, panel, "(max-width: 1023px)");
  // Dropdowns close on an outside click or Escape, like any other menu.
  useEffect(() => {
    const shut = (event: Event) => {
      const menu = panel.current?.querySelector<HTMLDetailsElement>("details.site-menu[open]");
      if (!menu) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        if (menu.contains(document.activeElement)) menu.querySelector("summary")?.focus();
      } else if (menu.contains(event.target as Node)) return;
      menu.open = false;
    };
    document.addEventListener("pointerdown", shut);
    document.addEventListener("keydown", shut);
    return () => {
      document.removeEventListener("pointerdown", shut);
      document.removeEventListener("keydown", shut);
    };
  }, []);
  return <header className="site-header" onClick={e => { if ((e.target as HTMLElement).closest("a")) close(); }}>
    <AppLink href="/" aria-label="Lab Sarthi home"><Brand /></AppLink>
    <AppLink className="button primary site-compact-trial" href={`${marketingConfig.appUrl}/signup`}>Start free trial</AppLink>
    <button className="icon-button site-menu-toggle" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="site-navigation" onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
    {open && <button className="site-menu-backdrop" aria-label="Close menu outside" onClick={close} />}
    <div id="site-navigation" className={`site-navigation ${open ? "is-open" : ""}`} ref={panel}>
      <button className="site-panel-close" onClick={close} aria-label="Close navigation panel"><X size={20} /></button>
      {children}
    </div>
  </header>;
}
