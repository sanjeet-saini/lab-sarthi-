import { requireLabPermission } from "@/server/auth/session";
import { NextRequest } from "next/server";
import { previewReportBytes } from "@/server/report/pdf";
import { makeSummary } from "@/lib/patient-summary";
import { assertSameOrigin, fail } from "@/server/http";
import { getSettingsData } from "@/server/settings";
import { syntheticPreview } from "@/server/settings-preview";
import { renderReportHtml } from "@/server/report/render";

export async function GET() {
  try {
    const context = await requireLabPermission("settings.manage");
    const data = await getSettingsData(
      context.lab.id,
      context.user.id,
      "print",
    );
    const html = await renderReportHtml(
      syntheticPreview(data),
      "AAAAAAAAAAAAAAAAAAAAAA",
    );
    const bytes=await previewReportBytes(html);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": 'inline; filename="sample-preview.pdf"',
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-robots-tag": "noindex, nofollow",
        "content-security-policy": "frame-ancestors 'self'",
      },
    });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request:NextRequest){
  try{
    assertSameOrigin(request);
    const ctx=await requireLabPermission("settings.manage");
    const draft=await request.json();
    const data=await getSettingsData(ctx.lab.id,ctx.user.id,"print");
    const sample=syntheticPreview(data);
    const print=sample.settings.print;
    for(const key of ["testPages","showFlags","showPanel","departmentPages","compact","includeSummary","header","footer","method","qr","barcode","colours","collectionTime","tat"] as const){
      if(key in draft)print[key]=draft[key]==="true";
    }
    if(["en","hi","both"].includes(draft.summaryLanguage))print.summaryLanguage=draft.summaryLanguage;
    if(["modern","classic","classic-legacy","letterhead"].includes(draft.template))print.template=draft.template;
    if(["colour","greyscale","monochrome"].includes(draft.mode))print.mode=draft.mode;
    for(const key of ["letterheadMode","footerMode"] as const)
      if(["image","space","none"].includes(draft[key]) || (key==="letterheadMode" && draft[key]==="branded")) print[key]=draft[key];
    for(const key of ["letterheadHeight","footerHeight"] as const)
      if(key in draft) print[key]=Number(draft[key]);
    if(typeof draft.accreditationNumber==="string") print.accreditationNumber=draft.accreditationNumber.slice(0,120);
    if("topMm" in draft)print.topMm=Number(draft.topMm);
    if("bottomMm" in draft)print.bottomMm=Number(draft.bottomMm);
    if(typeof draft.footerLines==="string")print.footerLines=draft.footerLines.slice(0,600);
    if(typeof draft.noteText==="string")print.noteText=draft.noteText.slice(0,180);
    if(/^#[0-9a-f]{6}$/i.test(draft.noteColour))print.noteColour=draft.noteColour;
    if(typeof draft.disclaimer==="string")print.disclaimer=draft.disclaimer.slice(0,3000);
    if(typeof draft.watermark==="string" && draft.watermark.trim())print.watermark="PREVIEW / "+draft.watermark.slice(0,120);
    sample.tests[0].department="Sample department A";
    sample.tests.push({...sample.tests[0],itemId:"sample-two",name:"Second sample test",department:"Sample department B"});
    sample.summary=print.includeSummary===false?undefined:makeSummary(sample.tests,print.summaryLanguage,true);
    const html=await renderReportHtml(sample,"AAAAAAAAAAAAAAAAAAAAAA");
    const bytes=await previewReportBytes(html);
    const count=bytes.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length;
    if(!count)throw new Error("Could not count preview pages");
    return new Response(new Uint8Array(bytes),{headers:{"content-type":"application/pdf","cache-control":"no-store","X-Page-Count":String(count)}});
  }catch(error){return fail(error);}
}
