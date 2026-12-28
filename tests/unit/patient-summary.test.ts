import {it,expect} from "vitest";
import {makeSummary,blockText,languages,overall,parameterTemplate} from "../../src/lib/patient-summary";
import {altRecheck,implausible} from "../../src/lib/result-validation";
const hb={name:"Hb",value:"14",reference:"12–16",flag:"N",kind:"numeric"};
const test={code:"CBC",name:"CBC",itemId:"a",parameters:[hb]};
it.each(["N","L","H","CL","CH"] as const)("uses the approved %s flag in both languages",flag=>{
  const s=makeSummary([{...test,parameters:[{...hb,flag}]}],"both");
  expect(languages(s)).toEqual(["en","hi"]);
  expect(s.blocks[0].normal).toBe(flag==="N");
  for(const lang of languages(s)){
    const text=blockText(s.blocks[0],lang);
    expect(text).toContain(flag==="N"?(lang==="en"?"within the normal range":"सामान्य सीमा"):parameterTemplate("CBC","Hb")[flag][lang]);
    if(flag.startsWith("C"))expect(text).toContain(lang==="en"?"today":"आज");
  }
  expect(overall(s,"en")).toContain(flag==="N"?"within range: 1":"interpretation: 1");
});
it("withholds an overridden finding until approved and avoids a normal claim without a range",()=>{
 const input=[{...test,parameters:[{...hb,flag:"CH",overrideReason:"Rechecked"}]}];
 expect(makeSummary(input).blocks[0].critical).toBe(false);
 expect(makeSummary(input,"en",true).blocks[0].critical).toBe(true);
 expect(makeSummary([{...test,parameters:[{...hb,reference:""}]}]).blocks[0].normal).toBe(false);
});
it("warns for 9000 ALT while keeping the 10000 override limit",()=>{
 const rule={kind:"numeric",decimals:2,possibleMin:"0",possibleMax:"10000",allowQualifiers:true,options:[]};
 expect(altRecheck("LFT","ALT","U/L","9000",rule)).toBe(true);
 expect(implausible("9000",rule)).toBe(false);
 expect(implausible("10001",rule)).toBe(true);
});
