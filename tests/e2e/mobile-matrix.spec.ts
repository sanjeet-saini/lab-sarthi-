import { test, expect, chromium, firefox, webkit, type BrowserContext, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { publicPaths } from "../../src/lib/marketing-content";
import { reportSamples } from "../../src/lib/report-samples";
import { createLab, signInAdmin, invitationFor, OWNER_PASSWORD, registerPatient, collectAllSamples, setPrice } from "./helpers";
import { layoutIssues, assertLinkTargets } from "./mobile-checks";
import {mergeMatrixRows} from "../helpers/matrix-report";

const devices = [
  ["phone320",320,568],["phone360",360,800],["iPhoneSE",375,667],
  ["iPhoneX",375,812],["iPhone12",390,844],["phone393",393,852],
  ["phone412",412,915],["iPhonePlus",414,896],["iPhoneProMax",430,932],
  ["tabletPortrait",768,1024],["tabletLandscape",1024,768],
  ["iPadPortrait",820,1180],["iPadLandscape",1180,820],
  ["laptop",1366,768],["laptop1440",1440,900],["desktop",1920,1080],["desktopLarge",2560,1440],
] as const;
// Thousands of layout transitions do not need a browser trace.
// Keep only targeted failure screenshots and the structured matrix evidence.
test.use({trace:"off"});
type Row = { browser: string; role: string; route: string; device: string; width: number; height: number; theme: string; zoom: number; issues: string[]; screenshot?: string };

test("complete public/app role mobile matrix and internal-link crawl", async ({browser}) => {
  test.setTimeout(3600000);
  const rows: Row[] = [];
  const quick = process.env.MOBILE_MATRIX_QUICK === "1";
  const selectedBrowsers = process.env.MOBILE_MATRIX_BROWSERS?.split(",");
  const engines = ([["chromium",chromium],["webkit",webkit],["firefox",firefox]] as const).filter(([name]) => quick ? name==="chromium" : !selectedBrowsers || selectedBrowsers.includes(name));
  expect(engines.length,"Select at least one supported matrix browser").toBeGreaterThan(0);
  const directory = resolve("qa");
  await mkdir(directory,{recursive:true});
  let checkpoint: string | undefined;
  try {checkpoint=await readFile(resolve(directory,"mobile-matrix-report.json"),"utf8");}
  catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
  if(checkpoint){
    const archive=resolve(".cache/mobile-matrix-checkpoints");
    await mkdir(archive,{recursive:true});
    await writeFile(resolve(archive,`${Date.now()}-${randomUUID()}.json`),checkpoint);
  }
  const contexts: BrowserContext[] = [];
  const failureScreenshots = new Map<string,string>();
  const fixtures: {role: string; state: Awaited<ReturnType<BrowserContext["storageState"]>>; routes: string[]}[] = [];
  const options = {baseURL:process.env.E2E_BASE_URL};
  const rootContext = await browser.newContext(options), ownerContext = await browser.newContext(options);
  contexts.push(rootContext,ownerContext);
  let fatal: string | undefined;
  try {
    const admin = await rootContext.newPage(), owner = await ownerContext.newPage();
    await signInAdmin(admin);
    await createLab(admin,owner,{name:"Mobile QA Laboratory With A Very Long Laboratory Name For Width And Wrapping Checks",credit:"12345678901.50"});
    await setPrice(owner,"CBC","450");
    const bill = await registerPatient(owner);
    await collectAllSamples(owner,bill.caseId,1);
    fixtures.push({role:"owner",state:await ownerContext.storageState(),routes:["/","/patients","/patients/register",`/reports/entry/${bill.caseId}`,"/reports","/settings/wallet","/settings/lab","/settings/staff","/settings/print","/settings/whatsapp","/reports/whatsapp"]});
    fixtures.push({role:"super_admin",state:await rootContext.storageState(),routes:["/admin","/admin/labs","/admin/leads","/admin/pricing","/admin/users","/admin/roles","/admin/wallets","/admin/resellers","/admin/audit","/admin/settings"]});
    const activate = async (page:Page,email:string,role:string) => {
      await page.goto(await invitationFor(email));
      await page.getByLabel("Full name",{exact:true}).fill(`QA ${role} With A Long Name For Mobile Layout Checks`);
      await page.getByLabel("Mobile number",{exact:true}).fill("9876543210");
      await page.getByLabel("Password",{exact:true}).fill(OWNER_PASSWORD);
      await page.getByRole("button",{name:"Activate account",exact:true}).click();
      await expect.poll(()=>new URL(page.url()).pathname.startsWith("/invite/"),{message:"Role fixture must finish activation"}).toBe(false);
    };
    for (const role of ["reception","technician","pathologist","admin","reseller"]) {
      const email=`mobile-${role}-${randomUUID()}@labsarthi.test`;
      const context=await browser.newContext(options);contexts.push(context);const page=await context.newPage();
      if (["admin","reseller"].includes(role)) {
        let resellerId;
        if(role==="reseller") {
          const response=await admin.request.post("/api/admin",{headers:{origin:process.env.E2E_BASE_URL!},data:{action:"create-reseller",name:"QA Reseller",email:`reseller-${randomUUID()}@labsarthi.test`}});
          expect(response.ok()).toBe(true);resellerId=(await response.json()).id;
        }
        const response=await admin.request.post("/api/admin",{headers:{origin:process.env.E2E_BASE_URL!},data:{action:"create-user",name:`QA ${role}`,email,platformRole:role,resellerId}});
        expect(response.ok()).toBe(true);
      } else {
        const response=await owner.request.post("/api/settings",{headers:{origin:process.env.E2E_BASE_URL!},data:{action:"invite-staff",input:{name:`QA ${role}`,email,labRole:role}}});
        expect(response.ok()).toBe(true);
      }
      await activate(page,email,role);
      fixtures.push({role,state:await context.storageState(),routes:role==="reseller"?["/admin","/admin/labs","/admin/reseller-pricing"]:role==="admin"?["/admin","/admin/labs"]:role==="reception"?["/","/patients","/patients/register","/reports","/settings/wallet"]:role==="technician"?["/","/patients",`/reports/entry/${bill.caseId}`,"/reports"]:["/","/patients",`/reports/review/${bill.caseId}`,"/reports"]});
    }
    const publicRoutes=[...publicPaths,...reportSamples.map(s=>`/report-formats/${s.slug}-report-format`)];
    fixtures.unshift({role:"public",state:{cookies:[],origins:[]},routes:[...publicRoutes.map(p=>`/marketing${p==="/"?"":p}`),"/login","/login/password","/signup"]});
    for(const context of contexts)await context.close();contexts.length=0;
    for (const [name,engine] of engines) {
      const executablePath=name==="chromium"?process.env.CHROMIUM_EXECUTABLE_PATH:name==="firefox"?process.env.FIREFOX_EXECUTABLE_PATH:undefined;
      const instance=await engine.launch({headless:true,...(executablePath?{executablePath}:{})});
      try {
        for(const fixture of fixtures) {
          const context=await instance.newContext({...options,storageState:fixture.state});
          try {
            const page=await context.newPage();
            for(const route of fixture.routes) {
              await page.setViewportSize({width:1366,height:900});
              const response=await page.goto(route);
              expect(response?.status(),`${name}/${fixture.role}/${route}`).toBe(200);
              await page.evaluate(()=>document.fonts.ready);
              await assertLinkTargets(page);
              // A permission error or redirect is not valid page coverage.
              if(fixture.role!=="public")expect(page.url()).not.toContain("/login");
              if(fixture.role!=="public")await expect(page.locator(".app-shell")).toBeVisible();
              for(const [device,width,height] of (quick ? devices.filter(d=>["phone320","iPhoneSE","tabletPortrait","laptop"].includes(d[0])) : devices)) {
                await page.setViewportSize({width,height});
                for(const theme of ["light","dark"] as const) {
                  await page.emulateMedia({colorScheme:theme});
                  for(const zoom of [1,1.25,1.5]) {
                    await page.evaluate(({theme,zoom})=>{document.documentElement.dataset.theme=theme;document.documentElement.style.zoom=String(zoom);window.scrollTo(0,0);},{theme,zoom});
                    // Let both browser layout and CSS media rules settle.
                    await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
                    const row:Row={browser:name,role:fixture.role,route,device,width,height,theme,zoom,issues:await layoutIssues(page)};
                    if(row.issues.length) {
                      const signature=`${name}/${fixture.role}/${route}`;
                      const existing=failureScreenshots.get(signature);
                      if(existing)row.screenshot=existing;
                      else {
                      const file=`${name}-${fixture.role}-${route.replace(/[^a-z0-9]/gi,"-")}-${device}-${theme}-${zoom}.png`;
                      await mkdir(resolve(directory,"failures"),{recursive:true});
                      row.screenshot=`qa/failures/${file}`;
                      await page.screenshot({path:resolve(directory,"failures",file),fullPage:true});
                      failureScreenshots.set(signature,row.screenshot);
                      }
                    }
                    rows.push(row);
                  }
                }
              }
              await page.evaluate(()=>{document.documentElement.style.zoom="1";});
              if(route==="/patients/register" && fixture.role==="owner") {
                await page.setViewportSize({width:320,height:568});
                await page.evaluate(()=>{document.documentElement.style.zoom="1.5";});
                await page.getByRole("button",{name:"Type",exact:true}).click();
                await expect(page.getByRole("textbox",{name:"Search Type",exact:true})).toBeVisible();
                const rect=await page.locator(".select-popover").boundingBox();
                expect(rect&&rect.x>=0&&rect.x+rect.width<=321&&rect.y>=0&&rect.y+rect.height<=569,`${name} zoomed picker fits`).toBeTruthy();
                await page.keyboard.press("Escape");
              }
              if(route==="/admin/labs" && fixture.role==="super_admin") {
                await page.setViewportSize({width:320,height:568});
                await page.evaluate(()=>{document.documentElement.style.zoom="1.5";});
                await page.getByRole("button",{name:"Create lab",exact:true}).click();
                const dialog=page.getByRole("dialog");
                await expect(dialog).toBeVisible();
                const rect=await dialog.boundingBox();
                expect(rect&&rect.x>=0&&rect.x+rect.width<=321&&rect.y>=0&&rect.y+rect.height<=569,`${name} zoomed dialog fits`).toBeTruthy();
                await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
                await expect(dialog).toHaveCount(0);
              }
            }
          } finally {await context.close();}
          console.log(`Matrix ${name}/${fixture.role}: ${rows.length} checks so far; ${rows.filter(r=>r.issues.length).length} failures`);
        }
      } finally {await instance.close();}
    }
  } catch(error) {fatal=error instanceof Error?error.message.replace(/(\/(?:invite|reset|r)\/)[A-Za-z0-9_-]+/g,"$1[redacted]"):"Matrix execution failed";throw error;}
  finally {
    for(const context of contexts)await context.close();
    const failed=rows.filter(row=>row.issues.length).length;
    const generatedAt=new Date().toISOString();
    let latestRows=rows;
    const expectedPerEngine=fixtures.reduce((n,f)=>n+f.routes.length,0)*devices.length*2*3;
    let runs: {generatedAt:string;browsers:string[];executed:number;failed:number;fatal?:string}[]=[];
    if(selectedBrowsers && !quick && checkpoint) {
      const previous=JSON.parse(checkpoint);
      expect(previous.coverage.devices).toBe(devices.length);
      expect(previous.coverage.pages).toBe(fixtures.reduce((n,f)=>n+f.routes.length,0));
      latestRows=mergeMatrixRows<Row>(previous.rows,rows,selectedBrowsers,expectedPerEngine);
      runs=previous.runs??[{generatedAt:previous.generatedAt,browsers:previous.coverage.browsers,executed:previous.executed,failed:previous.failed}];
      if(previous.fatal&&runs.length)runs[runs.length-1]={...runs[runs.length-1],fatal:previous.fatal};
    }
    const browsers=[...new Set(latestRows.map(r=>r.browser))];
    const completeMatrix=!quick && ["chromium","webkit","firefox"].every(browser=>latestRows.filter(row=>row.browser===browser).length===expectedPerEngine);
    const unresolved=latestRows.filter(row=>row.issues.length).length;
    runs.push({generatedAt,browsers:engines.map(([name])=>name),executed:rows.length,failed,...(fatal?{fatal}:{})});
    await writeFile(resolve(directory,"mobile-matrix-report.json"),JSON.stringify({status:fatal||(!quick&&!completeMatrix)?"incomplete":unresolved?"failed":"passed",completeMatrix,generatedAt,executed:latestRows.length,passed:latestRows.length-unresolved,failed:unresolved,fatal,runs,runtime:{trace:"off",firefoxExecutable:process.env.FIREFOX_EXECUTABLE_PATH?"local override":"shared cache",firefoxContentSandboxDisabled:process.env.MOZ_DISABLE_CONTENT_SANDBOX==="1"},method:"Latest real browser layout results, with engine reruns replacing that engine's prior scenarios. CSS zoom 100/125/150%, light/dark, long lab/patient/user names and large wallet amounts. Whole-page overflow and 44px target checks, viewport control overlaps; separate interaction tests cover menus, forms, dialogs and pickers.",coverage:{browsers,roles:fixtures.map(f=>f.role),pages:fixtures.reduce((n,f)=>n+f.routes.length,0),devices:quick?4:devices.length,themes:["light","dark"],zoom:[1,1.25,1.5]},rows:latestRows},null,2)+"\n");
  }
  expect(rows.filter(row=>row.issues.length).map(row=>`${row.browser}/${row.role}/${row.route}/${row.device}/${row.theme}/${row.zoom}: ${row.issues.join('; ')}`)).toEqual([]);
  expect(rows).toHaveLength(fixtures.reduce((n,f)=>n+f.routes.length,0)*(quick?4:devices.length)*2*3*engines.length);
});
