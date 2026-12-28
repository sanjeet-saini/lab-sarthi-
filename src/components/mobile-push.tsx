"use client";
import {useEffect,useState} from "react";
import {useAndroid} from "./native-mobile";
export function MobilePush(){
 const android=useAndroid(),[available,show]=useState(false),[subscribed,set]=useState(false),[busy,wait]=useState(false),[error,notify]=useState("");
 useEffect(()=>{if(android)void fetch("/api/mobile/push").then(r=>r.json()).then(d=>{show(d.available);set(d.subscribed)}).catch(()=>{});},[android]);
 if(!available)return null;
 async function save(token:string|null){const r=await fetch("/api/mobile/push",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})});if(!r.ok)throw Error();set(Boolean(token));}
 async function toggle(){
  wait(true);notify("");
  const handles:{remove():Promise<void>}[]=[];
  try{const {PushNotifications:push}=await import("@capacitor/push-notifications");
   if(subscribed){await save(null);await push.unregister();return;}
   if((await push.requestPermissions()).receive!=="granted")throw Error();
   let accept!:(s:string)=>void,reject!:()=>void;
   const registered=new Promise<string>((yes,no)=>{accept=yes;reject=no;});
   handles.push(await push.addListener("registration",v=>accept(v.value)),await push.addListener("registrationError",reject));
   const timer=setTimeout(reject,20000);
   try{await push.register();await save(await registered);}finally{clearTimeout(timer)}
  }catch{notify("Could not update notifications. Check your connection and Android notification permissions.");}
  finally{await Promise.all(handles.map(h=>h.remove()));wait(false)}
 }
 return <><button disabled={busy} onClick={toggle}>{subscribed?"Turn off notifications":"Enable notifications"}</button>{error&&<p role="status">{error}</p>}</>;
}
