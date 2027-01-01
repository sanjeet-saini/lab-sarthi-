"use client";
import {AppLink} from "./app-link";
import {FollowLine, TrayLink} from "./kit-parts";
import {assets} from "./concept-home/chrome";
import {marketingConfig} from "@/lib/marketing-config";
import {informationPages} from "@/lib/marketing-content";

const company = informationPages.find(page => page.path === "/about")!;
const work = [
  {title:"At reception", text:"One visit can include several tests. Reception records the order, the referring doctor and the payment against the same patient case.",href:"/features/patient-registration-billing",link:"Registration and billing"},
  {title:"At the bench", text:"An accession label connects the specimen to its order. Staff record collection before the technician enters results against the test parameters.",href:"/features/sample-collection",link:"Sample collection"},
  {title:"At review", text:"The pathologist can approve the findings or send them back with a note. The approved report carries the laboratory’s own identity.",href:"/features/lab-result-entry-review",link:"Result entry and review"}
];

export function AboutPage(){
  return <article className="about-page">
    <header className="about-team-cover"><div className="shell"><p className="eyebrow"><i className="scan-bars" aria-hidden="true"/>About Lab Sarthi</p><h1>Built around the working day <em>of a lab.</em></h1><p>{company.description}</p><AppLink className="btn btn-navy" href="/features">Explore lab features ↗</AppLink></div></header>
    <section className="about-story" id="who-we-are"><div className="shell"><h2>Who we are</h2><div><p>{company.sections[0][1]}</p><h3>Who builds Lab Sarthi?</h3><p>Our team at Tech Guru IT Solutions is based in New Delhi. We welcome founding labs to bring their test lists and letterheads to a product walkthrough.</p></div></div></section>
    <section className="shell about-section" id="what-drives-us"><h2>What drives us</h2><div className="about-roles">
      <section><h3>Our mission</h3><p>Help the next person in the lab pick up a case with the details they need: the ordered tests at collection, the specimen at the bench and the findings at review.</p></section>
      <section><h3>Our vision</h3><p>Give a neighbourhood pathology lab a workspace that can carry its own name from the reception receipt to the report a patient takes home.</p></section>
      <section><h3>Our focus</h3><p>Make the details easy to check: whose sample was collected, which unit belongs beside a result and who approved the final report.</p></section>
    </div></section>
    <section className="shell about-section" id="why-lab-sarthi"><h2>Why choose Lab Sarthi?</h2><div className="about-roles">
      <section><h3>Know the cost of a visit</h3><p>A billable patient case counts once even when it contains several tests. Enter your monthly case volume to see the charge for each pricing slab.</p><AppLink className="text-action" href="/pricing">Calculate monthly charges ↗</AppLink></section>
      <section><h3>Keep approval accountable</h3><p>Assign entry and review permissions to the people doing the work. Corrections after approval follow an amendment workflow.</p><AppLink className="text-action" href="/features/lab-staff-permissions">Explore staff access ↗</AppLink></section>
      <section><h3>Keep your lab’s identity</h3><p>Preview the letterhead, signatory area and QR placement on an A4 report before saving the lab’s print settings.</p><AppLink className="text-action" href="/features/pathology-report-templates">Explore report templates ↗</AppLink></section>
    </div></section>
    <section className="shell about-section"><h2>What we provide</h2><p>Follow the same patient case through the three desks that handle it.</p><FollowLine>{work.map(item=><li key={item.href}><h3>{item.title}</h3><div><p>{item.text}</p><AppLink className="text-action" href={item.href}>{item.link} ↗</AppLink></div></li>)}</FollowLine></section>
    <section className="shell about-proof"><img loading="lazy" src={assets+"313574f2e953.webp"} width="1100" height="825" alt="A pathologist compares a printed worksheet with recorded findings"/><div><h2>Your letterhead, on every approved report.</h2><p>Check how a CBC reads on paper: the patient and specimen details, the measured value beside its unit, the reference interval and the signatory area.</p><AppLink className="text-action" href="/report-formats/cbc-report-format">Read a sample CBC ↗</AppLink></div></section>
    <section className="about-close"><div className="shell"><div><h2>{company.sections[1][0]}</h2><p>{company.sections[1][1]}</p><AppLink className="btn btn-light" href="/demo">Book a demo ↗</AppLink> {marketingConfig.whatsappHref && <a className="about-whatsapp" href={marketingConfig.whatsappHref}>Talk on WhatsApp ↗</a>}</div><address><strong>Tech Guru IT Solutions</strong><span>{marketingConfig.address}</span><a href={"mailto:"+marketingConfig.supportEmail}>{marketingConfig.supportEmail}</a><a href={marketingConfig.phoneHref}>{marketingConfig.phone}</a></address></div></section>
    <section className="shell about-brochure"><div><h2>Product brochure</h2><p>Keep a one-page guide to lab workflows, report delivery and monthly pricing for your next team discussion.</p></div><TrayLink className="btn btn-navy" href={assets+"lab-sarthi-overview.pdf"} download="Lab-Sarthi-Overview.pdf">Download brochure (PDF)</TrayLink></section>
  </article>
}
