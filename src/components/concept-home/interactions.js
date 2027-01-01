export function mountConcept() {
    const lifecycle = new AbortController();
    const listen = (target, type, handler) => target.addEventListener(type, handler, {signal: lifecycle.signal});
    const byId = (id) => document.getElementById(id);
    const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
    const make = (tag, value) => {
      const element = document.createElement(tag);
      element.textContent = value;
      return element;
    };

    const sceneTabs = all(".scene-tabs [role='tab']");
    function selectScene(index, focus) {
      sceneTabs.forEach((tab, position) => {
        const active = index === position;
        tab.setAttribute("aria-selected", String(active));
        tab.tabIndex = active ? 0 : -1;
        byId(tab.getAttribute("aria-controls")).hidden = !active;
      });
      sceneTabs[0].parentElement.style.setProperty("--stage",String(index));
      if (focus) sceneTabs[index].focus();
    }
    sceneTabs.forEach((tab, index) => {
      listen(tab, "click", () => selectScene(index, false));
      listen(tab, "keydown", (event) => {
        const last = sceneTabs.length - 1;
        const destinations = {ArrowLeft: (index + last) % sceneTabs.length,
          ArrowRight: (index + 1) % sceneTabs.length, Home: 0, End: last};
        if (!Object.hasOwn(destinations, event.key)) return;
        event.preventDefault();
        selectScene(destinations[event.key], true);
      });
    });

    const bands = [
      {caption: "1–500", capacity: 500, paise: 100},
      {caption: "501–2,000", capacity: 1500, paise: 75},
      {caption: "2,001 onwards", capacity: Infinity, paise: 50}
    ];
    const wholeRupees = new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", maximumFractionDigits: 0});
    const precisionRupees = new Intl.NumberFormat("en-IN", {style: "currency", currency: "INR", minimumFractionDigits: 2});
    const countFormat = new Intl.NumberFormat("en-IN");
    const money = (paise) => (paise % 100 ? precisionRupees : wholeRupees).format(paise / 100);
    const volume = byId("volume");
    const range = byId("volume-range");
    const usages = all("[data-band-usage]");
    function updatePrice(resetRange = false) {
      const cases = volume.valueAsNumber;
      let remaining = cases;
      const amounts = bands.map((band) => {
        const quantity = Math.min(remaining, band.capacity);
        remaining -= quantity;
        return {quantity, charge: quantity * band.paise};
      });
      const total = amounts.reduce((sum, item) => sum + item.charge, 0);
      const valid = Number.isSafeInteger(cases) && cases >= 0 && Number.isSafeInteger(total);
      volume.setAttribute("aria-invalid", String(!valid));
      byId("volume-error").hidden = valid;
      byId("estimate").value = valid ? money(total) : "—";
      usages.forEach((line, index) => {
        const {quantity, charge} = amounts[index];
        line.parentElement.classList.toggle("slab-current", valid && quantity > 0 && !amounts[index + 1]?.quantity);
        line.textContent = valid ? countFormat.format(quantity) + (quantity === 1 ? " case · " : " cases · ") + money(charge) : "—";
      });
      if (valid) {
        range.max = String(Math.max(resetRange ? 5000 : Number(range.max), cases));
        range.value = String(cases);
        byId("range-limit").textContent = countFormat.format(Number(range.max));
        range.style.setProperty("--position", (cases / Number(range.max) * 100) + "%");
      }
    }
    listen(volume, "input", () => updatePrice(true));
    listen(range, "input", () => { volume.value = range.value; updatePrice(); });

    const filterButtons = all("[data-filter]");
    const modules = all("[data-teams]");
    filterButtons.forEach((button) => {
      button.setAttribute("aria-controls", "feature-list");
      listen(button, "click", () => {
        const team = button.dataset.filter;
        filterButtons.forEach((choice) => choice.setAttribute("aria-pressed", String(choice === button)));
        modules.forEach((item) => { item.hidden = team !== "all" && !item.dataset.teams.split(" ").includes(team); });
        byId("module-count").textContent = modules.filter((item) => !item.hidden).length + " features";
      });
    });

    const samples = {
      cbc: {id: "LS-0241", title: "Complete blood count", specimen: "EDTA whole blood",
        results: [["Haemoglobin", "14.5", "g/dL"], ["Total leucocytes", "7,200", "/µL"], ["Platelets", "250,000", "/µL"]]},
      lipid: {id: "LS-0242", title: "Lipid profile", specimen: "Serum",
        results: [["Total cholesterol", "175", "mg/dL"], ["Triglycerides", "110", "mg/dL"], ["HDL cholesterol", "52", "mg/dL"]]},
      thyroid: {id: "LS-0243", title: "Thyroid profile", specimen: "Serum",
        results: [["Total T3", "140", "ng/dL"], ["Total T4", "8.0", "µg/dL"], ["TSH", "2.0", "µIU/mL"]]}
    };
    const approvedCases = new Set();
    const queueStatus = new Map();
    const panel = byId("panel");
    const labName = byId("letterhead-name");
    const approve = byId("approve");
    function rowsOf(values) {
      return values.map((cells) => {
        const row = document.createElement("tr");
        row.append(...cells.map((value) => make("td", value)));
        return row;
      });
    }
    function updateLetterhead() {
      const name = labName.value.trim() || "Your laboratory";
      byId("lab-heading").textContent = name;
      byId("lab-initials").textContent = name.split(/\s+/u).slice(0, 2).map((word) => Array.from(word)[0]).join("").toLocaleUpperCase();
    }
    function updateSample() {
      const sample = samples[panel.value];
      if (!sample) return;
      byId("report-title").textContent = sample.title;
      byId("report-id").textContent = sample.id;
      byId("specimen").textContent = sample.specimen;
      byId("result-rows").replaceChildren(...rowsOf(sample.results));
      const isApproved = approvedCases.has(sample.id);
      const status = byId("proof-status");
      status.classList.toggle("approved", isApproved);
      status.textContent = isApproved ? "Report approved" : "Awaiting review";
      approve.disabled = isApproved;
      byId("approve-label").textContent = isApproved ? "Sample approved" : "Hold to approve";
      approve.style.setProperty("--h", isApproved ? 1 : 0);
      const queue = queueStatus.get(sample.id);
      queue.classList.toggle("approved", isApproved);
      queue.textContent = status.textContent;
    }
    // Worklist rows open in place, one at a time.
    const caseRows = [];
    function openCase(row) {
      caseRows.forEach((item) => {
        const open = item === row && item.firstChild.getAttribute("aria-expanded") !== "true";
        item.firstChild.setAttribute("aria-expanded", String(open));
        item.lastChild.inert = !open;
      });
    }
    Object.entries(samples).forEach(([key, sample]) => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mobile-case";
      const label = document.createElement("span");
      const status = make("span", "Awaiting review");
      status.className = "queue-status";
      queueStatus.set(sample.id, status);
      label.append(make("small", sample.id), make("strong", sample.title), status);
      const plus = document.createElement("i");
      plus.className = "plus";
      plus.setAttribute("aria-hidden", "true");
      button.append(label, plus);
      const more = document.createElement("div");
      more.className = "case-more";
      more.id = "case-" + key;
      button.setAttribute("aria-controls", more.id);
      const inner = document.createElement("div");
      const values = document.createElement("dl");
      sample.results.forEach(([name, value, unit]) => values.append(make("dt", name), make("dd", value + " " + unit)));
      const link = make("a", "Open in Report Studio ↗");
      link.href = "#studio";
      link.className = "case-open";
      inner.append(values, link);
      more.append(inner);
      row.append(button, more);
      caseRows.push(row);
      byId("mobile-cases").append(row);
      listen(button, "click", () => openCase(row));
      listen(link, "click", () => { panel.value = key; updateSample(); showSignature(); });
    });
    openCase();

    // Signature: drawn by hand, or a sample one is written when the report is approved unsigned.
    const pad = byId("sign-pad");
    const signNote = byId("sign-note");
    const signClear = byId("sign-clear");
    const signatures = new Map();
    const sampleStroke = document.createElementNS("http://www.w3.org/2000/svg", "path");
    sampleStroke.setAttribute("d", "M3 17C8 4 13 3 12 11S6 22 12 18 20 6 23 8 18 19 23 17 29 9 32 11 29 18 34 16 41 9 44 12 44 17 59 12");
    let signed = false;
    let drawing = false;
    let writing = 0;
    let last;
    function freshPad() {
      cancelAnimationFrame(writing);
      const scale = devicePixelRatio || 1;
      pad.width = Math.round((pad.clientWidth || 300) * scale);
      pad.height = Math.round((pad.clientHeight || 64) * scale);
      const pen = pad.getContext("2d");
      pen.scale(scale, scale);
      pen.strokeStyle = "#173f8f";
      pen.lineWidth = 2.4;
      pen.lineCap = pen.lineJoin = "round";
      return pen;
    }
    function writeSample(animate) {
      const pen = freshPad();
      const size = pad.clientHeight / 26;
      const length = sampleStroke.getTotalLength();
      const start = performance.now();
      const step = (now) => {
        const reach = animate ? Math.min(1, Math.max(0, (now - start) / 700)) : 1;
        pen.clearRect(0, 0, pad.clientWidth, pad.clientHeight);
        pen.beginPath();
        for (let at = 0; at <= length * reach; at += .5) {
          const point = sampleStroke.getPointAtLength(at);
          pen.lineTo(8 + point.x * size, point.y * size);
        }
        pen.stroke();
        if (reach < 1) writing = requestAnimationFrame(step);
      };
      step(start);
    }
    function showSignature() {
      const id = samples[panel.value]?.id;
      const isApproved = approvedCases.has(id);
      const pen = freshPad();
      signed = isApproved;
      drawing = false;
      pad.classList.toggle("is-locked", isApproved);
      signClear.hidden = true;
      signNote.textContent = isApproved ? "Reviewed, sample signature" : "Reviewer, sign here";
      if (!isApproved) return;
      const saved = signatures.get(id);
      if (!saved) { writeSample(false); return; }
      const image = new Image();
      image.onload = () => { if (samples[panel.value]?.id === id) pen.drawImage(image, 0, 0, pad.clientWidth, pad.clientHeight); };
      image.src = saved;
    }
    const spot = (event) => { const box = pad.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
    listen(pad, "pointerdown", (event) => {
      if (approvedCases.has(samples[panel.value].id) || event.button) return;
      if (!signed) freshPad();
      drawing = true;
      last = spot(event);
      pad.setPointerCapture(event.pointerId);
    });
    listen(pad, "pointermove", (event) => {
      if (!drawing) return;
      const next = spot(event);
      const pen = pad.getContext("2d");
      pen.beginPath();
      pen.moveTo(...last);
      pen.lineTo(...next);
      pen.stroke();
      last = next;
      signed = true;
      signClear.hidden = false;
    });
    ["pointerup", "pointercancel"].forEach((type) => listen(pad, type, () => { drawing = false; }));
    listen(signClear, "click", showSignature);
    listen(panel, "change", () => { updateSample(); showSignature(); });
    let proofTimer;
    listen(labName, "input", ()=>{
      updateLetterhead();
      clearTimeout(proofTimer);
      proofTimer=setTimeout(()=>{
        if(!matchMedia("(prefers-reduced-motion: reduce)").matches)
          byId("lab-heading").animate([{backgroundColor:"#d5eaff"},{backgroundColor:"transparent"}],{duration:650});
      },350);
    });
    lifecycle.signal.addEventListener("abort",()=>clearTimeout(proofTimer));
    // Approval needs a hold, so a stray tap cannot release a report. Assistive technology can still press it.
    let held = 0;
    let holding = false;
    let holdFrame = 0;
    let holdHint;
    function approveSample() {
      const id = samples[panel.value].id;
      if (approvedCases.has(id)) return;
      holding = false;
      held = 0;
      clearTimeout(holdHint);
      approvedCases.add(id);
      signatures.set(id, signed ? pad.toDataURL() : "");
      if (!signed) writeSample(!matchMedia("(prefers-reduced-motion: reduce)").matches);
      signed = true;
      pad.classList.add("is-locked");
      signClear.hidden = true;
      signNote.textContent = "Reviewed, sample signature";
      updateSample();
      approve.dispatchEvent(new Event("approved"));
    }
    function fillHold(before) {
      holdFrame = requestAnimationFrame((now) => {
        const passed = Math.min(64, now - before);
        held = Math.min(1, Math.max(0, held + (holding ? passed / 850 : -passed / 260)));
        approve.style.setProperty("--h", held);
        if (held === 1) approveSample();
        else if (holding || held) fillHold(now);
      });
    }
    function startHold() {
      if (holding || approve.disabled) return;
      holding = true;
      clearTimeout(holdHint);
      byId("approve-label").textContent = "Hold to approve";
      cancelAnimationFrame(holdFrame);
      fillHold(performance.now());
    }
    function endHold() {
      if (!holding) return;
      holding = false;
      byId("approve-label").textContent = "Keep holding";
      holdHint = setTimeout(() => { if (!approve.disabled) byId("approve-label").textContent = "Hold to approve"; }, 1400);
    }
    lifecycle.signal.addEventListener("abort", () => { cancelAnimationFrame(holdFrame); cancelAnimationFrame(writing); clearTimeout(holdHint); });
    listen(approve, "pointerdown", (event) => { if (!event.button) startHold(); });
    ["pointerup", "pointerleave", "pointercancel", "blur"].forEach((type) => listen(approve, type, endHold));
    listen(approve, "contextmenu", (event) => event.preventDefault());
    listen(approve, "keydown", (event) => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) startHold();
    });
    listen(approve, "keyup", (event) => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); endHold(); } });
    listen(approve, "click", (event) => { if (event.detail === 0) approveSample(); });

    const logoFile = byId("logo-file");
    const logoPreview = byId("lab-logo");
    let currentLogo = "";
    let logoRevision = 0;
    listen(byId("add-logo"), "click", () => logoFile.click());
    function setLogo(url) {
      if (currentLogo) URL.revokeObjectURL(currentLogo);
      currentLogo = url;
      if (url) logoPreview.src = url;
      else logoPreview.removeAttribute("src");
      logoPreview.hidden = !url;
      byId("lab-initials").hidden = Boolean(url);
      byId("remove-logo").hidden = !url;
    }
    listen(logoFile, "change", async () => {
      const file = logoFile.files[0];
      if (!file) return;
      const revision = ++logoRevision;
      logoFile.value = "";
      const note = byId("logo-note");
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        note.textContent = "Choose a PNG, JPEG or WebP image.";
        return;
      }
      const url = URL.createObjectURL(file);
      const probe = new Image();
      probe.src = url;
      try {
        await probe.decode();
        if (revision !== logoRevision) { URL.revokeObjectURL(url); return; }
        setLogo(url);
        note.textContent = "Your logo is on the sample.";
      } catch {
        URL.revokeObjectURL(url);
        if (revision === logoRevision) note.textContent = "This image could not be opened. Try another file.";
      }
    });
    listen(byId("remove-logo"), "click", () => {
      ++logoRevision;
      setLogo("");
      byId("logo-note").textContent = "The sample is using your lab initials.";
      byId("add-logo").focus();
    });

    const printContent = byId("print-content");
    function printItem(item) {
      printContent.replaceChildren(item);
      byId("top").classList.add("printing");
      window.print();
    }
    listen(window, "afterprint", () => {
      byId("top").classList.remove("printing");
      printContent.replaceChildren();
    });
    listen(byId("report-print"), "click", () => {
      const copy = byId("proof").cloneNode(true);
      copy.removeAttribute("id");
      const signature = new Image();
      signature.alt = "";
      signature.src = pad.toDataURL();
      signature.className = "sign-print";
      copy.querySelector("canvas").replaceWith(signature);
      copy.querySelector("#sign-clear").remove();
      if (!signed) copy.querySelector("#sign-note").textContent = "Reviewer signature";
      all("[id]", copy).forEach((node) => node.removeAttribute("id"));
      printItem(copy);
    });
    listen(byId("overview-print"), "click", () => {
      const brief = byId("brief").content.cloneNode(true);
      brief.querySelector(".brief-brand").prepend(document.querySelector(".wordmark img").cloneNode());
      brief.querySelector("[data-brief-rates]").append(...rowsOf(bands.map((band) => [band.caption, precisionRupees.format(band.paise / 100)])));
      printItem(brief);
    });

    const reader = byId("article-reader");
    let readerOpener;
    all("[data-article]").forEach((button) => {
      button.setAttribute("aria-label", "Read " + button.closest("article").querySelector("h3").textContent);
      listen(button, "click", () => {
        readerOpener = button;
        byId("article-body").replaceChildren(byId("article-" + button.dataset.article).content.cloneNode(true));
        reader.showModal();
        reader.scrollTop = 0;
        byId("article-title").focus({preventScroll: true});
      });
    });
    listen(byId("close-article"), "click", () => reader.close());
    listen(reader, "click", (event) => {
      if (event.target !== reader) return;
      const bounds = reader.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) reader.close();
    });
    listen(reader, "close", () => readerOpener?.focus({preventScroll: true}));

    const form = byId("enquiry");
    const draft = byId("draft");
    const send = byId("send");
    let sendTurn = 0;
    function sendState(state, label) {
      send.dataset.state = state;
      byId("send-label").textContent = label;
      form.inert = state !== "idle";
    }
    lifecycle.signal.addEventListener("abort", () => { ++sendTurn; });
    listen(byId("turn-range"), "input", (event) => byId("turn").style.setProperty("--x", event.target.value + "%"));
    function editEnquiry(focus) {
      ++sendTurn;
      sendState("idle", "Prepare enquiry");
      form.hidden = false;
      draft.hidden = true;
      if (focus) form.elements.person.focus();
    }
    all('a[href="#demo"]').forEach((link) => {
      listen(link, "click", () => {
        editEnquiry(false);
        byId("topic").value = link.dataset.topic || "Product walkthrough";
      });
    });
    listen(byId("edit-enquiry"), "click", () => editEnquiry(true));
    listen(form, "input", (event) => {
      if (typeof event.target.setCustomValidity === "function") event.target.setCustomValidity("");
    });
    listen(form, "submit", async (event) => {
      event.preventDefault();
      for (const field of [form.elements.person, form.elements.lab, form.elements.email]) {
        field.value = field.value.trim();
        field.setCustomValidity(field.value ? "" : "Please fill in this field.");
      }
      if (!form.reportValidity()) return;
      const data = new FormData(form);
      const topic = data.get("topic");
      const lines = ["Hello LabSarthi team,", "", "I would like to discuss " + topic + ".", "",
        "Name: " + data.get("person"), "Laboratory: " + data.get("lab"), "Email: " + data.get("email")];
      const note = data.get("note").trim();
      if (note) lines.push("", note);
      const message = lines.join("\n");
      byId("draft-message").textContent = message;
      byId("draft-email").href = "mailto:care@labsarthi.in?subject=" + encodeURIComponent("LabSarthi enquiry — " + topic) + "&body=" + encodeURIComponent(message);
      byId("draft-wa").href = "https://wa.me/918800567676?text=" + encodeURIComponent(message);
      // The button shows the work, then the result, before the draft replaces the form.
      const turn = ++sendTurn;
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const pause = (ms) => new Promise((done) => setTimeout(done, ms));
        sendState("busy", "Preparing");
        await pause(700);
        if (turn !== sendTurn) return;
        sendState("done", "Draft ready");
        await pause(650);
        if (turn !== sendTurn) return;
      }
      form.hidden = true;
      draft.hidden = false;
      sendState("idle", "Prepare enquiry");
      byId("draft-title").focus();
    });
    function refreshFields() { updatePrice(); updateLetterhead(); updateSample(); }
    refreshFields();
    showSignature();
    listen(window, "pageshow", refreshFields);
    return () => { lifecycle.abort(); ++logoRevision; if (currentLogo) URL.revokeObjectURL(currentLogo); };
}
