import { AppLink } from "@/components/app-link";
import { ContactLinks, WhatsAppLink } from "./contact-links";
import {
  ArrowUpRight,
  Check,
  FileCheck,
  FlaskConical,
} from "lucide-react";
import {
  features,
  faqs,
  guidePages,
  informationPages,
  includedFeatures,
} from "@/lib/marketing-content";
import { reportSamples, type ReportSample } from "@/lib/report-samples";
import { marketingConfig } from "@/lib/marketing-config";
import { formatINR } from "@/lib/money";
import { monthlyCostPaise, type PricingSlab } from "@/lib/pricing";
import { SlabTable } from "./pricing-table";
import { PricingCalculator } from "./pricing-calculator";
import { EnquiryForm, SiteSearch } from "./marketing-interactions";
import { GuidePage, ResourcesPage } from "./resources-page";

export function JsonLd({ value }: { value: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(value).replace(/</g, "\\u003c"),
      }}
    />
  );
}
export function SoftwareJsonLd({ slabs }: { slabs: PricingSlab[] }) {
  return (
    <JsonLd
      value={{
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "Lab Sarthi",
        url: marketingConfig.origin,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web browser",
        offers: slabs.map((s) => ({
          "@type": "Offer",
          name: s.name,
          priceCurrency: "INR",
          price: (s.ratePaise / 100).toFixed(2),
          description: `Per report for monthly reports ${s.from}–${s.to ?? "onwards"}. Marginal pricing. GST extra on wallet top-ups.`,
          url: `${marketingConfig.origin}/pricing`,
        })),
      }}
    />
  );
}
export function FaqList() {
  return (
    <section className="site-section site-faq">
      <h2>Questions from the lab desk</h2>
      {faqs.map((faq) => (
        <details key={faq.question}>
          <summary>{faq.question}</summary>
          <p>{faq.answer}</p>
        </details>
      ))}
      <JsonLd
        value={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer },
          })),
        }}
      />
    </section>
  );
}
export function PageIntro({
  eyebrow,
  title,
  description,
  action,
}: {
  action?: { label: string; href: string };
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <header className={action ? "site-intro product-page-intro" : "site-intro"}>
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      <p>{description}</p>
      {action && <a className="button intro-jump" href={action.href}>{action.label} ↓</a>}
    </header>
  );
}
export function FeatureGrid() {
  return (
    <div className="site-card-grid">
      {features.map((feature) => (
        <AppLink
          className="site-card"
          href={`/features/${feature.slug}`}
          key={feature.slug}
        >
          <h3>
            {feature.title} <ArrowUpRight size={18} />
          </h3>
          <p>{feature.description}</p>
          {feature.roadmap && <small>Includes Coming soon items</small>}
        </AppLink>
      ))}
    </div>
  );
}
export function HomeContent({
  slabs,
  trialCreditPaise,
}: {
  slabs: PricingSlab[];
  trialCreditPaise: string;
}) {
  return (
    <>
      <SoftwareJsonLd slabs={slabs} />
      <section className="marketing-hero lab-home-hero">
        <div className="hero-copy">
          <span className="eyebrow">Pathology lab software</span>
          <h1>From sample to <em>signed report.</em></h1>
          <p>Register patients, track samples and release approved reports from one workspace built for Indian pathology labs.</p>
          <div className="lab-home-actions">
            <AppLink className="button primary" href={marketingConfig.appUrl + "/signup"}>
              Start free trial <ArrowUpRight size={17} />
            </AppLink>
            <AppLink className="button" href="/demo">Book a demo</AppLink>
          </div>
          <div className="hero-points">
            <span><Check size={15} /> Pay per report</span>
            <span><Check size={15} /> Every feature included</span>
          </div>
        </div>
        <section className="lab-queue" aria-label="Illustrative laboratory worklist">
          <header><FlaskConical size={21} /> Laboratory workspace <small>Preview</small></header>
          <div className="lab-queue-body">
            <h2>Sample worklist</h2>
            <table>
              <thead><tr><th scope="col">Test order</th><th scope="col">Stage</th></tr></thead>
              <tbody>
                {[
                  ["Complete blood count", "Haematology", "Collected"],
                  ["Liver function panel", "Biochemistry", "In review"],
                  ["Thyroid profile", "Endocrinology", "Approved"],
                ].map(([test, department, stage]) => (
                  <tr key={test}><td><strong>{test}</strong><small>{department}</small></td>
                    <td><span className="lab-stage" data-stage={stage}>{stage}</span></td></tr>
                ))}
              </tbody>
            </table>
            <AppLink className="lab-report-link" href="/report-formats"><FileCheck size={18} /> Explore sample reports <ArrowUpRight size={16} /></AppLink>
          </div>
        </section>
      </section>
      <section className="site-section">
        <h2>The whole lab, working together.</h2>
        <FeatureGrid />
      </section>
      <section className="site-section site-split site-tinted">
        <div>
          <span className="eyebrow">REPORTS WITH CARE</span>
          <h2>Give the details room to be read.</h2>
          <p>
            Use your own letterhead, clear parameter tables, reference bands and
            authorised signatures. Review before release and preserve a
            traceable amendment when a report changes.
          </p>
          <AppLink
            className="button"
            href="/report-formats"
          >
            Explore sample report formats ↗
          </AppLink>
        </div>
        <ReportPreview sample={reportSamples[0]} compact />
      </section>
      <section className="site-section">
        <h2>Keep the final hand-off simple.</h2>
        <div className="site-card-grid">
          {[
            [
              "WhatsApp",
              "Share a secure link or use configured automatic document delivery.",
            ],
            [
              "QR verification",
              "Let recipients check the report identity and status through a QR link.",
            ],
            [
              "Printing",
              "Download an A4 PDF and print reports on your lab’s letterhead.",
            ],
            [
              "Email",
              "Staff invitations and sign-in codes are available. Patient report emailing is Coming soon.",
            ],
          ].map(([title, text]) => (
            <article className="site-card" key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="site-section site-tinted">
        <h2>Find the part of your day you want to improve.</h2>
        <SiteSearch
          label="Search Lab Sarthi features"
          links={features.map((f) => ({
            href: `/features/${f.slug}`,
            title: f.title,
            description: f.description,
          }))}
        />
      </section>
      <section className="site-section site-split">
        <div>
          <span className="eyebrow">ONE WALLET. EVERY FEATURE.</span>
          <h2>Pricing that follows your report volume.</h2>
          <p>
            One patient case is one report, however many tests it holds. Each
            new report uses the applicable monthly slab rate. Pricing starts at ₹1 per report.
          </p>
          <p>
            Start with {formatINR(BigInt(trialCreditPaise))} trial credit. Paid
            wallet credit never expires. Unused trial credit expires after seven
            days.
          </p>
          <AppLink
            className="button primary"
            href="/pricing"
          >
            Calculate your month ↗
          </AppLink>
        </div>
        <SlabTable slabs={slabs} />
      </section>
      <section className="site-section site-tinted">
        <span className="eyebrow">LIVE THE SAME DAY</span>
        <h2>A practical start, with your team.</h2>
        <p>
          A same-day start is possible once your account, test prices, reference
          ranges and report settings are ready. We’ll review your existing data
          and setup needs in the demo.
        </p>
        <h3>Be among the first labs</h3>
        <p>
          Bring your everyday workflow into the conversation and help shape what
          comes next.
        </p>
      </section>
      <FaqList />
    </>
  );
}
export function PricingContent({
  slabs,
  trialCreditPaise,
}: {
  slabs: PricingSlab[];
  trialCreditPaise: string;
}) {
  const exampleCount = 2500;
  return (
    <>
      <PageIntro
        action={{ label: "Estimate monthly cost", href: "#estimate" }}
        eyebrow="REPORT-BASED WALLET PRICING"
        title="Pricing by report volume."
        description="One patient case or invoice is one report, however many tests it contains. Monthly volume slabs apply marginally to each new report."
      />
      <SoftwareJsonLd slabs={slabs} />
      <section className="site-section">
        <p>
          Plans apply automatically as monthly volume grows. You never need to
          choose or switch.
        </p>
        <div className="site-plan-grid">
          {slabs.map((s) => (
            <article
              className="site-card site-plan-card"
              data-testid="plan-card"
              key={s.from}
            >
              
              <h2>{s.name}</h2>
              <p>
                {s.from.toLocaleString("en-IN")}{" "}
                {s.to ? "\u2013 " + s.to.toLocaleString("en-IN") : "+"} reports
                per month
              </p>
              <strong className="plan-price">
                {formatINR(BigInt(s.ratePaise))}
                <small> per report</small>
              </strong>
              <p>All features included</p>
              <AppLink
                className="button primary"
                href={marketingConfig.appUrl + "/signup"}
              >
                Start free trial
              </AppLink>
            </article>
          ))}
          <article className="site-card site-plan-card" data-testid="plan-card">
            
            <h2>Custom</h2>
            <p>
              Chains, multi-branch labs, resellers, very high volume and special
              needs.
            </p>
            <strong className="plan-price">Talk to us</strong>
            <p>All features included</p>
            <AppLink
              className="button primary"
              href="/pricing/custom"
            >
              Talk to us
            </AppLink>
            <WhatsAppLink />
          </article>
        </div>
      </section>
      <section id="estimate" className="site-section site-split pricing-estimate">
        <SlabTable slabs={slabs} />
        <PricingCalculator slabs={slabs} />
      </section>
      <section className="site-section site-tinted">
        <h2>See the marginal calculation</h2>
        <p>
          For {exampleCount.toLocaleString("en-IN")} paid reports in one month,
          your report charges are{" "}
          {formatINR(monthlyCostPaise(exampleCount, slabs))}.
        </p>
        <ul>
          {slabs
            .filter((s) => s.from <= exampleCount)
            .map((s) => {
              const count =
                Math.min(exampleCount, s.to ?? exampleCount) - s.from + 1;
              return (
                <li key={s.from}>
                  {count.toLocaleString("en-IN")} reports ×{" "}
                  {formatINR(BigInt(s.ratePaise))} ={" "}
                  {formatINR(BigInt(count * s.ratePaise))}
                </li>
              );
            })}
        </ul>
        <p>
          Earlier reports keep their original charge when you reach the next
          slab.
        </p>
      </section>
      <section className="site-section">
        <h2>Everything included</h2>
        <ul className="site-included">
          {includedFeatures.map((name) => (
            <li key={name}>
              <Check size={17} />
              {name}
            </li>
          ))}
        </ul>
        <p>
          Every lab gets all available features. Planned capabilities are
          labelled Coming soon on the feature pages.
        </p>
      </section>
      <section className="site-section site-tinted">
        <h2>Your wallet in plain words</h2>
        <ul className="site-rule-list">
          <li>
            The charge happens when a case is created and billed. Additional
            tests on that case add no second report charge.
          </li>
          <li>
            A case with a ₹0 bill total is free and does not count in the
            monthly report volume. Outsourced cases use the same pricing.
          </li>
          <li>
            The report count resets on the first of each month in Asia/Kolkata.
            Refunds leave that count intact.
          </li>
          <li>
            Cancel the whole case before any sample collection to recover its
            stored charge. Partial cancellation gives no refund.
          </li>
          <li>
            Paid wallet credit never expires. Unused trial credit expires after
            seven days. Top-ups attract 18% GST, paid in addition to the wallet
            credit.
          </li>
          <li>
            New labs receive {formatINR(BigInt(trialCreditPaise))} starting
            trial credit under the current platform setting.
          </li>
          <li>
            An agreed lab-specific slab override takes precedence over these
            published default rates.
          </li>
        </ul>
      </section>
      <FaqList />
    </>
  );
}

export function ReportPreview({
  sample,
  compact = false,
}: {
  sample: ReportSample;
  compact?: boolean;
}) {
  return (
    <figure className={`sample-report ${compact ? "sample-compact" : ""}`}>
      <figcaption>Sample format: values are illustrative</figcaption>
      <div className="sample-letterhead">
        <strong>Lab Sarthi</strong>
        <span>Report layout preview</span>
      </div>
      <div className="sample-patient">
        <span>Patient — Illustrative adult</span>
        <span>Specimen — {sample.specimen}</span>
        <span>Case — SAMPLE</span>
      </div>
      <h3>{sample.title}</h3>
      <table>
        <thead>
          <tr>
            <th scope="col">Investigation</th>
            <th scope="col">Result</th>
            <th scope="col">Unit</th>
            <th scope="col">Adult reference</th>
          </tr>
        </thead>
        <tbody>
          {sample.rows.map(([name, result, unit, reference]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{result}</td>
              <td>{unit}</td>
              <td>{reference}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sample-report-note">
        Illustrative values only. Reference intervals vary with method, age, sex
        and population. The laboratory’s pathologist must validate ranges before
        clinical use.
      </p>
      <div className="sample-signature">
        Authorised signatory area
        <br />
        <small>Preview only</small>
      </div>
    </figure>
  );
}

export function getContentMeta(path: string) {
  const feature = features.find((f) => `/features/${f.slug}` === path);
  if (feature)
    return { title: feature.title, description: feature.description };
  const sample = reportSamples.find(
    (s) => `/report-formats/${s.slug}-report-format` === path,
  );
  if (sample)
    return {
      title: `${sample.title} report format`,
      description: `View an illustrative ${sample.title} report layout with units and adult reference information. Values are illustrative.`,
    };
  const article = [...guidePages, ...informationPages].find(
    (p) => p.path === path,
  );
  if (article) return article;
  return (
    {
      "/features": {
        title: "Features for your laboratory’s working day",
        description:
          "Explore Lab Sarthi’s registration, collection, results, review, reporting and staff workflows, with roadmap items clearly marked.",
      },
      "/report-formats": {
        title: "Sample pathology report formats",
        description:
          "Explore twelve illustrative report layouts with units and adult reference information for common laboratory investigations.",
      },
      "/resources": {
        title: "Resources for a connected laboratory",
        description:
          "Practical guides to choosing pathology software and supporting traceable laboratory practices.",
      },
      "/locations": {
        title: "Available across India",
        description:
          "Lab Sarthi welcomes pathology laboratories across India. Arrange an online demo from your city.",
      },
      "/faq": {
        title: "Frequently asked questions",
        description:
          "Answers about report pricing, wallet credit, cancellations, setup and the features available in Lab Sarthi.",
      },
      "/contact": {
        title: "Contact Lab Sarthi",
        description:
          "Tell the Lab Sarthi team about your laboratory and get help with setup, pricing or starting free.",
      },
      "/pricing/custom": {
        title: "Custom pricing for your laboratory",
        description:
          "Tell us about your branches, expected report volume and requirements for a lab-specific pricing agreement.",
      },
      "/demo": {
        title: "Book a Lab Sarthi demo",
        description:
          "Request a guided walkthrough of Lab Sarthi’s patient, sample, billing and reporting workflow.",
      },
    } as Record<string, { title: string; description: string }>
  )[path];
}

export function ContentPage({ path }: { path: string }) {
  const meta = getContentMeta(path);
  const feature = features.find((f) => `/features/${f.slug}` === path);
  const sample = reportSamples.find(
    (s) => `/report-formats/${s.slug}-report-format` === path,
  );
  const article = [...guidePages, ...informationPages].find(
    (p) => p.path === path,
  );
  if (path === "/resources") return <ResourcesPage />;
  const guide = guidePages.find((p) => p.path === path);
  if (guide) return <GuidePage guide={guide} />;
  return (
    <>
      <PageIntro
        action={path === "/features" ? { label: "Explore features", href: "#feature-list" } : path === "/demo" ? { label: "Request a walkthrough", href: "#demo-request" } : undefined}
        eyebrow={sample ? "REPORT FORMAT LIBRARY" : "LAB SARTHI"}
        title={meta.title}
        description={meta.description}
      />
      {feature && (
        <section className="site-section site-article">
          <h2>In the current release</h2>
          {feature.available.map((text) => (
            <p key={text}>{text}</p>
          ))}
          {feature.roadmap && (
            <>
              <h2>Coming soon</h2>
              {feature.roadmap.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </>
          )}
          <AppLink className="button" href="/features">
            Explore all features ↗
          </AppLink>
        </section>
      )}
      {sample && (
        <section className="site-section">
          <ReportPreview sample={sample} />
          <div className="site-article">
            <h2>What this test measures</h2>
            <p>{sample.measures}</p>
            {sample.note && <p>{sample.note}</p>}
            <p>
              Reference information for this illustration comes from the
              following sources.
            </p>
            <ul>
              {sample.sources.map((source) => (
                <li key={source.url}>
                  <AppLink href={source.url}>
                    {source.title}
                  </AppLink>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {article && (
        <article className="site-section site-article">
          {article.sections.map(([title, text]) => (
            <section key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </section>
          ))}
          {["/privacy", "/terms", "/refund-policy", "/security"].includes(
            path,
          ) && (
            <div>
              Grievance contact: Tech Guru IT Solutions.
              <ContactLinks />
            </div>
          )}
        </article>
      )}
      {path === "/features" && (
        <section id="feature-list" className="site-section feature-directory">
          <FeatureGrid />
        </section>
      )}
      {path === "/report-formats" && (
        <section className="site-section">
          <SiteSearch
            label="Search sample report formats"
            links={reportSamples.map((s) => ({
              href: `/report-formats/${s.slug}-report-format`,
              title: s.title,
              description: s.measures,
            }))}
          />
        </section>
      )}
      {path === "/locations" && (
        <section className="site-section">
          <h2>Your lab can join from anywhere in India.</h2>
          <p>
            Online demonstrations and onboarding are available across India. The
            places below describe service availability.
          </p>
          <div className="site-card-grid">
            {[
              [
                "North",
                "Delhi, Uttar Pradesh, Haryana, Punjab, Rajasthan, Uttarakhand, Himachal Pradesh, Jammu and Kashmir, Ladakh, Chandigarh",
                "Delhi, Lucknow, Jaipur, Chandigarh, Dehradun, Mathura",
              ],
              [
                "West & Central",
                "Maharashtra, Gujarat, Madhya Pradesh, Chhattisgarh, Goa, Dadra and Nagar Haveli and Daman and Diu",
                "Mumbai, Pune, Ahmedabad, Indore, Raipur, Panaji",
              ],
              [
                "South",
                "Karnataka, Tamil Nadu, Telangana, Andhra Pradesh, Kerala, Puducherry, Lakshadweep, Andaman and Nicobar Islands",
                "Bengaluru, Chennai, Hyderabad, Kochi, Visakhapatnam, Port Blair",
              ],
              [
                "East & Northeast",
                "West Bengal, Odisha, Bihar, Jharkhand, Assam, Arunachal Pradesh, Manipur, Meghalaya, Mizoram, Nagaland, Sikkim, Tripura",
                "Kolkata, Bhubaneswar, Patna, Ranchi, Guwahati, Shillong",
              ],
            ].map(([region, states, cities]) => (
              <article className="site-card" key={region}>
                <h3>{region}</h3>
                <p>{states}</p>
                <p>{cities}</p>
              </article>
            ))}
          </div>
        </section>
      )}
      {path === "/faq" && <FaqList />}
      {path === "/pricing/custom" && (
        <section className="site-section site-split">
          <div>
            <h2>Let us work through the numbers.</h2>
            <p>
              Share your branches and monthly volume. Every feature stays
              included; agreed custom rates are applied by our team.
            </p>
            <ContactLinks />
          </div>
          <EnquiryForm custom />
        </section>
      )}
      {(path === "/contact" || path === "/demo") && (
        <section className="site-section site-split">
          <div>
            <h2>
              {path === "/demo"
                ? "Walk through a real lab workflow."
                : "Tell us about your laboratory."}
            </h2>
            <p>
              Share your requirements and our team will follow up by email. Be
              among the first labs to use Lab Sarthi.
            </p>
            {path === "/demo" && <ul className="demo-agenda">
              {["Patient registration and billing", "Sample tracking and result review", "Signed reports and delivery"].map(topic => <li key={topic}><Check size={16} />{topic}</li>)}
            </ul>}
            <ContactLinks />
          </div>
          {path === "/demo" ? <div id="demo-request"><h2>Request your demo</h2><EnquiryForm demo /></div> : <EnquiryForm />}
        </section>
      )}
    </>
  );
}
