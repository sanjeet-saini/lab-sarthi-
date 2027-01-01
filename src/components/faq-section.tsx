"use client";
import {useState} from "react";
import {faqs} from "@/lib/marketing-content";
import type {ReactNode} from "react";
import {marketingConfig as contact} from "@/lib/marketing-config";

export function FaqSection({title, children, directory=false}: {title:string; children:ReactNode; directory?:boolean}) {
  const [open,setOpen]=useState(false);
  return <section className="lab-faq" id="faq" aria-labelledby="lab-faq-title">
    <header><h2 id="lab-faq-title">{title}</h2><p>Answers for teams evaluating Lab Sarthi for their laboratory.</p></header>
    <div className="lab-faq-layout"><aside><h3>Still have questions?</h3><button className="faq-contact-toggle" aria-expanded={open} aria-controls="faq-contact-info" onClick={()=>setOpen(!open)}>Contact team {open?"−":"+"}</button><div id="faq-contact-info" data-open={open}><p>Talk through your lab’s workflow with our team.</p>
      {contact.phone && <a href={contact.phoneHref}>{contact.phone}</a>}
      <a href={"mailto:"+contact.supportEmail}>{contact.supportEmail}</a>
      <div className="lab-faq-actions"><a href="/demo">Book a demo</a>{contact.whatsappHref && <a href={contact.whatsappHref}>WhatsApp enquiry</a>}</div>
      {!directory && <a href="/faq">View all FAQs →</a>}
    </div></aside><div className="lab-faq-list">{children}</div></div>
    <section className="faq-demo-invite" id="workflow-demo" aria-labelledby="workflow-demo-title">
      <h2 id="workflow-demo-title">See your lab’s workflow in a demo.</h2>
      <p>Choose the handoff your team wants to see, from the first receipt to the signed report.</p>
      <a href="/demo">Book a demo <span aria-hidden="true">↗</span></a>
    </section>
  </section>
}

const additional = [
  {
    "question": "What counts as a report charge?",
    "answer": "One billable patient case counts once, even when it includes multiple tests. A case billed at ₹0 is free. Earlier cases retain their original rate when you reach a lower-priced band."
  },
  {
    "question": "What should we bring to a demo?",
    "answer": "A sample test list, your prices and a blank letterhead are enough for a useful walkthrough. Use fictional patient details to try the route from invoice to approved PDF."
  },
  {
    "question": "How are corrections handled?",
    "answer": "The reviewer can send findings back with a note. Approval locks the result snapshot. Later corrections use the amendment workflow so the lab can trace the change."
  },
  {
    "question": "Can patients verify their report?",
    "answer": "The lab can share a secure link or print an A4 PDF with a verification QR code. Secure report links can also be shared through WhatsApp."
  },
  {
    "question": "Can we discuss an analyser or an existing setup?",
    "answer": "Include the manufacturer, model and the data you need to exchange in your demo request. The team can check requirements for your specific setup."
  },
  {
    "question": "Who can release a patient report?",
    "answer": "An authorised reviewer approves the results after collection. If single-person approval is disabled, another authorised user must review the results entered by the technician."
  },
  {
    "question": "Can we track doctor commissions or accept home-collection bookings?",
    "answer": "Today you can record the referring doctor on a visit and manage in-lab specimen collection. Commission statements and online home-collection bookings are marked Coming soon."
  }
];

const groups = [
  {name:"Billing", items:[faqs[0], ...faqs.slice(2,6), additional[0]]},
  {name:"Setup", items:[faqs[1], faqs[6], additional[1], additional[4]]},
  {name:"Delivery", items:[faqs[7], additional[3]]},
  {name:"Lab workflow", items:[additional[2], ...additional.slice(5)]}
];

export function LabFaq({directory=false}:{directory?:boolean}) {
  const [query,setQuery]=useState("");
  const [category,setCategory]=useState("");
  const terms=query.trim().toLowerCase().split(/\s+/);
  const matches=groups.filter(group=>!category || group.name===category).map(group=>({
    ...group, items:group.items.filter(({question,answer})=>{
      const text=[group.name,question,answer].join(" ").toLowerCase();
      return terms.every(term=>text.includes(term));
    })
  })).filter(group=>group.items.length);
  const count=matches.reduce((total,group)=>total+group.items.length,0);
  return <FaqSection title="Questions from the lab desk" directory={directory}>
    {directory && <div className="faq-filters">
      <label>Search FAQs<input type="search" placeholder="Try wallet, email or approval" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <label>Category<select value={category} onChange={event=>setCategory(event.target.value)}><option value="">All categories</option>{groups.map(group=><option key={group.name}>{group.name}</option>)}</select></label>
      <span role="status">{count ? count+" question"+(count===1?"":"s") : "No matching questions. Try another word or category."}</span>
      {(query || category) && <button type="button" onClick={()=>{setQuery("");setCategory("")}}>Clear filters</button>}
    </div>}
    {matches.map(group=><div key={group.name}><h3>{group.name}</h3>{group.items.map(item=><details key={item.question}><summary>{item.question}</summary><p>{item.answer}{item===additional[4] && <> <a href="/demo">Discuss our setup ↗</a></>}</p></details>)}</div>)}
  </FaqSection>
}
