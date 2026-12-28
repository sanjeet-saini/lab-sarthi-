import {describe,it,expect,vi} from "vitest";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const manifest=JSON.parse(readFileSync("public/manifest.webmanifest","utf8"));
describe("installable mobile shell",()=>{
 it("starts at the dashboard and ships the declared PNG sizes",()=>{
  expect(manifest.start_url).toBe("/dashboard");expect(manifest.display).toBe("standalone");expect(manifest.icons.some((i:{purpose:string})=>i.purpose==="maskable")).toBe(true);
  for(const icon of manifest.icons){const p=readFileSync("public"+icon.src);expect(p.toString("ascii",1,4)).toBe("PNG");expect(p.readUInt32BE(16)+"x"+p.readUInt32BE(20)).toBe(icon.sizes);}
 });
 it("precaches only public assets without credentials and ignores private data",async()=>{
  const handlers:Record<string,(e:unknown)=>void>={},put=vi.fn(),fetch=vi.fn(async(p:string)=>new Response("public",{headers:{"content-type":p.endsWith("png")?"image/png":"text/html"}}));
  runInNewContext(readFileSync("public/sw.js","utf8"),{URL,Response,fetch,self:{location:{origin:"https://app.labsarthi.in"},skipWaiting:vi.fn(),addEventListener:(k:string,f:typeof handlers[string])=>handlers[k]=f},caches:{open:async()=>({put})}});
  let work:Promise<void>|undefined;handlers.install({waitUntil:(p:Promise<void>)=>work=p});await work;
  expect(put.mock.calls.map(c=>c[0]).sort()).toEqual(["/offline.html",...manifest.icons.map((i:{src:string})=>i.src)].sort());
  for(const call of fetch.mock.calls)expect(call[1 as 0]).toMatchObject({credentials:"omit",redirect:"error"});
  for(const path of ["/api/patients","/r/private/pdf","/reports?_rsc=private"]){const respondWith=vi.fn();handlers.fetch({request:{url:"https://app.labsarthi.in"+path,method:"GET",mode:"cors"},respondWith});expect(respondWith).not.toHaveBeenCalled();}
 });
});
