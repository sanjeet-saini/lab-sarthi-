import definitions from "./summary-catalogue.json";
export type Language = "en" | "hi";
export type Pair = Record<Language,string>;
export const flags = ["what","N","L","H","CL","CH"] as const;
export type Template = Record<typeof flags[number],Pair>;
const pair=(en:string,hi:string):Pair=>({en,hi});
const lookup=(dict:Record<string,Pair>,key:string)=>Object.hasOwn(dict,key)?dict[key]:undefined;
export const summaryTitle=pair("Your report in simple words","आपकी रिपोर्ट आसान शब्दों में");
export const summaryFooter=pair("This summary is to help you understand your report. It is not a diagnosis. Please consult your doctor.","यह सारांश आपकी रिपोर्ट समझने में मदद करता है। यह निदान नहीं है। कृपया अपने डॉक्टर से सलाह लें।");
const contact=pair("Please contact your doctor today.","कृपया आज ही अपने डॉक्टर से संपर्क करें।");
export function testPurpose(code:string) {
  return lookup(definitions.tests,code) ?? pair("See the laboratory findings for this test.","इस जाँच के लिए लैब के निष्कर्ष देखें।");
}
export function parameterTemplate(code:string,name:string):Template {
  return {
    what:lookup(definitions.parameters,name) ?? testPurpose(code),
    N:pair(name+" is within the lab’s reference range.",name+" लैब की संदर्भ सीमा में है।"),
    L:pair(name+" is below the lab’s reference range.",name+" लैब की संदर्भ सीमा से कम है।"),
    H:code === "GLU_F" && name.toLowerCase() === "fasting glucose"
      ? pair("Fasting glucose is above this laboratory’s reference range. Persistently high fasting glucose can occur with prediabetes or diabetes. A clinician may repeat the test or check HbA1c to clarify the finding.","खाली पेट शुगर इस लैब की संदर्भ सीमा से अधिक है। बार-बार बढ़ी हुई शुगर प्रीडायबिटीज़ या डायबिटीज़ में दिख सकती है। डॉक्टर पुष्टि के लिए दोबारा जाँच या HbA1c की सलाह दे सकते हैं।")
      : pair(name+" is above the lab’s reference range.",name+" लैब की संदर्भ सीमा से अधिक है।"),
    CL:pair(name+" is critically low.",name+" का स्तर गंभीर रूप से कम है।"),
    CH:pair(name+" is critically high.",name+" का स्तर गंभीर रूप से अधिक है।")
  };
}
export function validTemplate(value:unknown):value is Template {
  if (!value || typeof value!=="object") return false;
  return flags.every(key=>(["en","hi"] as const).every(lang=>{
    const text=(value as Template)[key]?.[lang];
    return typeof text==="string" && !!text.trim() && text.length<=500;
  }));
}
export type SummaryParam={name:string;unit?:string;kind?:string;value:string;reference:string;flag:string;overrideReason?:string|null;summaryTemplate?:Template|null};
export type SummaryTest={name:string;code:string;itemId:string;parameters:SummaryParam[]};
export type SummaryBlock={id:string;name:string;normal:boolean;critical:boolean;text:Pair};
export type Summary={language:"both"|Language;blocks:SummaryBlock[]};
export function languages(s:Summary):Language[]{return s.language==="both"?["en","hi"]:[s.language];}
export function overall(s:Summary,lang:Language){
  const normal=s.blocks.filter(b=>b.normal).length,other=s.blocks.length-normal;
  return lang==="en"?`Tests within range: ${normal}. Tests needing attention or interpretation: ${other}.`:`सीमा में जाँचें: ${normal}। ध्यान या व्याख्या की ज़रूरत वाली जाँचें: ${other}।`;
}
export function blockText(b:SummaryBlock,lang:Language){return b.text[lang]+(b.critical?" "+contact[lang]:"");}
// Only compare plain numeric values with the stored, two-sided lab interval.
function fastingGlucoseDifference(p: SummaryParam): Pair | undefined {
  if (p.overrideReason || p.summaryTemplate || p.flag !== "H" || p.unit !== "mg/dL") return;
  const interval = /^(\d+(?:\.\d+)?)\s*–\s*(\d+(?:\.\d+)?)$/.exec(p.reference.trim());
  if (!interval || !/^\d+(?:\.\d+)?$/.test(p.value.trim())) return;
  const upper = Number(interval[2]);
  const difference = Number(p.value) - upper;
  if (Number(interval[1]) > upper || !Number.isFinite(difference) || difference <= 0) return;
  const delta = Number(difference.toPrecision(12));
  return pair(
    `Your result is ${p.value} mg/dL, ${delta} mg/dL above the lab’s upper reference limit of ${upper} mg/dL.`,
    `आपका परिणाम ${p.value} mg/dL है। यह लैब की ऊपरी संदर्भ सीमा ${upper} mg/dL से ${delta} mg/dL अधिक है।`,
  );
}
export function makeSummary(tests:SummaryTest[],language:Summary["language"]="en",approved=false):Summary {
  const blocks=tests.map(t=>{
    const normalNotes:Pair[]=[];
    const findings:Pair[]=[];let critical=false,unknown=false;
    for(const p of t.parameters){
      if(!approved && p.overrideReason){unknown=true;continue;}
      const template=p.summaryTemplate??parameterTemplate(t.code,p.name);
      if(p.flag==="CL"||p.flag==="CH"||p.flag==="H"||p.flag==="L"){
        if (t.code === "GLU_F" && p.name.toLowerCase() === "fasting glucose") {
          const comparison = fastingGlucoseDifference(p);
          if (comparison) findings.push(comparison);
        }
        findings.push(t.parameters.length === 1 ? template[p.flag] : pair(template.what.en+" "+template[p.flag].en,template.what.hi+" "+template[p.flag].hi));
        critical ||= p.flag==="CL"||p.flag==="CH";
      } else if(p.kind && p.kind!=="numeric" && ["negative","nonreactive","not seen"].includes(p.reference?.trim().toLowerCase()) && ["positive","reactive","seen","detected"].includes(p.value.trim().toLowerCase())) {
        findings.push(pair(p.name+" differs from the expected finding. Please discuss it with your doctor.",p.name+" का निष्कर्ष अपेक्षित निष्कर्ष से अलग है। अपने डॉक्टर से बात करें।"));
      } else if(p.overrideReason || !p.reference || !p.value || p.flag!=="N" || (p.kind && p.kind!=="numeric" && (!["negative","nonreactive","not seen","clear","yellow","brown","formed"].includes(p.reference.toLowerCase()) || p.value.trim().toLowerCase()!==p.reference.trim().toLowerCase()))) unknown=true;
      else if(p.summaryTemplate && (p.summaryTemplate.N.en!==parameterTemplate(t.code,p.name).N.en || p.summaryTemplate.N.hi!==parameterTemplate(t.code,p.name).N.hi)) normalNotes.push(p.summaryTemplate.N);
    }
    const normal=!unknown && !findings.length && !!t.parameters.length;
    const purpose=t.parameters.length===1?(t.parameters[0].summaryTemplate??parameterTemplate(t.code,t.parameters[0].name)).what:testPurpose(t.code);
    if(normal)findings.push(pair("All values in this test are within the normal range.","इस जाँच के सभी मान सामान्य सीमा में हैं।"));
    else if(unknown)findings.push(pair("Some findings need your doctor’s interpretation.","कुछ निष्कर्षों को समझने के लिए अपने डॉक्टर से बात करें।"));
    const lines=[purpose,...findings,...(normal?normalNotes:[])];
    return {id:t.itemId,name:t.name,normal,critical,text:pair(lines.map(p=>p.en).join(" "),lines.map(p=>p.hi).join(" "))};
  });
  return {language,blocks};
}
