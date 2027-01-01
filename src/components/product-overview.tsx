"use client";
import {useEffect, useState} from "react";
import {Globe, Microscope, LayoutDashboard, ArrowUpRight} from "lucide-react";
import {AppLink} from "./app-link";
import {features} from "@/lib/marketing-content";

const areas = [
  {title:"Public website", icon:Globe},
  {title:"Lab workspace", icon:Microscope},
  {title:"Platform admin", icon:LayoutDashboard},
];
const publicLinks = [
  ["Feature directory","Find tools for your daily workflow.","/features"],
  ["Report formats","Explore twelve specimen and result examples.","/report-formats"],
  ["Report pricing","Calculate your monthly report charges.","/pricing"],
];
export function ProductOverview(){
  const [area,setArea]=useState(0);
  const [contacted,setContacted]=useState(false);
  useEffect(()=>{try{setContacted(localStorage.getItem("ls-fictional-enquiry-contacted")==="yes")}catch{}},[]);
  function followUp(){
    setContacted(true);
    try{localStorage.setItem("ls-fictional-enquiry-contacted","yes")}catch{}
  }
  return <section className="product-overview ls-wrap" aria-label="Explore Lab Sarthi">
    <div className="area-switch" role="group" aria-label="Product area">{areas.map(({title,icon:Icon},i)=><button type="button" key={title} aria-pressed={area===i} onClick={()=>setArea(i)}><Icon size={19}/>{title}</button>)}</div>
    <div className="area-content" key={area}>
    {area===0 && publicLinks.map(([name,description,url])=><AppLink key={url} href={url} className="area-item"><strong>{name}<ArrowUpRight size={17}/></strong><span>{description}</span></AppLink>)}
    {area===1 && features.map(f=><AppLink key={f.slug} href={"/features/"+f.slug} className="area-item"><strong>{f.title}<ArrowUpRight size={17}/></strong><span>{f.available[0]}</span>{f.roadmap?.length ? <small>Coming soon · {f.roadmap[0].replace(/^Coming soon[: ·-]*/i,"")}</small>:null}</AppLink>)}
    {area===2 && <><div className="area-item"><strong>Lab accounts</strong><span>Manage labs, reseller pricing and authorised staff access.</span></div><div className="area-item"><strong>Wallet &amp; audit</strong><span>Review credits, pricing slabs, GST settings and authorised adjustments.</span></div><div className="area-item"><strong>Enquiry inbox</strong><span>Fictional enquiry · Lotus Sample Lab, Pune</span><div aria-live="polite">{contacted?"Status · Contacted":<button type="button" className="follow-up" onClick={followUp}>New · Mark contacted →</button>}</div></div></>}
    </div>
  </section>;
}
