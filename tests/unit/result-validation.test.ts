import { parseCatalogueCsv } from "../../src/lib/catalogue-import";
import { expect, it } from "vitest";
import { acceptsResult, implausible, type ResultRule } from "../../src/lib/result-validation";
const hb: ResultRule = {kind:"numeric",decimals:2,allowQualifiers:true,possibleMin:"1",possibleMax:"25",options:[]};
it.each(["<0.5",">25","14.25",".5"])("accepts numeric %s", value=>expect(acceptsResult(value,hb)).toBe(true));
it.each(["1a","1,000","1 4","1.234","1..4","1e3","<","14.","-5"])("rejects numeric %s on save",value=>expect(acceptsResult(value,hb)).toBe(false));
it("distinguishes editing prefixes, qualifiers, text, mixed and listed answers",()=>{
  expect(acceptsResult("<",hb,true)).toBe(true);
  expect(acceptsResult("<5",{...hb,allowQualifiers:false})).toBe(false);
  expect(acceptsResult("2.0",{...hb,decimals:0})).toBe(false);
  expect(acceptsResult("Not detected",{...hb,kind:"text"})).toBe(true);
  expect(acceptsResult("Not 2",{...hb,kind:"text"})).toBe(false);
  for(const value of ["O Positive","1:160","2-3 /hpf"]) expect(acceptsResult(value,{...hb,kind:"mixed"})).toBe(true);
  expect(acceptsResult("Other",{...hb,kind:"options",options:["Positive"]})).toBe(false);
});
it("warns only if a qualified result necessarily falls outside the inclusive limits",()=>{
  for(const value of ["1","25","<30",">0.5"]) expect(implausible(value,hb)).toBe(false);
  for(const value of ["140",">25","<1"]) expect(implausible(value,hb)).toBe(true);
});

it("maps CSV cells without splitting quoted commas, rejects malformed rows",()=>{
  expect(parseCatalogueCsv('Code,Parameter,resultType\r\nWIDAL,"Titre, serum",mixed')).toEqual([["Code","Parameter","resultType"],["WIDAL","Titre, serum","mixed"]]);
  expect(()=>parseCatalogueCsv('Code,Parameter,resultType\nCBC,"Hb,numeric')).toThrow(/quote/);
});
