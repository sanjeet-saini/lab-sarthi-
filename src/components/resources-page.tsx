import { ArrowRight, Calculator, CircleHelp, LayoutList } from "lucide-react";
import { AppLink } from "./app-link";
import { ReportFormatFinder } from "./report-format-finder";
import { features, guidePages } from "@/lib/marketing-content";
import { reportSamples } from "@/lib/report-samples";

type Guide = (typeof guidePages)[number];
const sectionId = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function ResourcesPage() {
  const cbc = reportSamples[0];
  return (
    <>
      <section className="rs-hero">
        <div className="rs-hero-copy">
          <h1>Guides and report formats for pathology labs</h1>
          <p>
            Compare lab software with a checklist, prepare for NABL-style
            practices, and open {reportSamples.length} sample reports with units
            and adult reference information.
          </p>
          <div className="rs-hero-actions">
            <a className="button rs-hero-main" href="#report-formats">Browse report formats</a>
            <a className="button rs-hero-second" href="#guides">Read the guides</a>
          </div>
        </div>
        <AppLink className="rs-paper" href={`/report-formats/${cbc.slug}-report-format`} aria-label={`Open the ${cbc.title} sample report`}>
          <span className="rs-paper-top"><strong>{cbc.title}</strong><span>{cbc.specimen}</span></span>
          <span className="rs-paper-row rs-paper-head"><span>Investigation</span><span>Result</span><span>Adult reference</span></span>
          {cbc.rows.slice(0, 6).map(([name, result, unit, reference]) => (
            <span className="rs-paper-row" key={name}>
              <span>{name}</span>
              <span><b>{result}</b> {unit}</span>
              <span>{reference.split(" / ").map((part) => <span key={part}>{part}</span>)}</span>
            </span>
          ))}
          <span className="rs-paper-foot"><span>Sample format, illustrative values</span><span>Open report <ArrowRight size={16} aria-hidden="true" /></span></span>
        </AppLink>
      </section>

      <section className="site-section rs-section" id="guides">
        <h2>Guides for choosing and running lab software</h2>
        <div className="rs-guides">
          {guidePages.map((guide) => (
            <article key={guide.path}>
              <h3><AppLink href={guide.path}>{guide.title}</AppLink></h3>
              <p>{guide.description}</p>
              <ul>
                {guide.sections.map(([title]) => (
                  <li key={title}><AppLink href={`${guide.path}#${sectionId(title)}`}>{title}</AppLink></li>
                ))}
              </ul>
              <AppLink className="button" href={guide.path} aria-label={`Read the guide: ${guide.title}`}>
                Read the guide
              </AppLink>
            </article>
          ))}
        </div>
      </section>

      <section className="site-section rs-section site-tinted" id="report-formats">
        <h2>Sample report formats</h2>
        <p>Each one shows the parameters, units and adult reference information for a common test.</p>
        <ReportFormatFinder
          formats={reportSamples.map((s) => ({
            href: `/report-formats/${s.slug}-report-format`,
            title: s.title,
            specimen: s.specimen,
            parameters: s.rows.map(([name]) => name),
          }))}
        />
      </section>

      <section className="site-section rs-section">
        <h2>Planning to use Lab Sarthi?</h2>
        <div className="rs-next">
          <AppLink href="/pricing"><Calculator size={22} aria-hidden="true" /><strong>Calculate your monthly cost</strong><span>Enter your report volume to see the total and the average rate per report.</span></AppLink>
          <AppLink href="/features"><LayoutList size={22} aria-hidden="true" /><strong>See all {features.length} features</strong><span>What works in the current release, with coming-soon items marked.</span></AppLink>
          <AppLink href="/faq"><CircleHelp size={22} aria-hidden="true" /><strong>Read common questions</strong><span>Answers on report charges, wallet credit, cancellations and setup.</span></AppLink>
        </div>
      </section>
    </>
  );
}

export function GuidePage({ guide }: { guide: Guide }) {
  const others = guidePages.filter((g) => g.path !== guide.path);
  return (
    <>
      <header className="rs-guide-head">
        <AppLink className="rs-back" href="/resources">Resources</AppLink>
        <h1>{guide.title}</h1>
        <p>{guide.description}</p>
      </header>
      <div className="rs-guide">
        <nav className="rs-toc" aria-label="In this guide">
          <strong>In this guide</strong>
          <ol>
            {guide.sections.map(([title]) => (
              <li key={title}><a href={`#${sectionId(title)}`}>{title}</a></li>
            ))}
          </ol>
        </nav>
        <article className="rs-prose">
          {guide.sections.map(([title, text]) => (
            <section key={title} id={sectionId(title)}>
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          ))}
          {guide.path.includes("nabl") && (
            <p>
              Read the current accreditation information from{" "}
              <AppLink href="https://nabl-india.org/">NABL</AppLink>.
            </p>
          )}
          <aside className="rs-more" aria-label="More resources">
            {others.map((g) => (
              <AppLink key={g.path} href={g.path}><span>Next guide</span><strong>{g.title}</strong><ArrowRight size={18} aria-hidden="true" /></AppLink>
            ))}
            <AppLink href="/report-formats"><span>Report formats</span><strong>Browse {reportSamples.length} sample reports</strong><ArrowRight size={18} aria-hidden="true" /></AppLink>
          </aside>
        </article>
      </div>
    </>
  );
}
