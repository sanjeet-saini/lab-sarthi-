import { UserPlus, TestTube, ClipboardList, FileCheck, Check, MessageCircle, QrCode, Printer, Mail } from "lucide-react";
import { AppLink } from "./app-link";
import { PatientJourney, SearchableFeatures, VolumeSlider } from "./home-interactions";
import { marketingConfig } from "@/lib/marketing-config";
import { formatINR } from "@/lib/money";
import type { PricingSlab } from "@/lib/pricing";
import type { ReactNode } from "react";

const workflow = [
  {icon:UserPlus,title:"Register & bill",text:"Patient details, tests and payment together."},
  {icon:TestTube,title:"Collect samples",text:"Labels, collection time and accountability."},
  {icon:ClipboardList,title:"Enter results",text:"Units, reference bands and flags in view."},
  {icon:FileCheck,title:"Approve & deliver",text:"A reviewed report, ready to share."}
];
const delivery = [
  {icon:MessageCircle,title:"WhatsApp",text:"Share a secure link or use configured automatic document delivery."},
  {icon:QrCode,title:"QR verification",text:"Let recipients check the report identity and status through a QR link."},
  {icon:Printer,title:"Printing",text:"Download an A4 PDF and print reports on your lab’s letterhead."},
  {icon:Mail,title:"Email",text:"Staff invitations and sign-in codes are available. Patient report emailing is Coming soon."}
];
export function PublicHome({slabs, trialCreditPaise, report, faq}:{slabs:PricingSlab[];trialCreditPaise:string;report:ReactNode;faq:ReactNode}) {
  const signup=marketingConfig.appUrl+"/signup";
  const credit=formatINR(BigInt(trialCreditPaise));
  return <div className="ls-home"><section className="ls-hero"><div className="ls-orbs" aria-hidden><i/><i/><i/></div><div className="ls-wrap hero-layout">
    <div className="ls-hero-copy"><h1>Your lab.<br/>Your care.<br/>All in flow.</h1>
      <p>Keep reception, samples and signed reports connected. Lab Sarthi gives your pathology team one clear path through the working day.</p>
      <div className="hero-buttons"><AppLink className="button primary" href={signup}>Start free trial</AppLink><AppLink className="button" href="/demo">Book a demo</AppLink></div>
      <p>Start with <b>{credit.replace(/\.00$/,"")} trial credit</b>, valid for seven days.</p>
      <div className="hero-benefits"><span>Pay per report</span><span>Every feature included</span><span>Your letterhead</span></div>
    </div>
    <div className="workflow-preview"><div className="hero-paper" aria-hidden><b>Lab Sarthi</b><small>Sample report</small><hr/><i/><i/><i/></div>
      <div className="workflow-card glass"><h2>Care, from start to finish.</h2><p>One clear path for your whole team.</p>
        {workflow.map(({icon:Icon,title,text})=><div className="workflow-step" key={title}><span className="ls-icon"><Icon size={22}/></span><div><h3>{title}</h3><p>{text}</p></div></div>)}
        <p className="workflow-foot">A private workspace for each laboratory.</p>
      </div><span className="report-ready"><Check size={18}/> Report ready</span>
    </div>
  </div></section><PatientJourney/><SearchableFeatures/>
  <section className="report-band"><div className="ls-wrap ls-two"><div><h2>Give the details room to be read.</h2><p>Use your own letterhead, clear parameter tables, reference bands and authorised signatures. Review before release and preserve a traceable amendment when a report changes.</p><AppLink href="/report-formats" className="button">Explore sample report formats</AppLink></div>{report}</div></section>
  <section className="ls-wrap ls-section"><h2>Keep the final hand-off simple.</h2><div className="delivery-grid">{delivery.map(({icon:Icon,title,text})=><article className="ls-card" key={title}><span className="ls-icon"><Icon size={22}/></span><h3>{title}</h3><p>{text}</p></article>)}</div></section>
  <section className="ls-wrap lower-section"><div className="price-panel ls-two"><div><h2>Pricing that follows your report volume.</h2><p>One patient case is one report, however many tests it holds. Each new report uses the applicable monthly slab rate. Pricing starts at {formatINR(BigInt(slabs[0].ratePaise)).replace(/\.00$/,"")} per report.</p><p>Start with {credit} trial credit. Paid wallet credit never expires. Unused trial credit expires after seven days.</p><AppLink href="/pricing">See full pricing</AppLink></div><VolumeSlider slabs={slabs} signup={signup}/></div></section>
  <section className="ls-wrap ls-two lower-section"><div><h2>A practical start, with your team.</h2><p>A same-day start is possible once your account, test prices, reference ranges and report settings are ready. We’ll review your existing data and setup needs in the demo.</p><h3>Be among the first labs</h3><p>Bring your everyday workflow into the conversation and help shape what comes next.</p></div>{faq}</section></div>;
}
