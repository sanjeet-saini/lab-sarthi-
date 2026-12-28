"use client";
import { tenantBrand } from "@/lib/tenant-brand";
import { AppLink } from "@/components/app-link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, X, Plus, Moon, Sun } from "lucide-react";
import { popoverPosition } from "@/lib/popover";
function positionFor(element: HTMLElement, width=420, height=360) {
  const scale=(Number(getComputedStyle(document.documentElement).zoom)||1)*(Number(getComputedStyle(document.body).zoom)||1);
  return popoverPosition(element.getBoundingClientRect(),{width:innerWidth,height:innerHeight},scale,width,height);
}
export type Option = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  detail?: string;
  disabled?: boolean;
};
export function SearchSelect({
  label,
  options,
  value,
  onChange,
  onAdd,
  onSearch,
  placeholder = "Select an option",
  multiple = false,
}: {
  label: string;
  options: Option[];
  value: string | string[];
  onChange: (value: string) => void;
  onAdd?: () => void;
  onSearch?: (query: string) => void;
  placeholder?: string;
  multiple?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState({ top: 12, left: 12, width: 240, maxHeight: 360 });
  const ref = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function close(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node) && !popover.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const selected = options.filter((x) =>
    Array.isArray(value) ? value.includes(x.id) : x.id === value,
  );
  function keyboard(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setOpen(false);
      ref.current?.querySelector<HTMLButtonElement>(".select-trigger")?.focus();
    }
    const items = Array.from(
      popover.current?.querySelectorAll<HTMLButtonElement>(
        "[role=option]:not(:disabled)",
      ) ?? [],
    );
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const current = items.indexOf(
        document.activeElement as HTMLButtonElement,
      );
      const next =
        e.key === "ArrowDown"
          ? (current + 1) % items.length
          : (current - 1 + items.length) % items.length;
      items[next]?.focus();
    }
    if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      items[0]?.click();
    }
  }
  return (
    <div className="select-field" ref={ref}>
      <span className="field-label">{label}</span>
      <button
        type="button"
        className="select-trigger"
        aria-label={label}
        aria-expanded={open}
        onClick={(event) => {
          setPosition(positionFor(event.currentTarget));
          setOpen(!open);
          setSearch("");
          if (!open) onSearch?.("");
        }}
      >
        {selected.length ? selected.map((x) => x.name).join(", ") : placeholder}
        <ChevronDown size={16} />
      </button>
      {open && createPortal(
        <div
          ref={popover}
          className="select-popover"
          style={{ ...position, position: "fixed", overflowY: "auto", zIndex: 100 }}
          onKeyDown={keyboard}
        >
          <div className="search-input">
            <Search size={16} />
            <input
              autoFocus
              aria-label={`Search ${label}`}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                onSearch?.(e.target.value);
              }}
              placeholder="Type to search…"
            />
          </div>
          <div role="listbox" aria-label={label}>
            {options
              .filter((x) =>
                `${x.name} ${x.phone ?? ""} ${x.email ?? ""} ${x.detail ?? ""}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((o) => (
                <button
                  key={o.id}
                  type="button"
                  role="option"
                  aria-selected={selected.some((s) => s.id === o.id)}
                  disabled={o.disabled}
                  onClick={() => {
                    onChange(o.id);
                    if (!multiple) setOpen(false);
                  }}
                >
                  <strong>{o.name}</strong>
                  {(o.phone || o.email || o.detail) && (
                    <small>
                      {[o.phone, o.email, o.detail].filter(Boolean).join(" · ")}
                    </small>
                  )}
                </button>
              ))}
          </div>
          {onAdd && (
            <button
              type="button"
              className="add-option"
              onClick={() => {
                setOpen(false);
                onAdd();
              }}
            >
              <Plus size={16} />+ Add new {label.toLowerCase()}…
            </button>
          )}
        </div>, ref.current?.closest("dialog") ?? document.body
      )}
    </div>
  );
}
export type ActionItem = {
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
};
export function Actions({ items }: { items: ActionItem[] }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState({ top: 12, left: 12, width: 225, maxHeight: 360 });
  const ref = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function close(e: PointerEvent) {
      if (
        !ref.current?.contains(e.target as Node) &&
        !popover.current?.contains(e.target as Node)
      )
        setOpen(false);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return items.length === 0 ? null : (
    <div className="actions" ref={ref}>
      <button
        type="button"
        aria-expanded={open}
        onClick={(e) => {
          setPosition(
            positionFor(
              e.currentTarget,
              225,
              Math.min(380, 64 + items.length * 47),
            ),
          );
          setOpen(!open);
          setSearch("");
        }}
      >
        Actions <ChevronDown size={14} />
      </button>
      {open &&
        createPortal(
          <div
            ref={popover}
            className="select-popover action-popover"
            style={{
              position: "fixed",
              ...position,
              overflowY: "auto",
              zIndex: 100,
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
          >
            <input
              autoFocus
              placeholder="Search actions…"
              aria-label="Search actions"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {items
              .filter((x) =>
                x.label.toLowerCase().includes(search.toLowerCase()),
              )
              .map((x) =>
                x.href && !x.disabled ? (
                  <AppLink
                    key={x.label}
                    href={x.href}
                    onClick={() => setOpen(false)}
                  >
                    {x.label}
                  </AppLink>
                ) : (
                  <button
                    type="button"
                    key={x.label}
                    disabled={x.disabled}
                    onClick={() => {
                      setOpen(false);
                      x.onClick?.();
                    }}
                  >
                    {x.label}
                  </button>
                ),
              )}
          </div>,
          ref.current?.closest("dialog") ?? document.body,
        )}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const fit = () => {
      if (!dialog) return;
      const scale=(Number(getComputedStyle(document.documentElement).zoom)||1)*(Number(getComputedStyle(document.body).zoom)||1);
      dialog.style.maxWidth=`${Math.min(590,((visualViewport?.width??innerWidth)-24)/scale)}px`;
      dialog.style.maxHeight=`${((visualViewport?.height??innerHeight)-24)/scale}px`;
    };
    fit();
    dialog?.showModal();
    window.addEventListener("resize",fit);
    visualViewport?.addEventListener("resize",fit);
    return () => {dialog?.close();window.removeEventListener("resize",fit);visualViewport?.removeEventListener("resize",fit);};
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={onClose}>
      <header className="modal-heading">
        <h2>{title}</h2>
        <button type="button" aria-label="Close" onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("theme");
    const d = saved
      ? saved === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
    setDark(d);
    document.documentElement.dataset.theme = d ? "dark" : "light";
  }, []);
  return (
    <button
      className="icon-button"
      aria-label="Toggle colour theme"
      onClick={() => {
        document.documentElement.dataset.theme = !dark ? "dark" : "light";
        localStorage.setItem("theme", !dark ? "dark" : "light");
        setDark(!dark);
      }}
    >
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}
export function Brand() {
  if (tenantBrand.name) return (
    <span className="brand">
      {tenantBrand.logo && <img src={tenantBrand.logo} alt="" width={40} height={40} style={{objectFit:"contain"}} />}
      <span>{tenantBrand.name}</span>
    </span>
  );
  return (
    <span className="brand">
      <span className="brand-mark">✚</span>
      <span>
        Lab <b>Sarthi</b>
        <small>YOUR LAB, IN FLOW</small>
      </span>
    </span>
  );
}
export function Notice({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return message ? (
    <div
      role={error ? "alert" : "status"}
      className={`notice ${error ? "error" : ""}`}
    >
      {message}
    </div>
  ) : null;
}
