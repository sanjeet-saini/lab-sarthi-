"use client";
import { useEffect, useRef, useState } from "react";
export function ReturnToAdmin({ label }: { label: string }) {
  const [error, setError] = useState("");
  const banner = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = banner.current;
    if (!element) return;
    const resize = () =>
      document.documentElement.style.setProperty(
        "--acting-height",
        element.offsetHeight + "px",
      );
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--acting-height");
    };
  }, []);
  return (
    <aside ref={banner} className="acting-banner">
      <span>{label}</span>
      <button
        type="button"
        onClick={async () => {
          try {
            const res = await fetch("/api/admin", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "return-admin" }),
            });
            if (!res.ok)
              throw new Error(
                "Your administrator session has ended. Sign in again.",
              );
            location.assign("/admin");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        Return to admin
      </button>
      {error && <span role="alert">{error}</span>}
    </aside>
  );
}
