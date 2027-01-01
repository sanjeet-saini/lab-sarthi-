"use client";
import {TrayLink, VisitDemo} from "../kit-parts";
import {LabFaq} from "../faq-section";
import {features} from "@/lib/marketing-content";
import {useEffect} from "react";
import {mountConcept} from "./interactions";
import { ConceptHeader, ConceptFooter, assets } from "./chrome";
import {mountMotion} from "./motion";
import "./concept.css";
import "./motion.css";
import "./kit.css";
export function ConceptHome(){
  useEffect(mountConcept, []);
  useEffect(mountMotion, []);
  return <div id="top" className="concept-home">
<ConceptHeader home/>
  <main id="main">
    <section className="shell hero" aria-labelledby="hero-title">
      <div className="hero-copy">
        <p className="eyebrow"><i className="scan-bars" aria-hidden="true"/>Pathology reporting software</p>
        <h1 id="hero-title"><span className="line"><span>Many tests.</span></span> <span className="line"><em>One report.</em></span></h1>
        <p className="lead">Bring the front desk, the bench and the reviewer into one case record. Give patients a finished report in your lab’s name.</p>
        <div className="actions"><a className="btn btn-blue btn-ink" href="/demo">Book a demo <span className="go" aria-hidden="true">↗</span></a><a className="btn btn-crop" href="#studio">Try a sample report</a></div>
        <p className="trial-line">7-day trial · ₹100 in reporting credit</p>
      </div>
      <div className="scene-viewer" role="group" aria-label="Interactive case walkthrough">
        <div className="scene-tabs" role="tablist" aria-label="Case walkthrough stage">
          <button type="button" role="tab" id="scene-tab-collect" aria-controls="scene-collect" aria-selected="true"><small>01</small>Collect</button>
          <button type="button" role="tab" id="scene-tab-review" aria-controls="scene-review" aria-selected="false" tabIndex={-1}><small>02</small>Review</button>
          <button type="button" role="tab" id="scene-tab-release" aria-controls="scene-release" aria-selected="false" tabIndex={-1}><small>03</small>Release</button>
        </div>
        <div className="scene-panels"><span className="photo-label fixed-case">Sample case LS-0241</span>
          <figure id="scene-collect" className="scene" role="tabpanel" tabIndex={0} aria-labelledby="scene-tab-collect">
            <img id="image-collect" src={assets+"03d49e4ba522.webp"} alt="A laboratory technician examines a labelled specimen tube" width="1100" height="825" fetchPriority="high" />
            <figcaption><h2>Specimen collected.</h2><p>The accession label links the tube to the order.</p></figcaption>
          </figure>
          <figure id="scene-review" className="scene" role="tabpanel" tabIndex={0} aria-labelledby="scene-tab-review" hidden>
            <img id="image-review" src={assets+"313574f2e953.webp"} alt="A pathologist at a desk comparing a printed sheet with recorded findings" width="1100" height="825" />
            <figcaption><h2>Results in review.</h2><p>The reviewer checks the findings, units and reference bands.</p></figcaption>
          </figure>
          <figure id="scene-release" className="scene" role="tabpanel" tabIndex={0} aria-labelledby="scene-tab-release" hidden>
            <img id="image-release" src={assets+"726f2f2fc6be.webp"} alt="A receptionist hands a report folder across the laboratory counter" width="1100" height="825" />
            <figcaption><span className="photo-label approved-label">✓ Report approved</span><h2>Ready for the patient.</h2><p>The lab can print its branded PDF or share the report link.</p></figcaption>
          </figure>
        </div>
        <button type="button" className="scene-toggle" id="scene-toggle" aria-label="Pause case walkthrough" hidden><i aria-hidden="true"/></button>
        <div className="merge" aria-hidden="true"><div className="merge-sheet"/><div className="merge-head">One report<i className="barcode"/></div>
          <ul>{["CBC","Lipid","Thyroid"].map(test=><li key={test}>{test}<svg className="tick" viewBox="0 0 14 14"><path pathLength="1" d="M2 7.5 5.6 11 12 3.5"/></svg></li>)}</ul>
        </div>
      </div>
    </section>

    <section className="reason-band" aria-labelledby="why-title"><div className="shell reasons">
      <h2 id="why-title">Why<br /> LabSarthi?</h2>
      <a href="#features"><strong>Trace each case <span className="go-down" aria-hidden="true">↘</span></strong><span>Connect the bill, specimen and reviewed result.</span></a>
      <a href="#studio"><strong>Own the letterhead <span className="go-down" aria-hidden="true">↘</span></strong><span>Your name and logo on the patient’s report.</span></a>
      <a href="#pricing"><strong>Pay by case volume <span className="go-down" aria-hidden="true">↘</span></strong><span>One billed visit covers the tests on its invoice.</span></a>
    </div></section>

    <section className="section rise-zone" id="worklist" aria-labelledby="worklist-title"><div className="shell">
      <div className="section-head"><div><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>Daily worklist</p><h2 id="worklist-title">The whole day in one list.</h2></div><p>See which desk has each case and what it is waiting for.</p></div>
      <div className="rise-screen">
        <div className="rise-side" aria-hidden="true"><strong>LabSarthi</strong><span>Register</span><span className="is-on">Worklist</span><span>Reports</span><span>Billing</span></div>
        <div className="rise-main"><div className="rise-title"><h3>Report worklist</h3><small>Illustrative screen, fictional cases</small></div>
          <table><caption className="sr">Sample worklist</caption><thead><tr><th scope="col">Case</th><th scope="col">Test</th><th scope="col">Desk</th><th scope="col">Status</th></tr></thead>
            <tbody>{[["LS-0240","Urine routine","Released","Report approved"],["LS-0241","Complete blood count","Reviewer","Awaiting review"],["LS-0242","Lipid profile","Bench","Entering results"],["LS-0243","Thyroid profile","Bench","Entering results"],["LS-0244","Vitamin B12","Collection","Sample collected"]].map(([id,test,desk,status],index)=><tr key={id}><td>{id}</td><td>{test}</td><td>{desk}</td><td><span className={index?"state":"state approved"}>{status}</span></td></tr>)}</tbody></table>
        </div>
      </div>
    </div></section>

    <section className="shell section about" id="about" aria-labelledby="about-title">
      <div className="case-file" aria-label="Illustrative case record">
        <div className="file-top"><div><small className="micro">Illustrative case</small><b>LS-0241</b></div><i className="barcode" aria-hidden="true"><span className="scan-beam"/></i></div>
        <h3>Complete blood count</h3><p>EDTA whole blood</p>
        <ol className="case-path"><li><b>Reception</b><span>Visit registered and billed</span><i className="dot" aria-hidden="true"/></li><li><b>Collection desk</b><span>Specimen labelled and collected</span><i className="dot" aria-hidden="true"/></li><li><b>Review desk</b><span>Findings checked and signed off</span><i className="dot" aria-hidden="true"/></li></ol>
        <div className="file-foot"><span>Release status</span><span className="file-status"><span className="state state-wait" aria-hidden="true">In progress</span><span className="state approved">Report approved</span></span></div>
      </div>
      <div className="about-copy">
        <p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>About LabSarthi</p>
        <h2>A shared record for the people behind the report.</h2>
        <p>Tech Guru IT Solutions builds LabSarthi in New Delhi for Indian pathology laboratories. Each team member works on the same visit, from the person who raises the invoice to the pathologist who approves the findings.</p>
        <p>When the case is ready, your lab chooses its letterhead, signatures and delivery format.</p>
        <button className="text-action" id="overview-print" type="button">Print product overview <span className="go" aria-hidden="true">↗</span></button>
      </div>
    </section>

    <section className="section visit-zone" id="visit" aria-labelledby="visit-title"><div className="shell visit-grid">
      <div><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>At reception</p><h2 id="visit-title">The patient, the tests, the bill.</h2><p>Reception finds the patient by mobile number, selects the tests and takes the payment. It all stays on one case.</p><a className="text-action" href="/features/patient-registration-billing">See registration and billing <span className="go" aria-hidden="true">↗</span></a></div>
      <VisitDemo/>
    </div></section>

    <section className="section how-zone" id="how" aria-labelledby="how-title"><div className="shell">
      <div className="section-head"><div><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>How it works</p><h2 id="how-title">From the tube to the signed report.</h2></div></div>
      <div className="how-grid">
        <ol className="how-steps">
          <li><h3>Register the visit.</h3><p>Reception enters the patient, the tests and the bill.</p></li>
          <li><h3>Label and collect.</h3><p>The barcode ties this tube to one patient and one order.</p></li>
          <li><h3>Separate and test.</h3><p>Clear serum sits above the gel, ready for the lipid panel.</p></li>
          <li><h3>Review and release.</h3><p>The reviewer checks each value. Then the patient gets the report.</p></li>
        </ol>
        <div className="how-stage" id="how-stage" data-step="3"><svg viewBox="0 0 380 520" role="img" aria-label="A serum tube is labelled, filled and separated, then its lipid results appear on a report">
          <defs><clipPath id="tube-shape"><path d="M140 96h100v324a50 50 0 0 1-100 0z"/></clipPath></defs>
          <g className="how-report"><rect x="194" y="112" width="178" height="296" rx="5" fill="#fff"/><rect x="194" y="112" width="178" height="7" fill="#0b42aa"/><text x="211" y="151" className="how-name">Lipid profile</text>
            <text x="211" y="196">Total cholesterol</text><text x="211" y="217" className="how-value">175 mg/dL</text><text x="211" y="257">Triglycerides</text><text x="211" y="278" className="how-value">110 mg/dL</text><text x="211" y="318">HDL cholesterol</text><text x="211" y="339" className="how-value">52 mg/dL</text><path d="M212 384c6-22 13-22 11 0 8-17 13-15 11 0 9-10 14-5 29-7" fill="none" stroke="#092653" strokeWidth="2.4" strokeLinecap="round"/></g>
          <g className="how-tube"><path d="M140 96h100v324a50 50 0 0 1-100 0z" fill="#fff" opacity=".85"/>
            <g clipPath="url(#tube-shape)"><rect className="how-blood" x="140" y="205" width="100" height="280" fill="#a3182b"/><rect className="how-serum" x="140" y="205" width="100" height="118" fill="#e3b23c"/><rect className="how-serum" x="140" y="320" width="100" height="20" fill="#f4ecd0"/><rect x="150" y="96" width="12" height="390" fill="#fff" opacity=".35"/></g>
            <path d="M140 96h100v324a50 50 0 0 1-100 0z" fill="none" stroke="#5f83b2" strokeWidth="4"/><rect x="122" y="48" width="136" height="62" rx="6" fill="#d9a32a"/><path d="M144 48v62m18-62v62m18-62v62m18-62v62m18-62v62m18-62v62" stroke="#b98412" strokeWidth="3"/>
            <g className="how-label"><rect x="136" y="225" width="108" height="82" rx="3" fill="#fff" stroke="#9db6d6" strokeWidth="2"/><path d="M148 237v36m5-36v36m8-36v36m4-36v36m9-36v36m5-36v36m8-36v36m5-36v36m9-36v36m5-36v36m8-36v36m5-36v36m7-36v36" stroke="#0c2244" strokeWidth="3"/><text x="190" y="295" textAnchor="middle" className="how-id">LS-0242</text></g></g>
        </svg></div>
      </div>
    </div></section>

    <section className="price-zone section" id="pricing" aria-labelledby="pricing-title"><div className="shell">
      <div className="section-head"><div><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>Report pricing</p><h2 id="pricing-title">One visit. One case charge.</h2></div><p>Each monthly band applies to the cases inside it. All available features are included at every volume.</p></div>
      <div className="price-board">
        <div className="rate-grid">
          <article className="rate"><small>Starter · first 500 cases</small><p>₹1.00 <span>/ case</span></p><strong data-band-usage>500 cases · ₹500</strong></article>
          <article className="rate"><small>Growth · next 1,500</small><p>₹0.75 <span>/ case</span></p><strong data-band-usage>700 cases · ₹525</strong></article>
          <article className="rate"><small>Pro · beyond 2,000</small><p>₹0.50 <span>/ case</span></p><strong data-band-usage>0 cases · ₹0</strong></article>
        </div>
        <div className="estimator">
          <div className="volume-control"><div className="volume-label"><label htmlFor="volume">Monthly billable cases</label><input id="volume" type="number" inputMode="numeric" min="0" step="1" defaultValue="1200" aria-describedby="volume-error" /></div>
            <input id="volume-range" type="range" min="0" max="5000" step="1" defaultValue="1200" aria-label="Adjust monthly billable cases" /><div className="limits"><span>0</span><span id="range-limit">5,000</span></div>
          </div>
          <div className="estimate-result"><small>Estimated monthly wallet usage</small><output id="estimate" htmlFor="volume volume-range">₹1,025</output><p>18% GST applies to wallet top-ups.</p></div>
        </div>
        <p className="input-error" id="volume-error" hidden>Enter a non-negative whole number within the calculator’s range.</p>
      </div>
      <div className="pricing-links"><details><summary>How does the wallet work? <i className="plus" aria-hidden="true"></i></summary><p>The wallet is charged when a billable case is created. A zero-value case is free. The monthly counter restarts on the first day of the month in India. Paid credit carries forward. Trial credit expires after seven days.</p></details><a className="text-action" href="#demo" data-topic="Custom pricing">Custom pricing for chains and resellers <span className="go" aria-hidden="true">↗</span></a></div>
    </div></section>

    <section className="shell section directory" id="features" aria-labelledby="feature-title">
      <div className="directory-intro"><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>Platform features</p><h2 id="feature-title">Inside the workspace.</h2><p>Choose a team to see the tools it uses during a lab visit.</p><a className="text-action" href="/features">Explore all 10 features ↗</a>
        <div className="filters" role="group" aria-label="Filter features by team"><button type="button" data-filter="all" aria-pressed="true">All teams</button><button type="button" data-filter="desk" aria-pressed="false">Reception</button><button type="button" data-filter="bench" aria-pressed="false">Bench</button><button type="button" data-filter="review" aria-pressed="false">Reviewer</button><button type="button" data-filter="owner" aria-pressed="false">Owner</button></div>
      </div>
      <div className="module-list" id="feature-list"><p className="module-count" id="module-count" role="status">10 features</p>
        {features.map((feature,index)=><details key={feature.slug} data-teams={["desk owner","desk bench","desk owner","desk owner","bench owner","bench review","desk review","bench review owner","owner desk","owner"][index]} open={index===0}><summary>{feature.title} <i className="plus" aria-hidden="true"/></summary><p>{feature.description} <a className="text-action" href={"/features/"+feature.slug}>Explore feature ↗</a></p></details>)}
      </div>
    </section>

    <section className="section register-zone" id="register" aria-labelledby="register-title"><div className="shell studio-grid">
      <div className="register-copy"><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>Before and after</p><h2 id="register-title">From the register to the report.</h2><p>Drag the line. The same three results start as a note in the lab register and end as the report your patient receives.</p></div>
      <div className="proof-shelf"><div className="turn" id="turn">
        <div className="turn-note"><p>CBC, LS-0241</p><p>Hb 14.5</p><p>TLC 7200</p><p>Plt 2.5 lakh</p><p>sir to check</p></div>
        <div className="turn-report"><strong>Aster Path Lab</strong><p>Haemoglobin<b>14.5 g/dL</b></p><p>Total leucocytes<b>7,200 /µL</b></p><p>Platelets<b>250,000 /µL</b></p></div>
        <i className="turn-line" aria-hidden="true"/><input id="turn-range" type="range" min="4" max="96" defaultValue="48" aria-label="Compare the register note with the finished report"/>
      </div></div>
    </div></section>

    <section className="studio-zone section" id="studio" aria-labelledby="studio-title"><div className="shell studio-grid">
      <div className="studio-settings">
        <p className="eyebrow inverse"><i className="scan-bars" aria-hidden="true"></i>Interactive report studio</p><h2 id="studio-title">See your lab on the page.</h2>
        <p>Pick a fictional panel, add your letterhead and sign the report. Then hold the button to approve it.</p>
        <div className="studio-fields"><label>Sample panel<select id="panel"><option value="cbc">Complete blood count</option><option value="lipid">Lipid profile</option><option value="thyroid">Thyroid profile</option></select></label>
          <label>Lab name<input id="letterhead-name" maxLength={60} defaultValue="Aster Path Lab" autoComplete="off" /></label>
          <div className="logo-tools"><input type="file" id="logo-file" accept="image/png,image/jpeg,image/webp" aria-label="Choose a lab logo" hidden /><button className="studio-link" id="add-logo" type="button">Add your logo ↗</button><button className="studio-link" id="remove-logo" type="button" hidden>Use initials</button><span id="logo-note" role="status"></span></div>
        </div>
        <div className="actions"><button id="approve" className="btn btn-light hold" type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" opacity=".3"/><circle cx="10" cy="10" r="8" pathLength="1"/><path d="m6.500 10.300 2.500 2.500 4.600-5.200"/></svg><b id="approve-label">Hold to approve</b></button><button className="studio-link" id="report-print" type="button">Print sample ↗</button></div>
      </div>
      <div className="proof-shelf"><i className="printer" aria-hidden="true"/><div className="paper-run"><div className="paper-feed">
        <article className="proof" id="proof" aria-label="Fictional report preview">
          <header className="report-brand"><span id="lab-initials" className="lab-symbol">AP</span><img id="lab-logo" alt="" width="43" height="43" hidden /><div><strong id="lab-heading">Aster Path Lab</strong><small>Diagnostic laboratory</small></div></header>
          <div className="report-heading"><small className="micro">Laboratory report</small><h3 id="report-title">Complete blood count</h3><p><span id="report-id">LS-0241</span> <span aria-hidden="true">/</span> <span id="specimen">EDTA whole blood</span></p><span className="proof-stamp" id="proof-stamp" aria-hidden="true">Approved</span></div>
          <table className="test-table"><caption className="sr">Illustrative test results</caption><thead><tr><th scope="col">Parameter</th><th scope="col">Result</th><th scope="col">Unit</th></tr></thead><tbody id="result-rows"><tr><td>Haemoglobin</td><td>14.5</td><td>g/dL</td></tr><tr><td>Total leucocytes</td><td>7,200</td><td>/µL</td></tr><tr><td>Platelets</td><td>250,000</td><td>/µL</td></tr></tbody></table>
          <div className="sign"><canvas id="sign-pad" role="img" aria-label="Signature area. Draw with a mouse or finger."></canvas><p><span id="sign-note">Reviewer, sign here</span><button id="sign-clear" type="button" hidden>Clear</button></p></div>
          <footer className="proof-footer"><span className="state" id="proof-status" role="status">Awaiting review</span><small>Fictional case · Sample values</small></footer>
        </article>
      </div></div></div>
    </div></section>

    <section className="shell section" id="connections" aria-labelledby="connections-title">
      <div className="section-head"><div><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>Setup &amp; partnerships</p><h2 id="connections-title">Bring your own way of working.</h2></div></div>
      <div className="setup-grid">
        <article className="setup-card"><div className="setup-diagram import-diagram" aria-hidden="true"><div className="map-art"><div className="map-from"><b>Rate (₹)</b><b>Name</b><b>Sample type</b><b>Test code</b></div><svg viewBox="0 0 54 130"><path pathLength="1" d="M0 14C27 14 27 82 54 82"/><path pathLength="1" d="M0 48C27 48 27 14 54 14"/><path pathLength="1" d="M0 82C27 82 27 116 54 116"/><path pathLength="1" d="M0 116C27 116 27 48 54 48"/></svg><div className="map-to"><b>Test</b><b>Code</b><b>Price</b><b>Specimen</b></div></div></div><h3>Import your test list.</h3><p>Map spreadsheet columns to test names, codes, rates and sample types. Preview the rows before importing them into your catalogue.</p><TrayLink className="text-action" href="data:text/csv;charset=utf-8,%EF%BB%BFName%2CTest%20code%2CRate%20%28%E2%82%B9%29%2CSample%20type%0D%0AExample%20Test%2CEXAMPLE%2C125.50%2CBlood%0D%0A" download="LabSarthi-example-tests.csv">Get the example CSV</TrayLink></article>
        <article className="setup-card"><div className="setup-diagram referral-diagram" aria-hidden="true"><div className="link-art"><span>Referring doctor</span><div className="link-line"/><span className="link-case">Patient case</span></div></div><h3>Connect your referral network.</h3><p>Link the referring doctor to each case. Configurable referral commission rates and statements are planned. Reseller terms can be discussed with the team.</p><a className="text-action" href="#demo" data-topic="Commissions &amp; partnerships">Discuss partnership terms <span className="go" aria-hidden="true">↗</span></a></article>
        <article className="setup-card"><div className="setup-diagram identity-diagram" aria-hidden="true"><div className="sheet-art"><div className="sheet-top"><b className="sheet-logo">AP</b><b className="sheet-name">Aster Path Lab</b></div><div className="sheet-lines"><i/><i/><i/></div><b className="sheet-pdf">PDF</b><svg viewBox="0 0 62 24"><path pathLength="1" d="M3 17C8 4 13 3 12 11S6 22 12 18 20 6 23 8 18 19 23 17 29 9 32 11 29 18 34 16 41 9 44 12 44 17 59 12"/></svg></div></div><h3>Launch with your identity.</h3><p>A dedicated white-label workspace can use your lab’s logo and domain. Configure report headers, signatures and print styling for your team.</p><a className="text-action" href="#demo" data-topic="White-label setup">Discuss white labelling <span className="go" aria-hidden="true">↗</span></a></article>
      </div>
    </section>

    <section className="mobile-zone" id="mobile" aria-labelledby="mobile-title"><div className="shell mobile-grid">
      <div className="handset" aria-label="Interactive sample worklist"><div className="handset-top"><strong>LabSarthi</strong><span>Demo workspace</span></div><div className="handset-body"><small className="micro">Fictional cases</small><h3>Report worklist</h3><ul id="mobile-cases"></ul></div><div className="handset-notice" aria-hidden="true"><svg className="tick" viewBox="0 0 14 14"><path pathLength="1" d="M2 7.5 5.6 11 12 3.5"/></svg>LS-0240 · Report approved</div></div>
      <div className="mobile-copy"><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>Mobile workspace</p><h2 id="mobile-title">Your worklist, away from the desk.</h2><p>Open the lab web app on a connected phone and sign in with your staff account. Tap a case in the sample worklist to see its results without leaving the list.</p>
        <details><summary>Add the web app to your phone <i className="plus" aria-hidden="true"></i></summary><p>On Android, use <b>Install Lab Sarthi</b> in the signed-in profile menu. On iPhone, open the workspace in Safari, tap <b>Share</b> and choose <b>Add to Home Screen</b>.</p></details><a className="text-action" href="https://app.labsarthi.in/" target="_blank" rel="noopener noreferrer">Open lab sign-in <span className="go" aria-hidden="true">↗</span></a>
      </div>
    </div></section>

    <LabFaq/>

    <section className="journal-zone section" id="journal" aria-labelledby="journal-title"><div className="shell">
      <div className="section-head"><div><p className="eyebrow"><i className="scan-bars" aria-hidden="true"></i>LabSarthi journal</p><h2 id="journal-title">For the people running the lab.</h2></div><p>Practical guides for reviewing a report, planning a handoff and budgeting for the month.</p></div>
      <div className="stories">
        <article className="story"><div className="story-image" ><img src={assets+"journal-letterhead.webp"} width="1200" height="600" loading="lazy" decoding="async" alt="A printed navy letterhead beside the matching report on a phone"/></div><div className="story-copy"><small className="micro">Report design</small><h3>The first letterhead proof</h3><p>Check a printed copy and the version a patient opens on a phone.</p><button className="text-action" type="button" data-article="proof">Read guide <span className="go" aria-hidden="true">↗</span></button></div></article>
        <article className="story"><div className="story-image" ><img src={assets+"journal-accession.webp"} width="1200" height="600" loading="lazy" decoding="async" alt="Gloved hands scanning the label on a purple-cap specimen tube"/></div><div className="story-copy"><small className="micro">At the bench</small><h3>Follow one accession</h3><p>Use a single case to check the handoff between desks during a demo.</p><button className="text-action" type="button" data-article="case">Read guide <span className="go" aria-hidden="true">↗</span></button></div></article>
        <article className="story"><div className="story-image" ><img src={assets+"journal-budget.webp"} width="1200" height="600" loading="lazy" decoding="async" alt="A lab owner checking monthly accounts with a calculator and receipts"/></div><div className="story-copy"><small className="micro">Lab finance</small><h3>Budget by billed visits</h3><p>Estimate wallet usage when the same invoice contains several tests.</p><button className="text-action" type="button" data-article="cost">Read guide <span className="go" aria-hidden="true">↗</span></button></div></article>
      </div>
    </div></section>

    <section className="contact-zone section" id="demo" aria-labelledby="demo-title"><img className="contact-desk-photo" src={assets+"contact-lab-desk.webp"} alt="" loading="lazy" decoding="async" width="1920" height="1280"/><div className="shell contact-grid">
      <div className="contact-copy"><p className="eyebrow inverse"><i className="scan-bars" aria-hidden="true"></i>Contact &amp; demo</p><h2 id="demo-title">Walk us through your lab day.</h2><p>Choose the part of the workflow you want to see. The LabSarthi team can plan the demo around your test list, reporting format or business model.</p><div className="contact-lines"><a href="mailto:care@labsarthi.in">care@labsarthi.in ↗</a><a href="tel:+918800567676">+91 88005 67676 ↗</a></div></div>
      <div className="enquiry-card">
        <form id="enquiry"><h3>Arrange a walkthrough</h3><div className="form-row"><label>Your name<input required name="person" maxLength={80} autoComplete="name" /></label><label>Lab or organisation<input required name="lab" maxLength={110} autoComplete="organization" /></label></div><label>Work email<input required name="email" type="email" maxLength={180} autoComplete="email" /></label><label>Interested in<select name="topic" id="topic"><option>Product walkthrough</option><option>White-label setup</option><option>Commissions &amp; partnerships</option><option>Custom pricing</option><option>Import &amp; instrument requirements</option><option>General enquiry</option></select></label><label>What should we cover? <small>(optional)</small><textarea name="note" maxLength={700} rows={2}></textarea></label><button className="btn btn-blue send" id="send" type="submit" data-state="idle"><svg className="send-busy" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2a8 8 0 1 1-8 8"/></svg><svg className="send-done" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10.5 4.2 4.2L16 6"/></svg><b id="send-label">Prepare enquiry</b> <span className="go-right" aria-hidden="true">→</span></button><p className="form-foot">Review the draft, then send it by email or WhatsApp.</p></form>
        <div id="draft" hidden><svg className="draft-tick" viewBox="0 0 48 48" aria-hidden="true"><circle pathLength="1" cx="24" cy="24" r="21"/><path pathLength="1" d="M15 24.5 21.5 31 33.5 17.5"/></svg><small className="micro">Demo enquiry</small><h3 tabIndex={-1} id="draft-title">Your draft is ready.</h3><p id="draft-message"></p><div className="actions"><a id="draft-email" className="btn btn-blue">Email draft ↗</a><a id="draft-wa" className="btn btn-line" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a></div><button className="text-action" type="button" id="edit-enquiry">← Edit details</button></div>
      </div>
    </div></section>
  </main>
  <ConceptFooter home/>

  <dialog id="article-reader" aria-labelledby="article-title"><div className="reader-bar"><span className="micro">LabSarthi journal</span><button type="button" id="close-article" aria-label="Close article">×</button></div><div id="article-body"></div></dialog>
  <template id="article-proof" dangerouslySetInnerHTML={{__html: "<small class=\"micro\">Report design</small><h2 tabindex=\"-1\" id=\"article-title\">The first letterhead proof</h2><p>Print a fictional case on the paper used at reception. Start with the longest panel your team regularly issues. Check the lab name, signature area and contact line before tracing a row from the test name to the result and unit.</p><h3>Switch screens</h3><p>Open the same proof on a phone. Zoom into the values and check that a reader can still identify the panel and case. A long test name should wrap without pushing its unit away from the result.</p><h3>Check the handover</h3><p>Ask the reviewer who will sign the report to inspect the final copy. In the lab workspace, scan the verification code on an approved test print and confirm that it opens the matching record.</p>"}} />
  <template id="article-case" dangerouslySetInnerHTML={{__html: "<small class=\"micro\">At the bench</small><h2 tabindex=\"-1\" id=\"article-title\">Follow one accession</h2><p>Bring a familiar panel and a fictional patient visit to the demo. Let reception select the tests and issue the invoice. Write down the case identifier so everyone can follow the same visit.</p><h3>Change hands</h3><p>Ask the collector to find the specimen and its label. Let a technician locate the ordered tests and enter the sample values. At the review desk, ask to see what happens when a finding is sent back with a note.</p><h3>Finish the visit</h3><p>Once approved, compare the report with the order. Check the patient-facing letterhead and open the version intended for delivery. Each person should be able to explain where their own part of the visit starts and ends.</p>"}} />
  <template id="article-cost" dangerouslySetInnerHTML={{__html: "<small class=\"micro\">Lab finance</small><h2 tabindex=\"-1\" id=\"article-title\">Budget by billed visits</h2><p>Use a full calendar month of billable patient cases. A patient with three tests on one invoice contributes one case to the estimate. Leave zero-value cases out of the count.</p><h3>Work through the bands</h3><p>For 1,200 cases, the first 500 use ₹500 and the remaining 700 use ₹525. The estimated wallet usage is ₹1,025 before refunds. Reaching a new band changes the rate on the cases in that band.</p><h3>Plan the top-up</h3><p>Check your paid wallet balance and repeat the calculation for a busy month. Paid credit carries forward and top-ups carry 18% GST. Review actual debits and refunds in the wallet ledger.</p>"}} />
  <template id="brief" dangerouslySetInnerHTML={{__html: "<article class=\"brief\"><div class=\"brief-brand\"><strong>LabSarthi</strong><span>Product overview</span></div><h2>Pathology reporting for Indian laboratories</h2><p>Tech Guru IT Solutions, New Delhi, builds LabSarthi to connect reception, collection, result review and patient delivery in one case record.</p><h3>Inside the workspace</h3><ul><li>Register visits, bill tests and record payments or dues.</li><li>Collect labelled specimens and enter results with units and reference bands.</li><li>Approve findings or return them with a review note. Corrections after release follow the amendment workflow.</li><li>Deliver a lab-branded A4 report or share its secure link. Use QR verification for printed copies.</li></ul><h3>Setup and partnerships</h3><p>Import a CSV or Excel test list after mapping fields and previewing rows. Discuss your letterhead, domain and reseller terms with the team. Referring doctors can be linked to cases. Configurable commissions and statements are planned.</p><h3>Monthly reporting rates</h3><table><thead><tr><th>Cases in the calendar month</th><th>Rate per billed case</th></tr></thead><tbody data-brief-rates></tbody></table><p>One billed case counts once, regardless of the number of tests. Seven-day trial with ₹100 in credit. Wallet top-ups carry 18% GST.</p><h3>Arrange a walkthrough</h3><p>labsarthi.in · care@labsarthi.in · +91 88005 67676</p></article>"}} />
  <div id="print-content" hidden></div>
</div>;
}
