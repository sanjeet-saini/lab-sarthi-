import { tenantBrand } from "@/lib/tenant-brand";
import {languages,overall,blockText,summaryTitle,summaryFooter} from "@/lib/patient-summary";
import { AppLink } from "@/components/app-link";
import { notFound } from "next/navigation";
import {
  ShieldCheck,
  ArrowDownToLine,
  FlaskConical,
  ArrowUpRight,
} from "lucide-react";
import { getPublicReport } from "@/server/report/public";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Verify your report | " + (tenantBrand.name || "Lab Sarthi"),
  robots: { index: false, follow: false },
};
export default async function VerifyReport({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const report = await getPublicReport(token);
  if (!report) notFound();
  const age =
    report.ageDays < 31
      ? `${report.ageDays} days`
      : report.ageDays < 365
        ? `${Math.floor(report.ageDays / 30)} months`
        : `${Math.floor(report.ageDays / 365)} years`;
  return (
    <main className="public-report">
      <header className="report-verify-brand">
        <span className="brand-mark">✚</span>
        <strong>{report.labName}</strong>
      </header>
      <section className="panel">
        <div className="verified-symbol">
          <ShieldCheck size={34} />
        </div>
        <span className="eyebrow">VERIFIED WITH CARE</span>
        <h1>Genuine laboratory report</h1>
        <p className="muted">
          This report was reviewed and approved by the laboratory.
        </p>
        <dl>
          <div>
            <dt>Patient</dt>
            <dd>{report.patientInitials}</dd>
          </div>
          <div>
            <dt>Age / gender</dt>
            <dd>
              {age} · {report.gender}
            </dd>
          </div>
          <div>
            <dt>Approved</dt>
            <dd>
              {new Date(report.approvedAt).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}
            </dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <span className="badge">{report.status}</span>
            </dd>
          </div>
        </dl>
        <div className="verified-tests">
          <h2>
            <FlaskConical size={17} /> Tests included
          </h2>
          <ul>
            {report.testNames.map((name, index) => (
              <li key={index}>{name}</li>
            ))}
          </ul>
        </div>
        {report.summary && languages(report.summary).map(lang=><section key={lang} lang={lang} style={{overflowWrap:"anywhere"}}>
          <h2>{summaryTitle[lang]}</h2><p>{overall(report.summary!,lang)}</p>
          {report.summary!.blocks.map(b=><div key={b.id}><h3>{b.name}</h3><p>{blockText(b,lang)}</p></div>)}
          <p>{summaryFooter[lang]}</p>
        </section>)}
        <AppLink
          className="primary button"
          href={`/r/${token}/pdf`}
        >
          <ArrowDownToLine size={18} />
          Download report PDF
          <ArrowUpRight size={16} />
        </AppLink>
        <p className="privacy-note">
          Your result values are available in the PDF. Keep this private link
          secure.
        </p>
      </section>
      <footer>
        Powered by <strong>Tech Guru IT Solutions</strong>
      </footer>
    </main>
  );
}
