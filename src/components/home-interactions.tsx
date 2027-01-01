"use client";
import { useState } from "react";
import { UserPlus, TestTube, ClipboardCheck, FileCheck, Plus, Droplet, ChartColumn, Check, Send, Globe, Users, Workflow, ListChecks, ChartPie, Shield, QrCode } from "lucide-react";
import { features } from "@/lib/marketing-content";
import { monthlyCostPaise, type PricingSlab } from "@/lib/pricing";
import { formatINR } from "@/lib/money";
import { AppLink } from "./app-link";

const stages = [
  { name: "Register", icon: Plus, text: "Patient details, tests and payment together." },
  { name: "Collect", icon: Droplet, text: "Labels, collection time and accountability." },
  { name: "Results", icon: ChartColumn, text: "Units, reference bands and flags in view." },
  { name: "Approve", icon: Check, text: "An accountable review step between result entry and delivery." },
  { name: "Deliver", icon: Send, text: "A reviewed report, ready to share by secure link, WhatsApp, QR or print." },
];
export function PatientJourney() {
  const [active, setActive] = useState(0);
  return <section className="journey"><div className="ls-wrap ls-two">
    <div><h2>A clear hand-off at every stage.</h2><p>Know what needs attention before the next patient arrives.</p></div>
    <div><div className="journey-track"><div className="track-line" aria-hidden><i style={{transform: `scaleX(${active / 4})`}} /></div>
      {stages.map(({name,icon:Icon}, i) => <button key={name} type="button" aria-pressed={active === i} data-past={i <= active} onClick={() => setActive(i)}><span><Icon size={20}/></span>{name}</button>)}
    </div><div className="journey-detail" aria-live="polite"><strong>{stages[active].name}</strong><p>{stages[active].text}</p></div></div>
  </div></section>;
}

const featureIcons = [UserPlus, ClipboardCheck, FileCheck, TestTube, Globe, Users, Workflow, ListChecks, ChartPie, Shield];
const featured = ["patient-registration-billing","lab-result-entry-review","pathology-report-templates"];
const ordered = [...featured.map(slug => features.find(f => f.slug === slug)!), ...features.filter(f => !featured.includes(f.slug))];

function SmallPreview({ index }: {index:number}) {
  return <div className="feature-preview" aria-hidden="true">
    {index === 0 ? <><div>Sample bill <span>2 tests</span></div><div>Complete blood count <span>₹300</span></div><div>Lipid profile <span>₹600</span></div><div><strong>Total</strong><strong>₹900</strong></div></> :
      index === 1 ? <><div>Sample results <mark>Awaiting review</mark></div><div>Haemoglobin <b>14.5 g/dL</b></div><i/><div>Platelets <b>250,000 /µL</b></div><i/></> :
      <article><strong>Your lab name</strong><hr/><i/><i/><div>Your letterhead <QrCode size={23}/></div></article>}
  </div>;
}
export function SearchableFeatures() {
  const [query,setQuery] = useState("");
  const term=query.trim().toLowerCase();
  const matches=ordered.filter(f => (f.title+" "+f.description).toLowerCase().includes(term));
  return <section className="ls-wrap ls-section"><div className="feature-heading"><h2>The whole lab, working together.</h2>
    <label>Find the part of your day you want to improve<input type="search" placeholder="Try billing or templates" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    <div className="ls-grid">{matches.map(f=>{const i=ordered.indexOf(f), Icon=featureIcons[i];return <AppLink key={f.slug} className={i<3 && !term ? "ls-card showcase" : "ls-card compact"} href={"/features/"+f.slug}>
      {i<3 && !term && <SmallPreview index={i}/>}<span className="ls-icon"><Icon size={22}/></span><h3>{f.title}</h3><p>{f.description}</p>{f.roadmap && <small>{f.slug === "referral-doctor-commission" ? "Coming soon — commission tracking" : "Includes Coming soon items"}</small>}
    </AppLink>})}</div>{!matches.length && <p role="status">No feature matches that search. Try a shorter word.</p>}
  </section>;
}
const amount=(paise:bigint)=>formatINR(paise).replace(/\.00$/,"");
export function VolumeSlider({ slabs, signup }: {slabs:PricingSlab[]; signup:string}) {
  const [volume,setVolume]=useState(1200);
  const [yearly,setYearly]=useState(false);
  return <div className="ls-slider"><div className="estimate-toggle" role="group" aria-label="Estimate period">{["Monthly","Yearly"].map((name,i)=><button key={name} type="button" aria-pressed={yearly===Boolean(i)} onClick={()=>setYearly(Boolean(i))}>{name}</button>)}</div><div className="volume-head"><label htmlFor="monthly-volume">Reports this month<strong>{volume.toLocaleString("en-IN")}</strong></label>
    <div aria-live="polite">{yearly?"Yearly estimate":"Your month"}<output className="flip-price" key={String(yearly)}>{amount(monthlyCostPaise(volume,slabs)*(yearly?12n:1n))}</output></div></div>
    <input id="monthly-volume" type="range" min="50" max="5000" step="50" value={volume} onChange={e=>setVolume(Number(e.target.value))}/>
    {slabs.map(s=>{const count=Math.max(0,Math.min(volume,s.to ?? volume)-s.from+1);return <div className="volume-row" key={s.from} data-active={count>0}>
      <span><b>{s.name}</b><br/>{s.from.toLocaleString("en-IN")}{s.to ? " – "+s.to.toLocaleString("en-IN") : "+"}</span><span>{formatINR(BigInt(s.ratePaise))} each</span><b>{amount(BigInt(count)*BigInt(s.ratePaise))}</b></div>})}
    <p>{yearly && "Estimate assumes the same report volume each month for 12 months. Slab breakdown is monthly. "}Report charges only. GST of 18% applies on wallet top-ups.</p><AppLink className="button primary" href={signup}>Start free trial</AppLink>
  </div>;
}
