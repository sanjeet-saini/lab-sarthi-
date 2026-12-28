"use client";
import { useEffect, useState } from "react";
export function LivePrintPreview({draft}:{draft:Record<string,string>}) {
  const [file,setFile]=useState("");
  const [status,setStatus]=useState("");
  useEffect(()=>{
    const abort=new AbortController(); let url="";
    setFile(""); setStatus("Preparing sample PDF…");
    const timer=setTimeout(async()=>{
      try {
        const res=await fetch("/api/settings/preview",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft),signal:abort.signal});
        if(!res.ok)throw new Error((await res.json()).error);
        const blob=await res.blob();
        if(abort.signal.aborted)return;
        url=URL.createObjectURL(blob);setFile(url);
        const pages=res.headers.get("X-Page-Count");
        setStatus("Sample PDF · "+pages+(pages==="1"?" page":" pages"));
      }catch(error){if(!abort.signal.aborted)setStatus((error as Error).message);}
    },600);
    return ()=>{abort.abort();clearTimeout(timer);if(url)URL.revokeObjectURL(url);};
  },[draft]);
  return <section><p role="status">{status}</p>{file && <iframe title="Sample print preview" src={file} style={{width:"100%",height:"22rem",border:0}}/>}</section>;
}
