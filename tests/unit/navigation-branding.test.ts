import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppShell, getAccentTextColor } from "../../src/components/app-shell";
import {
  AdminWorkspace,
  type AdminData,
} from "../../src/components/admin-workspace";

function shell(role: string) {
  return renderToStaticMarkup(
    createElement(AppShell, {
      admin: true,
      name: "Administrator",
      role,
      section: "/admin",
      title: "Overview",
      children: "Content",
    }),
  );
}
const emptyData: AdminData = {
  labs: [],
  resellers: [],
  users: [],
  wallets: [],
  ledger: [],
  deleteRequests: [],
  enquiries: [],
  settings: null,
};
describe("role navigation and branding", () => {
  it("reseller navigation omits global users, resellers and settings", () => {
    const html = shell("reseller");
    expect(html).toContain('href="/admin/labs"');
    expect(html).toContain('href="/admin/wallets"');
    for (const path of ["/admin/users", "/admin/resellers", "/admin/settings"])
      expect(html).not.toContain(`href="${path}"`);
  });
  it("admin navigation omits super-admin-only areas while retaining resellers", () => {
    const html = shell("admin");
    expect(html).toContain('href="/admin/resellers"');
    expect(html).toContain('href="/admin/wallets"');
    for (const path of ["/admin/users", "/admin/settings"])
      expect(html).not.toContain(`href="${path}"`);
    expect(shell("super_admin")).toContain('href="/admin/settings"');
  });
  it("resellers cannot see buttons to create resellers or platform users", () => {
    for (const section of ["resellers", "users"]) {
      const html = renderToStaticMarkup(
        createElement(AdminWorkspace, {
          section,
          data: emptyData,
          user: { name: "Reseller", platformRole: "reseller" },
        }),
      );
      expect(html).not.toContain("Add reseller</button>");
      expect(html).not.toContain("Invite user</button>");
    }
    const labs = renderToStaticMarkup(
      createElement(AdminWorkspace, {
        section: "labs",
        data: emptyData,
        user: { name: "Reseller", platformRole: "reseller" },
      }),
    );
    expect(labs).toContain("Create lab</button>");
  });
  it("custom accent text stays dark on light colours and white on dark colours", () => {
    expect(getAccentTextColor("#ffffff")).toBe("#102a32");
    expect(getAccentTextColor("#ffff00")).toBe("#102a32");
    expect(getAccentTextColor("#087f80")).toBe("#ffffff");
    expect(getAccentTextColor("#000000")).toBe("#ffffff");
    expect(getAccentTextColor("invalid")).toBe("#ffffff");
  });
});
