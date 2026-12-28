import { test, expect, webkit, firefox, type Page } from "@playwright/test";
import { createLab, signInAdmin, assertLayout } from "./helpers";
import { assertLinkTargets } from "./mobile-checks";

test("phone marketing menu collapses, searches, closes by link/Escape/outside and restores scrolling", async ({page}) => {
  test.skip(process.env.E2E_MARKETING_HOSTS!=="127.0.0.1","Run against the isolated marketing host");
  await page.setViewportSize({width:375,height:812});
  await page.goto("/pricing");
  await expect(page.locator(".site-header")).toHaveCSS("height","64px");
  const toggle = page.getByRole("button",{name:"Open menu",exact:true});
  await expect(page.getByRole("navigation",{name:"Product navigation"})).toBeHidden();
  await toggle.click();
  await expect(page.getByRole("button",{name:"Close menu",exact:true})).toHaveAttribute("aria-expanded","true");
  await expect(page.locator("body")).toHaveCSS("overflow","hidden");
  await page.locator(".site-menu summary").first().click();
  await page.getByLabel("Search features",{exact:true}).fill("sample collection");
  await expect(page.locator(".site-menu[open]").getByRole("link",{name:"Sample collection",exact:true})).toBeVisible();
  await assertLayout(page);
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded","false");
  await expect(page.locator("body")).not.toHaveCSS("overflow","hidden");
  await toggle.click();
  // Close the accordion to expose the backdrop beneath the short panel.
  await page.locator(".site-menu[open] summary").click();
  await page.locator(".site-menu-backdrop").click({position:{x:2,y:740}});
  await expect(toggle).toHaveAttribute("aria-expanded","false");
  await toggle.click();
  const popup = page.waitForEvent("popup",{timeout:1000}).catch(()=>null);
  await page.getByRole("navigation",{name:"Product navigation"}).getByRole("link",{name:"Resources",exact:true}).click();
  await expect(page).toHaveURL(/\/resources$/);
  expect(await popup).toBeNull();
  await assertLinkTargets(page);
  await page.setViewportSize({width:320,height:568});
  for(const zoom of [1.25,1.5]) {
    await page.evaluate(value=>{document.documentElement.style.zoom=String(value);},zoom);
    await page.getByRole("button",{name:"Open menu",exact:true}).click();
    const panel=page.locator("#site-navigation");
    const bounds=await panel.boundingBox();
    expect(bounds&&bounds.x>=0&&bounds.x+bounds.width<=321&&bounds.y>=0&&bounds.y+bounds.height<=569).toBeTruthy();
    const login=panel.getByRole("link",{name:/Login/});
    await login.scrollIntoViewIfNeeded();
    const last=await login.boundingBox();
    expect(last&&last.y>=0&&last.y+last.height<=569).toBeTruthy();
    await page.keyboard.press("Escape");
  }
  await page.evaluate(()=>{document.documentElement.style.zoom="1";});
  await page.context().route("https://app.labsarthi.in/**",route=>route.fulfill({status:200,contentType:"text/html",body:"<p>Isolated trial destination</p>"}));
  await page.getByRole("button",{name:"Open menu",exact:true}).click();
  const tabCount=page.context().pages().length;
  await page.locator(".site-compact-trial").click();
  await expect(page).toHaveURL("https://app.labsarthi.in/signup");
  expect(page.context().pages()).toHaveLength(tabCount);
});

test("signup consent wraps as one sentence and the float hides while mobile form fields are focused", async ({page}) => {
  await page.setViewportSize({width:320,height:568});
  for (const route of ["/signup","/marketing/contact","/marketing/pricing/custom","/marketing/pricing"]) {
    await page.goto(route);
    const float = page.locator(".site-whatsapp-float");
    if (await float.count()) {
      await page.locator("main input:not([type=checkbox]):not([tabindex='-1'])").first().focus();
      await expect(float).toBeHidden();
      await page.locator("main input").first().evaluate((el:HTMLInputElement)=>el.blur());
      await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
      await expect(float).toBeVisible();
      const last = page.locator("form button[type=submit]");
      if (await last.count()) {
        const bounds = await last.boundingBox(), floating = await float.boundingBox();
        expect(bounds && floating && bounds.y + bounds.height <= floating.y).toBeTruthy();
      }
    }
    if (route === "/signup") {
      await assertLinkTargets(page);
      await expect(page.locator(".terms-check>span")).toHaveText("I accept the Terms and have read the Privacy policy.");
      const checkbox = await page.getByRole("checkbox").boundingBox();
      expect(checkbox?.width).toBeGreaterThanOrEqual(44);
      expect(checkbox?.height).toBeGreaterThanOrEqual(44);
    }
    await assertLayout(page);
  }
});

