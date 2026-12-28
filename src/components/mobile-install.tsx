"use client";
import { tenantBrand } from "@/lib/tenant-brand";
import {useEffect,useState} from "react";
import {Capacitor} from "@capacitor/core";
import {MobilePush} from "./mobile-push";
import {AppLink} from "./app-link";
interface InstallPrompt extends Event {prompt():Promise<void>;userChoice:Promise<{outcome:"accepted"|"dismissed"}>}
declare global { interface Window { labSarthiInstallPrompt?:InstallPrompt } }
export function MobileStartup(){
 useEffect(()=>{
  if(location.hostname!=="app.labsarthi.in" && location.origin!==process.env.NEXT_PUBLIC_APP_URL && !["localhost","127.0.0.1"].includes(location.hostname))return;
  const offer=(e:Event)=>{e.preventDefault();window.labSarthiInstallPrompt=e as InstallPrompt;window.dispatchEvent(new Event("labsarthi-install"));};
  const installed=()=>{delete window.labSarthiInstallPrompt;window.dispatchEvent(new Event("labsarthi-install"));};
  window.addEventListener("beforeinstallprompt",offer);window.addEventListener("appinstalled",installed);
  if(!Capacitor.isNativePlatform() && "serviceWorker" in navigator)void navigator.serviceWorker.register("/sw.js").catch(()=>{});
  return()=>{window.removeEventListener("beforeinstallprompt",offer);window.removeEventListener("appinstalled",installed);};
 },[]);return null;
}
export function ProfileMenu({name,role,accountCode}:{name:string;role:string;accountCode:string}){
 const [help,setHelp]=useState(""),[standalone,setStandalone]=useState(false);
 useEffect(()=>{const installed=()=>setStandalone(Boolean(Capacitor.isNativePlatform() || matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & {standalone?:boolean}).standalone));installed();const done=()=>{setStandalone(true);setHelp("");};window.addEventListener("appinstalled",done);return()=>window.removeEventListener("appinstalled",done);},[]);
 async function install(){if(window.labSarthiInstallPrompt){const event=window.labSarthiInstallPrompt;delete window.labSarthiInstallPrompt;try{await event.prompt();if((await event.userChoice).outcome==="accepted")setStandalone(true);}catch{setHelp("Open the browser menu and choose Install app or Add to Home Screen.");}}
 else setHelp(/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1?"In Safari, tap Share, then Add to Home Screen.":"Open the browser menu and choose Install app or Add to Home Screen.");}
 return <details className="mobile-profile" onKeyDown={e=>{if(e.key==="Escape")e.currentTarget.open=false;}}><summary className="user-chip" aria-label="Profile menu"><span className="avatar">{name.slice(0,1)||"L"}</span><span>{name||"My profile"}<small>{role.replaceAll("_"," ")} {accountCode}</small></span></summary><div className="panel profile-options"><AppLink className="button" href="/profile">My profile</AppLink>{!standalone&&<button onClick={install}>Install {tenantBrand.name || "Lab Sarthi"}</button>}<MobilePush/>{help&&<p role="status">{help}</p>}</div></details>;
}
