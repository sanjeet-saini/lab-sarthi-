"use client";
import {useEffect, useRef, useState, type CSSProperties, type ReactNode} from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const Tick = () => <svg className="kit-tick" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10.5 4.2 4.2L16 6"/></svg>;

/** A number whose changed digits roll. Screen readers and copied text get the plain value. */
export function RollingText({value}: {value: string}) {
  const characters = Array.from(value);
  return <><span className="kit-sr">{value}</span><span className="reels" aria-hidden="true">{characters.map((character, index) => {
    const key = characters.length - index;
    return /\d/.test(character)
      ? <span className="reel" key={"d" + key} style={{"--n": character} as CSSProperties}><i/></span>
      : <span className="reel-mark" key={"m" + key} data-mark={character}/>;
  })}</span></>;
}

const MOBILE = "98765 43210";
const TESTS = [["Complete blood count", 350], ["Fasting blood glucose", 100], ["Lipid profile", 600]] as const;
// How long each frame stays: empty, the number being typed, patient found, tests, two picks, bill, UPI, paid.
const FRAMES = [700, ...Array.from(MOBILE, () => 80), 1600, 800, 900, 1500, 1100, 1000, 3200];
const FOUND = 12, PICK = 13, BILL = 16, PAID = 18;

/** Registers a sample visit by itself, over and over, while it is on screen. The finished bill is the still version. */
export function VisitDemo() {
  const box = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState(PAID);
  const [moves, setMoves] = useState(false);
  const [seen, setSeen] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (calm()) return;
    setMoves(true);
    setFrame(0);
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), {threshold: .35});
    watcher.observe(box.current!);
    return () => watcher.disconnect();
  }, []);
  useEffect(() => {
    if (!moves || !seen || paused) return;
    const timer = setTimeout(() => setFrame((frame + 1) % FRAMES.length), FRAMES[frame]);
    return () => clearTimeout(timer);
  }, [moves, seen, paused, frame]);
  const stage = frame < PICK ? 0 : frame < BILL ? 1 : 2;
  const picked = (index: number) => index < 2 && frame > PICK + index;
  const total = TESTS.reduce((sum, [, charge], index) => sum + (picked(index) ? charge : 0), 0);
  return <div className="visit" ref={box}>
    <p className="kit-sr">Sample visit LS-0241. Reception finds Asha Verma by mobile number, selects a complete blood count and a fasting blood glucose, takes ₹450 by UPI and gives a receipt.</p>
    <div aria-hidden="true">
      <div className="visit-steps">{["Patient", "Tests", "Bill"].map((step, index) => <b key={step} className={index < stage || frame === PAID ? "is-past" : index === stage ? "is-now" : ""}><Tick/>{step}</b>)}</div>
      <div className="visit-stage" data-stage={stage}>
        <div className="visit-view">
          <small>Mobile number</small><p className={frame < FOUND ? "visit-field is-typing" : "visit-field"}><span>{MOBILE.slice(0, frame)}</span></p>
          <div className={frame >= FOUND ? "visit-found is-on" : "visit-found"}><b>AV</b><p><strong>Asha Verma</strong><span>34 years, female. Last visit in March.</span></p><Tick/></div>
        </div>
        <div className="visit-view">
          {TESTS.map(([test, charge], index) => <p className={picked(index) ? "visit-test is-on" : "visit-test"} key={test}><i><Tick/></i>{test}<span>₹{charge}</span></p>)}
          <p className="visit-total"><span>Total</span><RollingText value={"₹" + total}/></p>
        </div>
        <div className="visit-view">
          <p className="visit-line">Complete blood count<span>₹350</span></p><p className="visit-line">Fasting blood glucose<span>₹100</span></p><p className="visit-line is-sum">To pay<span>₹450</span></p>
          <p className="visit-modes">{["Cash", "UPI", "Card"].map((mode) => <span className={mode === "UPI" && frame > BILL ? "is-on" : ""} key={mode}>{mode}</span>)}</p>
          <p className={frame === PAID ? "visit-paid is-on" : "visit-paid"}><Tick/>Paid. Receipt LS-0241 is ready.</p>
        </div>
      </div>
    </div>
    <div className="visit-foot"><small>Fictional patient, sample charges</small>{moves && <button type="button" onClick={() => setPaused(!paused)}>{paused ? "Play" : "Pause"}</button>}</div>
  </div>;
}

/** A download link whose arrow drops into the tray. */
export function TrayLink({className, href, download, children}: {className: string; href: string; download?: string; children: ReactNode}) {
  const [going, setGoing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <a className={className + " tray"} href={href} download={download} data-going={going || undefined} onClick={() => {
    setGoing(false);
    requestAnimationFrame(() => setGoing(true));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setGoing(false), 1800);
  }}><svg viewBox="0 0 20 20" aria-hidden="true"><path className="tray-arrow" d="M10 2v10M6 8.500l4 4 4-4"/><path d="M3 13v4h14v-4"/></svg><span className="tray-text">{children}</span></a>;
}

/** Writes how far an element has travelled up the screen, 0 to 1, whenever the page scrolls. */
function useTravel(read: (box: DOMRect, height: number) => number, write: (element: HTMLElement, value: number) => void) {
  const target = useRef<HTMLElement>(null);
  useEffect(() => {
    if (calm()) return;
    let waiting = 0;
    const update = () => { waiting = 0; const element = target.current; if (element) write(element, Math.min(1, Math.max(0, read(element.getBoundingClientRect(), innerHeight)))); };
    const ask = () => { waiting ||= requestAnimationFrame(update); };
    update();
    addEventListener("scroll", ask, {passive: true});
    addEventListener("resize", ask);
    return () => { cancelAnimationFrame(waiting); removeEventListener("scroll", ask); removeEventListener("resize", ask); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return target;
}

/** Test names that move only while the reader scrolls. The same names are links in the list below. */
export function TestNames({names}: {names: string[]}) {
  const target = useTravel((box, height) => (height - box.top) / (height + box.height), (element, value) => element.style.setProperty("--m", value.toFixed(4)));
  const half = Math.ceil(names.length / 2);
  return <div className="test-names" ref={target as React.RefObject<HTMLDivElement>} aria-hidden="true">
    {[names.slice(0, half), names.slice(half)].map((row, index) => <p key={index}>{[...row, ...row, ...row].map((name, place) => <span key={place}>{name}</span>)}</p>)}
  </div>;
}

/** Steps on one line. The line grows to the step being read. */
export function FollowLine({children}: {children: ReactNode}) {
  const target = useTravel((box, height) => (height * .66 - box.top) / box.height, (element, value) => {
    element.style.setProperty("--p", value.toFixed(4));
    const reached = value * element.offsetHeight;
    Array.from(element.children).forEach((step) => step.classList.toggle("is-ahead", (step as HTMLElement).offsetTop > reached));
  });
  return <ol className="follow" ref={target as React.RefObject<HTMLOListElement>}>{children}</ol>;
}