test("app drawer, searchable modal pickers, actions and same-tab sidebar work on phones", async ({page,browser}) => {
  test.skip(process.env.E2E_MARKETING_HOSTS==="127.0.0.1","Run against the isolated app host");
  await signInAdmin(page);
  const context = await browser.newContext({baseURL:process.env.E2E_BASE_URL});
  try {
    const owner = await context.newPage();
    await createLab(page,owner);
    const settings=await owner.request.post("/api/settings",{headers:{origin:process.env.E2E_BASE_URL!},data:{action:"lab",input:{email:`qa@${"a".repeat(63)}.example.in`,address:"Long address for mobile layout verification, New Delhi, India"}}});
    expect(settings.ok()).toBe(true);
    const leadEmail=`mobile-layout@${"b".repeat(63)}.example.in`;
    const lead=await page.request.post("/api/enquiry",{headers:{origin:process.env.E2E_BASE_URL!},data:{name:"Long mobile layout verification lead name",labName:"Long laboratory name for a populated mobile lead inbox",email:leadEmail,phone:"9876543210",city:"New Delhi",message:`Check an unbroken address: ${leadEmail}`,kind:"custom_pricing",branches:3,expectedReports:2500,currentSoftware:"Another laboratory system with a long name"}});
    expect(lead.ok()).toBe(true);
    await owner.setViewportSize({width:320,height:568});
    await owner.goto("/patients/register");
    const assertZoomedDrawer=async(screen:Page)=>{
    for(const zoom of [1,1.25,1.5]) {
      await screen.evaluate(value=>{document.documentElement.style.zoom=String(value);},zoom);
      await screen.getByRole("button",{name:"Open navigation",exact:true}).click();
      const drawer=screen.locator(".sidebar");
      await expect(drawer).toBeVisible();
      // Wait for the short opening transition, then verify both the drawer and
      // its last link fit the actual viewport at increased zoom.
      await expect.poll(async()=>{const r=await drawer.boundingBox();return !!r&&r.x>=-1&&r.x+r.width<=321&&r.y>=-1&&r.y+r.height<=569;}).toBe(true);
      const last=drawer.locator('a[href="/settings/lab"]');
      await last.scrollIntoViewIfNeeded();
      const bounds=await last.boundingBox();
      expect(bounds&&bounds.y>=0&&bounds.y+bounds.height<=569).toBeTruthy();
      await screen.keyboard.press("Escape");
      await screen.goto("/settings/lab");
      await screen.evaluate(value=>{document.documentElement.style.zoom=String(value);},zoom);
      await assertLayout(screen);
      await screen.goto("/settings/print");
      await assertLinkTargets(screen);
      await expect(screen.locator('a[href="/api/settings/preview"]')).toHaveAttribute("target","_blank");
      await screen.goto("/patients/register");
    }
    };
    await assertZoomedDrawer(owner);
    await owner.evaluate(()=>{document.documentElement.style.zoom="1";});
    await owner.getByRole("button",{name:"Open navigation",exact:true}).click();
    await expect(owner.locator("body")).toHaveCSS("overflow","hidden");
    await owner.keyboard.press("Escape");
    await expect(owner.locator(".sidebar")).toBeHidden();
    await owner.getByRole("button",{name:"Open navigation",exact:true}).click();
    await owner.getByRole("navigation",{name:"Main navigation"}).getByRole("link",{name:"Patients",exact:true}).click();
    await expect(owner).toHaveURL(/\/patients$/);
    await owner.goto("/patients/register");
    await owner.getByRole("button",{name:"Type",exact:true}).click();
    await expect(owner.getByRole("textbox",{name:"Search Type",exact:true})).toBeVisible();
    await assertLayout(owner);
    await owner.keyboard.press("Escape");
    await assertLinkTargets(owner);
    const state=await context.storageState();
    const adminState=await page.context().storageState();
    const assertPopulatedLeads=async(screen:Page)=>{
      await screen.setViewportSize({width:320,height:568});
      for(const zoom of [1,1.25,1.5]) {
        await screen.goto("/admin/leads");
        await screen.evaluate(value=>{document.documentElement.style.zoom=String(value);},zoom);
        await expect(screen.locator(".inbox-row").filter({hasText:leadEmail})).toBeVisible();
        await assertLayout(screen);
      }
    };
    await assertPopulatedLeads(page);
    for(const engine of [webkit,firefox]) {
      const instance=await engine.launch({headless:true,...(engine===firefox&&process.env.FIREFOX_EXECUTABLE_PATH?{executablePath:process.env.FIREFOX_EXECUTABLE_PATH}:{})});
      try {
        const alternate=await instance.newContext({baseURL:process.env.E2E_BASE_URL,storageState:state,viewport:{width:320,height:568}});
        try {const screen=await alternate.newPage();await screen.goto("/patients/register");await assertZoomedDrawer(screen);}
        finally {await alternate.close();}
        const administrator=await instance.newContext({baseURL:process.env.E2E_BASE_URL,storageState:adminState});
        try {await assertPopulatedLeads(await administrator.newPage());}
        finally {await administrator.close();}
      } finally {await instance.close();}
    }
  } finally {await context.close();}
});
