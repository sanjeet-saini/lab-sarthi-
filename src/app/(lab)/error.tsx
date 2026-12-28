"use client";
import { AppLink } from "@/components/app-link";
export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <main className="profile-page">
      <section className="panel">
        <span className="eyebrow">LAB SARTHI</span>
        <h1>This screen is unavailable.</h1>
        <p className="muted">
          Check your access with the lab owner, or try again if your connection
          was interrupted.
        </p>
        <div className="form-actions">
          <AppLink href="/" className="button">
            Open workspace
          </AppLink>
          <button className="primary" onClick={reset}>
            Try again
          </button>
        </div>
      </section>
    </main>
  );
}
