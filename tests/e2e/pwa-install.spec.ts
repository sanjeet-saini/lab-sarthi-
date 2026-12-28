import {test,expect} from "@playwright/test";
import {signInAdmin} from "./helpers";
test.use({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
test("mobile installation prompt and offline shell",async({page,context})=>{
 await signInAdmin(page);
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
 await page.getByLabel("Profile menu").click();
 await expect.poll(()=>page.evaluate(()=>{const offer=new Event("beforeinstallprompt",{cancelable:true});Object.assign(offer,{prompt:async()=>{document.body.dataset.installPrompt="shown"},userChoice:Promise.resolve({outcome:"accepted"})});return window.dispatchEvent(offer);})).toBe(false);
 await page.getByRole("button",{name:"Install Lab Sarthi"}).click();
 await expect(page.locator("body")).toHaveAttribute("data-install-prompt","shown");
 const cdp=await context.newCDPSession(page);
 expect((await cdp.send("Page.getAppManifest")).errors).toEqual([]);
 expect((await cdp.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
 await context.setOffline(true);await page.goto("/dashboard");await expect(page.getByRole("heading",{name:"You are offline"})).toBeVisible();
});
