// Scroll and interaction motion for the homepage.
// The markup and concept.css already describe the finished state, so the page is complete
// without this file. Everything here is skipped when the visitor prefers reduced motion.
import {gsap} from "gsap";
import {ScrollTrigger} from "gsap/ScrollTrigger";

const SCENE_SECONDS = 5;

export function mountMotion() {
  gsap.registerPlugin(ScrollTrigger);
  const root = document.getElementById("top");
  const byId = (id) => document.getElementById(id);
  const all = (selector, scope = root) => Array.from(scope.querySelectorAll(selector));
  const media = gsap.matchMedia();

  media.add({
    motion: "(prefers-reduced-motion: no-preference)",
    wide: "(min-width: 661px)"
  }, (context) => {
    const {motion, wide} = context.conditions;
    if (!motion) return;
    const lifecycle = new AbortController();
    const on = (target, type, handler, options = {}) => target.addEventListener(type, handler, {...options, signal: lifecycle.signal});
    const undo = [() => lifecycle.abort()];
    root.classList.add("has-motion");
    undo.push(() => root.classList.remove("has-motion"));

    undo.push(sceneAutoplay(on));
    worklistRise();
    caseJourney();
    undo.push(tubeStory(wide));
    undo.push(priceMotion(on));
    undo.push(featureFilter(on));
    reportStudio(on);
    setupDiagrams();
    handset();
    headings();
    undo.push(header(on));
    undo.push(keepTriggersFresh());

    return () => undo.reverse().forEach((step) => step?.());
  });
  return () => media.revert();

  // Hero: the three stages advance on their own and cross-fade.
  function sceneAutoplay(on) {
    const viewer = root.querySelector(".scene-viewer");
    const list = viewer.querySelector(".scene-tabs");
    const tabs = all("[role='tab']", list);
    const panels = viewer.querySelector(".scene-panels");
    const toggle = byId("scene-toggle");
    const holds = new Set();
    let stopped = false;
    let progress;
    const current = () => tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");

    function ghost() {
      all(".scene-ghost", panels).forEach((old) => old.remove());
      const copy = panels.querySelector(".scene:not([hidden])").cloneNode(true);
      copy.className = "scene scene-ghost";
      copy.setAttribute("aria-hidden", "true");
      ["id", "role", "tabindex", "aria-labelledby"].forEach((name) => copy.removeAttribute(name));
      copy.querySelector("figcaption").remove();
      all("[id]", copy).forEach((node) => node.removeAttribute("id"));
      panels.append(copy);
      gsap.to(copy, {autoAlpha: 0, duration: .55, ease: "power1.inOut", onComplete: () => copy.remove()});
    }
    function run() {
      progress?.kill();
      gsap.set(tabs, {"--fill": 0});
      if (stopped) return;
      progress = gsap.to(tabs[current()], {"--fill": 1, duration: SCENE_SECONDS, ease: "none", paused: holds.size > 0,
        onComplete: () => { ghost(); tabs[(current() + 1) % tabs.length].click(); run(); }});
    }
    function hold(reason, active) {
      if (active) holds.add(reason); else holds.delete(reason);
      progress?.paused(holds.size > 0);
    }
    function stop(value) {
      stopped = value;
      viewer.classList.toggle("is-stopped", value);
      toggle.setAttribute("aria-label", value ? "Play case walkthrough" : "Pause case walkthrough");
      run();
    }
    // Capture phase: copy the outgoing photo before the tab handler swaps it.
    on(list, "click", (event) => {
      const tab = event.target.closest("[role='tab']");
      if (event.isTrusted && tab && tabs.indexOf(tab) !== current()) ghost();
      if (event.isTrusted && tab) queueMicrotask(() => stop(true));
    }, {capture: true});
    on(list, "keydown", (event) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) { ghost(); queueMicrotask(() => stop(true)); }
    }, {capture: true});
    on(toggle, "click", () => stop(!stopped));
    on(panels, "pointerenter", (event) => { if (event.pointerType === "mouse") hold("hover", true); });
    on(panels, "pointerleave", () => hold("hover", false));
    on(document, "visibilitychange", () => hold("tab", document.hidden));
    ScrollTrigger.create({trigger: viewer, start: "top bottom", end: "bottom top", onToggle: (self) => hold("offscreen", !self.isActive)});
    toggle.hidden = false;
    hold("intro", true);
    const intro = gsap.delayedCall(2.6, () => hold("intro", false));
    run();
    return () => { intro.kill(); progress?.kill(); toggle.hidden = true; all(".scene-ghost", panels).forEach((node) => node.remove()); tabs.forEach((tab) => tab.style.removeProperty("--fill")); };
  }

  // Worklist: the screen tilts up to face the reader.
  function worklistRise() {
    const screen = root.querySelector(".rise-screen");
    gsap.fromTo(screen, {rotationX: 30, scale: .88, transformPerspective: 1300, transformOrigin: "50% 0%"},
      {rotationX: 0, scale: 1, ease: "none", scrollTrigger: {trigger: ".rise-zone", start: "top 78%", end: "top 12%", scrub: .3}});
  }

  // How it works: the picture stays and follows the step being read.
  function tubeStory(wide) {
    const stage = byId("how-stage");
    const show = (step) => { stage.dataset.step = String(Math.max(0, step)); };
    show(0);
    all(".how-steps li").forEach((step, index) => ScrollTrigger.create({trigger: step, start: wide ? "center 74%" : "center 90%",
      onEnter: () => show(index), onLeaveBack: () => show(index - 1)}));
    return () => show(3);
  }

  // About: one case travels from reception to release.
  function caseJourney() {
    const section = byId("about");
    const file = section.querySelector(".case-file");
    const steps = all(".case-path li", file);
    const state = file.querySelector(".state.approved");
    const timeline = gsap.timeline({defaults: {ease: "none"}, scrollTrigger: {trigger: file, start: "top 68%", once: true}});
    timeline.timeScale(1.6);
    timeline.fromTo(file.querySelector(".scan-beam"), {x: 0, autoAlpha: 1}, {x: 66, duration: .5, immediateRender: false}, 0)
      .to(file.querySelector(".scan-beam"), {autoAlpha: 0, duration: .1}, .5);
    steps.forEach((step, index) => {
      const at = .5 + index * .9;
      timeline.fromTo(step.children, {opacity: .38}, {opacity: 1, duration: .3}, at)
        .fromTo(step, {"--tick": 0}, {"--tick": 1, duration: .3}, at);
      if (index < steps.length - 1) timeline.fromTo(step, {"--line": 0}, {"--line": 1, duration: .6}, at + .3);
    });
    timeline.fromTo(file.querySelector(".state-wait"), {autoAlpha: 1}, {autoAlpha: 0, duration: .15, immediateRender: true}, 2.75)
      .fromTo(state, {autoAlpha: 0, scale: .92}, {autoAlpha: 1, scale: 1, duration: .3, immediateRender: true}, 2.8)
      .to({}, {duration: .5});
  }

  // Pricing: the amount rolls and one marker slides to the band being filled.
  function priceMotion(on) {
    const output = byId("estimate");
    const roll = document.createElement("span");
    roll.className = "estimate-roll";
    roll.setAttribute("aria-hidden", "true");
    output.after(roll);
    output.classList.add("sr");
    const grid = root.querySelector(".rate-grid");
    const marker = document.createElement("i");
    marker.className = "rate-marker";
    marker.setAttribute("aria-hidden", "true");
    grid.append(marker);
    // Each digit is a strip of 0 to 9. Only the strips whose digit changed move.
    let shape;
    let ready = false;
    function digits(text) {
      const pattern = text.replace(/\d/g, "0");
      if (pattern !== shape) {
        shape = pattern;
        roll.replaceChildren(...Array.from(text, (character) => {
          const cell = document.createElement("span");
          if (!/\d/.test(character)) { cell.textContent = character; return cell; }
          const strip = document.createElement("i");
          strip.append(...Array.from("0123456789", (digit) => { const line = document.createElement("b"); line.textContent = digit; return line; }));
          cell.className = "digit";
          cell.append(strip);
          return cell;
        }));
        void roll.offsetWidth;
      }
      Array.from(text).forEach((character, index) => {
        if (/\d/.test(character)) roll.children[index].firstChild.style.transform = "translateY(" + (ready ? -10 * Number(character) : 0) + "%)";
      });
    }
    let band;
    function place(animate) {
      const next = grid.querySelector(".slab-current");
      const box = next && {x: next.offsetLeft, y: next.offsetTop, width: next.offsetWidth, height: next.offsetHeight, autoAlpha: 1};
      if (!box) gsap.to(marker, {autoAlpha: 0, duration: .2});
      else if (animate && band !== next) gsap.to(marker, {...box, duration: .42, ease: "power3.out", overwrite: true});
      else if (!animate) gsap.set(marker, box);
      band = next;
    }
    function update() {
      place(true);
      digits(output.value);
    }
    digits(output.value);
    place(false);
    on(byId("volume"), "input", update);
    on(byId("volume-range"), "input", update);
    on(window, "pageshow", update);
    const watcher = new ResizeObserver(() => place(false));
    watcher.observe(grid);
    // First view: the strips roll from zero to the monthly figure once.
    ScrollTrigger.create({trigger: ".estimator", start: "top 82%", once: true, onEnter: () => { ready = true; digits(output.value); }});
    return () => { watcher.disconnect(); roll.remove(); marker.remove(); output.classList.remove("sr"); };
  }

  // Features: one marker slides between the teams and the list enters from the side that was chosen.
  function featureFilter(on) {
    const filters = root.querySelector(".filters");
    const buttons = all("[data-filter]", filters);
    const rows = all("[data-teams]");
    const ink = document.createElement("i");
    ink.className = "filter-ink";
    ink.setAttribute("aria-hidden", "true");
    filters.prepend(ink);
    const chosen = () => buttons.findIndex((button) => button.getAttribute("aria-pressed") === "true");
    let current = chosen();
    function place(animate) {
      const button = buttons[current];
      gsap.to(ink, {x: button.offsetLeft, y: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight, duration: animate ? .35 : 0, ease: "power3.out", overwrite: true});
    }
    on(filters, "click", (event) => {
      if (!event.target.closest("[data-filter]")) return;
      const next = chosen();
      if (next === current) return;
      const from = Math.sign(next - current) * (innerWidth < 661 ? 16 : 36);
      current = next;
      place(true);
      gsap.killTweensOf(rows);
      gsap.set(rows, {clearProps: "transform,opacity"});
      gsap.fromTo(rows.filter((row) => !row.hidden), {x: from, opacity: 0}, {x: 0, opacity: 1, duration: .34, ease: "power3.out", stagger: .018, clearProps: "transform,opacity"});
    });
    const watcher = new ResizeObserver(() => place(false));
    watcher.observe(filters);
    return () => { watcher.disconnect(); ink.remove(); };
  }

  // Studio: the report is printed as it scrolls into view, prints again for a new panel, and approval lands as a stamp.
  function reportStudio(on) {
    const proof = byId("proof");
    const stamp = byId("proof-stamp");
    const status = byId("proof-status");
    let approved = status.classList.contains("approved");
    const feed = root.querySelector(".paper-feed");
    const print = gsap.fromTo(feed, {yPercent: -101}, {yPercent: 0, ease: "none",
      scrollTrigger: {trigger: ".studio-zone .proof-shelf", start: "top 88%", end: "top 34%", scrub: .2}});
    function reprint() {
      if (print.scrollTrigger.progress < 1) return;
      gsap.fromTo(feed, {yPercent: -101}, {yPercent: 0, duration: .85, ease: "power2.out", overwrite: false});
    }
    function sync(pressed) {
      const next = status.classList.contains("approved");
      if (pressed && next && !approved) {
        gsap.timeline()
          .fromTo(stamp, {autoAlpha: 0, scale: 1.7, rotation: -4}, {autoAlpha: 1, scale: 1, rotation: -9, duration: .22, ease: "power3.in"})
          .fromTo(proof, {y: 0}, {y: 3, duration: .07, ease: "power1.out", yoyo: true, repeat: 1, clearProps: "transform"});
      } else {
        gsap.killTweensOf(stamp);
        gsap.set(stamp, {clearProps: "all"});
      }
      approved = next;
    }
    on(byId("approve"), "approved", () => sync(true));
    on(byId("panel"), "change", () => { sync(false); reprint(); });
    all(".case-open").forEach((link) => on(link, "click", () => sync(false)));
    // An opened row makes the page longer, so later sections are measured again.
    all(".mobile-case").forEach((row) => on(row, "click", () => gsap.delayedCall(.45, () => ScrollTrigger.refresh())));
  }

  function setupDiagrams() {
    const at = (trigger) => ({scrollTrigger: {trigger, start: "top 78%", once: true}});
    const map = root.querySelector(".map-art");
    gsap.timeline(at(map))
      .fromTo(all(".map-from b", map), {x: -14, opacity: 0}, {x: 0, opacity: 1, duration: .35, ease: "power3.out", stagger: .06})
      .fromTo(all("path", map), {strokeDashoffset: 1}, {strokeDashoffset: 0, duration: .6, ease: "power2.inOut", stagger: .1}, .25)
      .fromTo(all(".map-to b", map), {"--on": 0}, {"--on": 1, duration: .25, stagger: .1}, .75);
    const referral = root.querySelector(".link-art");
    gsap.timeline(at(referral))
      .fromTo(referral.querySelector(".link-line"), {scaleX: 0}, {scaleX: 1, duration: .55, ease: "power2.inOut"}, .15)
      .fromTo(referral.querySelector(".link-case"), {"--on": 0}, {"--on": 1, duration: .3}, .6);
    const sheet = root.querySelector(".sheet-art");
    gsap.timeline(at(sheet))
      .fromTo(sheet.querySelector(".sheet-logo"), {scale: .6, opacity: 0}, {scale: 1, opacity: 1, duration: .35, ease: "power3.out"}, .1)
      .fromTo(sheet.querySelector(".sheet-name"), {clipPath: "inset(0 100% 0 0)"}, {clipPath: "inset(0 0% 0 0)", duration: .4, ease: "power2.out"}, .3)
      .fromTo(all(".sheet-lines i", sheet), {scaleX: 0}, {scaleX: 1, duration: .35, ease: "power2.out", stagger: .07}, .5)
      .fromTo(sheet.querySelector("path"), {strokeDashoffset: 1}, {strokeDashoffset: 0, duration: .7, ease: "power1.inOut"}, .85)
      .fromTo(sheet.querySelector(".sheet-pdf"), {opacity: 0, y: 6}, {opacity: 1, y: 0, duration: .25, ease: "power2.out"}, 1.4);
  }

  function handset() {
    const phone = root.querySelector(".handset");
    const notice = phone.querySelector(".handset-notice");
    gsap.timeline({scrollTrigger: {trigger: phone, start: "top 78%", once: true}})
      .fromTo(phone, {y: 56}, {y: 0, duration: .8, ease: "power3.out", clearProps: "transform"})
      .fromTo(all("#mobile-cases li"), {opacity: 0, y: 10}, {opacity: 1, y: 0, duration: .35, ease: "power2.out", stagger: .09, clearProps: "all"}, .3)
      .fromTo(notice, {autoAlpha: 0, yPercent: -130}, {autoAlpha: 1, yPercent: 0, duration: .45, ease: "power3.out"}, 1.2)
      .to(notice, {autoAlpha: 0, yPercent: -130, duration: .3, ease: "power2.in"}, 4.6);
  }

  // Section titles: the small barcode is scanned, then the heading is revealed.
  function headings() {
    all("main .eyebrow").filter((line) => !line.closest(".hero")).forEach((line) => {
      const title = line.parentElement.querySelector("h2");
      gsap.timeline({scrollTrigger: {trigger: line, start: "top 86%", once: true}})
        .fromTo(line, {clipPath: "inset(0 100% 0 0)"}, {clipPath: "inset(0 0% 0 0)", duration: .5, ease: "power2.out", clearProps: "clipPath"})
        .fromTo(title, {clipPath: "inset(-10% -5% 100% -5%)", y: 14}, {clipPath: "inset(-10% -5% -20% -5%)", y: 0, duration: .55, ease: "power3.out", clearProps: "clipPath,transform"}, .15);
    });
  }

  function header(on) {
    const head = root.querySelector(".site-head");
    const compact = () => head.classList.toggle("is-compact", scrollY > 60);
    on(window, "scroll", compact, {passive: true});
    compact();
    const nav = byId("navigation");
    const menus = all(".nav-disclosure > summary", nav);
    const link = (part) => Array.from(nav.children).find((item) => item.matches("a") && item.getAttribute("href").includes(part));
    const places = [["about", menus[3]], ["visit", menus[2]], ["how", menus[2]], ["pricing", link("pricing")], ["features", menus[0]], ["studio", menus[2]],
      ["connections", menus[2]], ["mobile", menus[2]], ["faq", link("faq")], ["journal", link("journal")]];
    const active = new Set();
    places.forEach(([id, item]) => {
      const section = byId(id);
      if (!section || !item) return;
      ScrollTrigger.create({trigger: section, start: "top 45%", end: "bottom 45%", onToggle: (self) => {
        if (self.isActive) active.add(id); else active.delete(id);
        places.forEach(([, other]) => other?.classList.toggle("is-here", places.some(([key, owner]) => owner === other && active.has(key))));
      }});
    });
    return () => { head.classList.remove("is-compact"); places.forEach(([, item]) => item?.classList.remove("is-here")); };
  }

  // Opening an accordion or filtering the list changes the page height.
  function keepTriggersFresh() {
    let height = root.offsetHeight;
    const refresh = gsap.delayedCall(.25, () => { ScrollTrigger.refresh(); height = root.offsetHeight; }).pause();
    const watcher = new ResizeObserver(() => { if (Math.abs(root.offsetHeight - height) > 1) refresh.restart(true); });
    watcher.observe(root);
    document.fonts?.ready.then(() => refresh.restart(true));
    return () => { watcher.disconnect(); refresh.kill(); };
  }
}
