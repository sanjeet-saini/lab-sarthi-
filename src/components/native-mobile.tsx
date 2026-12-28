"use client";
import {useEffect,useState} from "react";
import {Capacitor, registerPlugin} from "@capacitor/core";
const host="app.labsarthi.in";
const native=registerPlugin<{external(o:{url:string}):Promise<void>;shareReport(o:{url:string}):Promise<void>}>("LabMobile");
export function useAndroid(){const [enabled,set]=useState(false);useEffect(()=>set(Capacitor.getPlatform()==="android"&&location.hostname===host),[]);return enabled;}
export async function shareNativeReport(token:string){await native.shareReport({url:new URL("/r/"+encodeURIComponent(token)+"/pdf",location.origin).href});}
export function NativeStartup(){
 const [notice,set]=useState("");
 useEffect(()=>{if(!Capacitor.isNativePlatform() || location.hostname!==host)return;
 let disposed=false, previous=0,timer:ReturnType<typeof setTimeout>;const cleanup:(()=>void)[]=[];
 void import("@capacitor/splash-screen").then(m=>m.SplashScreen.hide()).catch(()=>{});
 if(Capacitor.getPlatform()!=="android")return;
 const click=(event:MouseEvent)=>{const a=event.target instanceof Element?event.target.closest("a[href]"):null;if(!(a instanceof HTMLAnchorElement))return;
 const url=new URL(a.href);if(url.origin!==location.origin || a.target==="_blank" || a.hasAttribute("download") || /\.pdf$|\/pdf$/i.test(url.pathname)){
 event.preventDefault();event.stopImmediatePropagation();void native.external({url:url.href}).catch(()=>set("No app could open this link."));}};
 document.addEventListener("click",click,true);
 void import("@capacitor/app").then(async ({App})=>{
 const listener=await App.addListener("backButton",({canGoBack})=>{
 const dialog=document.querySelector("dialog[open]");if(dialog){dialog.querySelector<HTMLElement>('[aria-label="Close"]')?.click();return;}
 if(["/","/dashboard","/overview"].includes(location.pathname)){if(Date.now()-previous<2000){void App.exitApp();return;}previous=Date.now();set("Press back again to exit");clearTimeout(timer);timer=setTimeout(()=>set(""),2000);}
 else if(canGoBack)history.back();else location.assign("/dashboard");});
 if(disposed)await listener.remove();else cleanup.push(()=>void listener.remove());
 });return()=>{disposed=true;clearTimeout(timer);document.removeEventListener("click",click,true);cleanup.forEach(fn=>fn());};
 },[]);return notice?<div role="status" className="native-toast">{notice}</div>:null;
}
export function ScanTube({onScan,onError}:{onScan:(value:string)=>void;onError:(s:string)=>void}){
 const enabled=useAndroid(),[busy,setBusy]=useState(false);if(!enabled)return null;
 return <button disabled={busy} onClick={async()=>{setBusy(true);try{const {CapacitorBarcodeScanner,CapacitorBarcodeScannerTypeHint}=await import("@capacitor/barcode-scanner");
 const {ScanResult}=await CapacitorBarcodeScanner.scanBarcode({hint:CapacitorBarcodeScannerTypeHint.ALL,scanInstructions:"Scan the sample tube barcode or QR code"});
 const value=ScanResult.trim();if(value && value.length<=160)onScan(value);else if(value)onError("This code is too long for a sample accession.");
 }catch{onError("Scan cancelled or camera unavailable. You can search by accession.");}finally{setBusy(false)}}}>Scan sample tube</button>;
}
