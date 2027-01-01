"use client";
import {useEffect,useState,type ReactNode} from "react";
import {footerGroups} from "@/lib/footer-groups";
import {marketingConfig as contact} from "@/lib/marketing-config";
import {LabFaq} from "../faq-section";
import {mountNavigation} from "./navigation";
import "./concept.css";
const preview = process.env.NEXT_PUBLIC_FRONTEND_PREVIEW === "true";
export const assets = preview ? "./preview-assets/concept-home/" : "/concept-home/";
function useHomePrefix(home:boolean){
  const [local,setLocal]=useState(false);
  useEffect(()=>{setLocal(["localhost","127.0.0.1"].includes(location.hostname))},[]);
  return home ? "" : preview ? "./" : local ? "/marketing" : "/";
}
function DirectoryMenu({title,links}:{title:string;links:[string,string][]}){
  const [query,setQuery]=useState("");
  const [[overview,label],...items]=links;
  const results=items.filter(([,name])=>name.toLowerCase().includes(query.trim().toLowerCase()));
  return <details name="main-directory" className="nav-disclosure"><summary>{title}<i className="chevron" aria-hidden="true"/></summary>
    <div className="nav-panel directory-panel"><a href={overview}>{label} →</a>
      <input aria-label={"Search "+title} type="search" placeholder={"Search "+title.toLowerCase()} value={query} onChange={event=>setQuery(event.target.value)}/>
      <div className="directory-items">{results.map(([href,name])=><a key={href} href={href}>{name}</a>)}</div>
      {!results.length && <p role="status">No matching pages.</p>}
    </div></details>;
}
export function ConceptHeader({home=false}:{home?:boolean}){
  const prefix=useHomePrefix(home);
  useEffect(mountNavigation,[]);
  return <><a className="skip-link" href="#main">Skip to content</a>
  <header className="site-head">
    <div className="shell mast">
      <a className="wordmark" href={prefix+"#top"} aria-label="LabSarthi home"><img src={assets+"991a6ef6ed27.png"} width="50" height="46" alt="" /><span>Lab<b>Sarthi</b></span></a>
      <nav id="navigation" aria-label="Main navigation">
        <a href={prefix+"#top"} aria-current={home?"page":undefined}>Home</a>
        <DirectoryMenu title="Features" links={footerGroups[0].links}/><DirectoryMenu title="Report formats" links={footerGroups[1].links}/>
        <details name="main-directory" className="nav-disclosure"><summary>Platform <i className="chevron" aria-hidden="true"></i></summary><div className="nav-panel">
          <a href="/resources">Resources</a><a href={prefix+"#studio"}>Report studio</a><a href={prefix+"#connections"}>Setup &amp; partnerships</a><a href={prefix+"#mobile"}>Mobile workspace</a><a className="tablet-sign-in" href="https://app.labsarthi.in/" target="_blank" rel="noopener noreferrer">Lab sign-in ↗</a>
        </div></details>
        <details name="main-directory" className="nav-disclosure"><summary>About <i className="chevron" aria-hidden="true"/></summary><div className="nav-panel">
          <a href="/about">About Lab Sarthi</a><a href="/about#who-we-are">Who we are</a><a href="/about#what-drives-us">What drives us</a><a href="/about#why-lab-sarthi">Why choose Lab Sarthi?</a><a href="/contact">Contact us</a>
        </div></details><a href="/pricing">Pricing</a><a href={prefix+"#journal"}>Journal</a><a href="/faq">FAQs</a><a className="nav-sign-in" href="https://app.labsarthi.in/" target="_blank" rel="noopener noreferrer">Lab sign-in ↗</a>
      </nav>
      <div className="mast-actions"><a className="login-link" href="https://app.labsarthi.in/" target="_blank" rel="noopener noreferrer">Lab sign-in ↗</a><a className="btn btn-navy nav-demo" href="/demo">Book a demo <span className="go" aria-hidden="true">↗</span></a><button type="button" className="menu-switch" id="menu-switch" aria-label="Open navigation" aria-expanded="false" aria-controls="navigation"><i></i><i></i></button></div>
    </div>
  </header>
</>;
}
export function ConceptFooter({home=false}:{home?:boolean}){
  const prefix=useHomePrefix(home);
  const [expanded,setExpanded]=useState<string[]>([]);
  return <footer className="directory-footer">
    <div className="shell">
      <div className="footer-identity"><div><a className="footer-logo" href={prefix+"#top"}><img src={assets+"991a6ef6ed27.png"} width="46" height="46" alt=""/>LabSarthi</a><p>Pathology software for patient registration, sample tracking and reporting.</p></div>
        <address aria-label="Contact Lab Sarthi"><a href={contact.mapHref}>{contact.address}</a><a href={"mailto:"+contact.supportEmail}>{contact.supportEmail}</a>
          {contact.phone && <a href={contact.phoneHref}>{contact.phone}</a>}{contact.whatsappHref && <a href={contact.whatsappHref}>WhatsApp</a>}</address>
      </div>
      <nav aria-label="Footer directory">{footerGroups.map((group,index)=><div key={group.title}><h2><span>{group.title}</span><button type="button" aria-controls={"footer-links-"+index} aria-expanded={expanded.includes(group.title)} onClick={()=>setExpanded(current=>current.includes(group.title)?current.filter(title=>title!==group.title):[...current,group.title])}>{group.title}</button></h2><ul id={"footer-links-"+index} data-open={expanded.includes(group.title)}>{group.links.map(([href,label])=><li key={href}><a href={href}>{label}</a></li>)}</ul></div>)}</nav>
      <div className="footer-credit"><span>Built by Tech Guru IT Solutions · New Delhi</span><a href="#top">Back to top ↑</a></div>
    </div>
  </footer>;
}
export function FeatureFrame({children}:{children:ReactNode}){
  return <div id="top" className="concept-home"><ConceptHeader/><main id="main">{children}<LabFaq/></main><ConceptFooter/></div>
}

export function PublicPageFrame({children,directory=false}:{children:ReactNode;directory?:boolean}){
  return <><div id="top" className="concept-home public-mast"><ConceptHeader/></div><div className="marketing-page public-site blue-inner"><main id="main">{children}<LabFaq directory={directory}/></main></div><div id="public-footer" className="concept-home"><ConceptFooter/></div></>
}
