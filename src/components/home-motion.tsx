"use client";
import {useEffect,useRef,useState} from "react";
import {Brand} from "./ui";

export function MotionHeadline() {
  const [index,setIndex]=useState(0);
  const [paused,setPaused]=useState(false);
  useEffect(()=>{
    const preference=matchMedia("(prefers-reduced-motion: reduce)");
    const timer=setInterval(()=>{if(!paused && !preference.matches && !document.hidden) setIndex(i=>(i+1)%3)},3600);
    return ()=>clearInterval(timer);
  },[paused]);
  return <><h1 aria-label="Your lab. Your care. All in flow."><span className="blur-word">Your lab.</span><br/><span className="blur-word">Your <span key={index} className="swap-word">{["care.","team.","flow."][index]}</span></span><br/><span className="blur-word">All in flow.</span></h1>
    <button className="motion-control" aria-pressed={paused} onClick={()=>{setPaused(!paused);document.querySelector(".ls-home")?.toggleAttribute("data-motion-paused",!paused)}}>{paused?"Resume motion":"Pause motion"}</button></>;
}
export function BrandMarquee(){
  return <div className="brand-loop" aria-hidden="true"><div className="brand-track">{[0,1].map(group=><div key={group}>{[0,1,2,3,4,5].map(i=><Brand key={i}/>)}</div>)}</div></div>;
}
export function RollingCredit({value}:{value:number}){
  const element=useRef<HTMLSpanElement>(null);
  const [shown,setShown]=useState(value);
  useEffect(()=>{
    const node=element.current;
    if(!node || !("IntersectionObserver" in window)) return;
    let frame=0;
    const observer=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return;
      observer.disconnect();
      const start=performance.now();
      function draw(now:number){
        const t=matchMedia("(prefers-reduced-motion: reduce)").matches || node?.closest("[data-motion-paused]") ? 1 : Math.min(1,(now-start)/850);
        setShown(Math.round(value*(1-(1-t)**3)));
        if(t<1) frame=requestAnimationFrame(draw);
      }
      frame=requestAnimationFrame(draw);
    });
    observer.observe(node);
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)};
  },[value]);
  return <span ref={element} aria-label={"₹"+value}><span aria-hidden="true">₹{shown.toLocaleString("en-IN",{minimumFractionDigits:2})}</span></span>;
}
export function CardSpotlights(){
  useEffect(()=>{
    function move(event:PointerEvent){
      if(event.pointerType!=="mouse" || !(event.target instanceof Element))return;
      const card=event.target.closest<HTMLElement>(".ls-home .ls-card");
      if(!card)return;
      const box=card.getBoundingClientRect();
      card.style.setProperty("--spot-x",event.clientX-box.left+"px");
      card.style.setProperty("--spot-y",event.clientY-box.top+"px");
    }
    document.addEventListener("pointermove",move);
    return ()=>document.removeEventListener("pointermove",move);
  },[]);
  return null;
}
