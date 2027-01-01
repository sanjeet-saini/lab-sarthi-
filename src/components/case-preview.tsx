"use client";
import {useRef,useState} from "react";
import {Barcode, ReceiptText, ClipboardList, FileCheck, Send} from "lucide-react";
import {features} from "@/lib/marketing-content";
import {reportSamples} from "@/lib/report-samples";
import {AppLink} from "./app-link";
const cbc=reportSamples[0];
const stages=[
 {name:"Register",title:"Registration receipt",role:"Reception",time:"09:10",icon:ReceiptText,field:"Test ordered",value:cbc.title,change:"Patient visit and bill recorded.",next:"Collect the ordered specimen."},
 {name:"Collect",title:"Specimen label",role:"Collector",time:"09:14",icon:Barcode,field:"Specimen",value:cbc.specimen,change:"Collection time and collector recorded.",next:"Enter results against the accession."},
 {name:"Results",title:"Result worksheet",role:"Technician",time:"10:05",icon:ClipboardList,field:cbc.rows[0][0],value:cbc.rows[0][1]+" "+cbc.rows[0][2],change:"Observed value entered for review.",next:"Send the worksheet to the pathologist."},
 {name:"Approve",title:"Reviewed report",role:"Pathologist",time:"10:18",icon:FileCheck,field:"Report status",value:"Approved",change:"Reviewed report snapshot locked.",next:"Prepare the approved report for delivery."},
 {name:"Deliver",title:"Delivery record",role:"Reception",time:"10:21",icon:Send,field:"Delivery method",value:"Secure report link",change:"Approved report shared with the recipient.",next:"Recipient opens the signed report."}
];
export function CasePreview(){
 const [index,setIndex]=useState(1),refs=useRef<(HTMLButtonElement|null)[]>([]);
 const s=stages[index],Icon=s.icon;
 return <div className="case-board" id="case-preview"><div className="board-top"><b>Case preview</b><span>Fictional record</span></div>
 <div className="case-paper" role="tabpanel" id="case-panel" aria-labelledby={"stage-"+index} tabIndex={0}><div className="artifact-top"><Icon size={36}/><time>{s.time} IST</time></div>{index===1 && <span className="tube" aria-hidden="true"/>}<h2>{s.title}</h2><strong className="accession">LS–02416</strong><div className="barcode" aria-hidden="true"/><dl key={index}><div><dt>{s.field}</dt><dd>{s.value}</dd></div><div><dt>Handled by</dt><dd>{s.role}</dd></div></dl><p>{s.change}</p></div>
 <div role="tablist" aria-label="Patient case stages" className="stage-tabs">{stages.map((item,i)=><button key={item.name} ref={el=>{refs.current[i]=el}} type="button" role="tab" id={"stage-"+i} aria-controls="case-panel" aria-selected={i===index} tabIndex={i===index?0:-1} onClick={()=>setIndex(i)} onKeyDown={e=>{const n=({ArrowLeft:(i+4)%5,ArrowRight:(i+1)%5,Home:0,End:4} as Record<string,number>)[e.key];if(n!==undefined){e.preventDefault();setIndex(n);refs.current[n]?.focus()}}}>{item.name}</button>)}</div><p className="case-next"><b>Next</b> {s.next}</p></div>
}
const groups=[
 ["How does my team run a case?",[0,1,4,5]],["What reaches the patient?",[6,2]],["How do I manage the lab?",[3,7,8,9]]
] as const;
export function FeatureDirectory(){
 const [query,setQuery]=useState(""),input=useRef<HTMLInputElement>(null);
 const matches=features.filter(f=>[f.title,f.description,...f.available,...(f.roadmap||[])].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="directory ls-wrap"><h2>Explore the lab workspace.</h2><div className="directory-search"><label>Search features<input ref={input} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Try billing or collection"/></label>{query&&<button className="button" onClick={()=>{setQuery("");input.current?.focus()}}>Clear search</button>}<span role="status">{matches.length} of {features.length} features</span></div><div className="directory-groups">{groups.map(([title,ids])=>{const items=ids.map(i=>features[i]).filter(f=>matches.includes(f));return items.length>0&&<section key={title}><h3>{title}</h3>{items.map(f=><AppLink className="directory-row" key={f.slug} href={"/features/"+f.slug}><strong>{f.title} ↗</strong><span>{f.description}</span>{f.roadmap?.map(item=><small key={item}>{item}</small>)}</AppLink>)}</section>})}</div>{!matches.length&&<p>Try a test name, a task such as billing, or clear your search to see every feature.</p>}</section>
}

