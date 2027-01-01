"use client";
import {useState} from "react";
import {features, type Feature} from "@/lib/marketing-content";
import {featureGuides} from "@/lib/feature-guides";
import {AppLink} from "./app-link";
import {VisitDemo} from "./kit-parts";

export function FeatureHub(){
  const [query,setQuery]=useState("");
  const visible=features.filter(f=>[f.title,f.description,featureGuides[f.slug].team,...f.available,...(f.roadmap??[])].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="feature-book shell feature-hub"><header className="hub-photo"><span className="eyebrow"><i className="scan-bars" aria-hidden="true"/>Platform features</span><h1>Lab <em>features.</em></h1><p>Follow a patient visit or explore the tools for running your laboratory.</p></header>
    <div className="feature-find"><label>Find a feature<input type="search" placeholder="Try collection, billing or staff" value={query} onChange={e=>setQuery(e.target.value)}/></label>{query&&<button className="btn btn-navy" onClick={e=>{setQuery("");e.currentTarget.parentElement?.querySelector("input")?.focus()}}>Clear search</button>}<span role="status">{visible.length} of {features.length} features</span></div>
    <div className="feature-tiles" key={query}>{visible.map(f=><AppLink key={f.slug} href={"/features/"+f.slug}><small>{featureGuides[f.slug].team}</small><h2>{f.title} ↗</h2><p>{f.description}</p>{f.roadmap&&<span>Includes planned capabilities</span>}</AppLink>)}</div>{!visible.length&&<p>No matching features. Try a team name or clear the search.</p>}
    <section className="hub-handoffs" aria-labelledby="handoffs-title">
      <h2 id="handoffs-title">One visit, from reception to release.</h2>
      <p>Suppose a patient comes in for a CBC and fasting glucose. Here is how the teams share that visit.</p>
      <ol>{[
        ["Reception", "Register both tests on one case, record the payment and give the patient a receipt.", "patient-registration-billing"],
        ["Collection", "Match each required specimen to its accession label. Record who collected it and when.", "sample-collection"],
        ["Bench and review", "Enter the measured values with their units. The pathologist can approve the results or return them with a note.", "lab-result-entry-review"],
        ["Report delivery", "Print the approved report on the lab’s letterhead or share its secure link with the patient.", "pathology-report-templates"]
      ].map(([team,task,slug])=><li key={slug}><h3><AppLink href={"/features/"+slug}>{team} ↗</AppLink></h3><p>{task}</p></li>)}</ol>
    </section>
  </section>
}
export function FeatureArticle({feature:f}:{feature:Feature}){
  const g=featureGuides[f.slug],next=features.find(item=>item.slug===g.next)!;
  return <article className="feature-book shell feature-detail"><header className="hub-photo"><AppLink className="feature-back" href="/features">← All lab features</AppLink><span className="eyebrow"><i className="scan-bars" aria-hidden="true"/>{g.team}</span><h1>{f.title}</h1><p>{f.description}</p></header>
    <div className="feature-spread"><section><h2>How it works</h2><p><strong>{g.team}</strong> · {g.task}</p><ol>{g.steps.map(step=><li key={step}>{step}</li>)}</ol></section>
    {f.slug==="patient-registration-billing"?<VisitDemo/>:<aside><small>Illustrative workspace example</small><h2>{g.document}</h2><dl>{g.example.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></aside>}</div>
    <section><h2>Available in the app</h2><ul>{f.available.map(item=><li key={item}>{item}</li>)}</ul><p>{g.limitation}</p></section>
    {f.roadmap&&<section className="feature-planned"><h2>Coming soon</h2><ul>{f.roadmap.map(item=><li key={item}>{item.replace(/^Coming soon — /,"")}</li>)}</ul></section>}
    <footer><AppLink className="btn btn-navy" href="/features">Explore all features</AppLink> <AppLink className="btn btn-navy" href={"/features/"+g.next}>{next.title} →</AppLink></footer></article>
}
