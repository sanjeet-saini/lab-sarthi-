import { AppLink } from "@/components/app-link";
export default function NotFound() {
  return (
    <main className="profile-page">
      <section className="panel">
        <span className="eyebrow">LAB SARTHI</span>
        <h1>This page isn’t available.</h1>
        <p className="muted">
          If you expected a report, contact your laboratory for a current report
          link.
        </p>
        <AppLink className="button" href="/login">
          Open Lab Sarthi
        </AppLink>
      </section>
    </main>
  );
}
