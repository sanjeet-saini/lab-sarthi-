export const permissionGroups = {
  Labs: [
    "labs.view",
    "labs.create",
    "labs.edit",
    "labs.suspend",
    "labs.reactivate",
    "labs.delete-request",
    "labs.login-as",
  ],
  Resellers: [
    "resellers.view",
    "resellers.create",
    "resellers.edit",
    "resellers.login-as",
  ],
  Wallets: ["wallets.view", "wallets.add-credit", "wallets.adjust"],
  Pricing: ["pricing.view", "pricing.edit"],
  Leads: ["leads.view", "leads.manage"],
  "Platform users": ["platform-users.view", "platform-users.manage"],
  Roles: ["roles.manage"],
  "Settings and integrations": ["settings.view", "settings.edit"],
  "Audit log": ["audit.view"],
} as const;
export type PlatformPermission =
  (typeof permissionGroups)[keyof typeof permissionGroups][number];
export const allPlatformPermissions = Object.values(
  permissionGroups,
).flat() as PlatformPermission[];
export const builtinGrants: Record<string, readonly PlatformPermission[]> = {
  super_admin: allPlatformPermissions,
  admin: [
    "labs.reactivate",
    "labs.view",
    "labs.create",
    "labs.edit",
    "labs.delete-request",
    "labs.login-as",
    "resellers.view",
    "resellers.create",
    "resellers.edit",
    "resellers.login-as",
    "wallets.view",
    "wallets.add-credit",
  ],
  reseller: [
    "labs.view",
    "labs.create",
    "labs.edit",
    "labs.delete-request",
    "labs.login-as",
    "pricing.view",
    "pricing.edit",
    "wallets.view",
  ],
};
export function hasPlatformPermission(
  user: { platformRole: string | null; platformGrants?: readonly string[] },
  permission: PlatformPermission,
) {
  return (
    user.platformRole === "custom"
      ? (user.platformGrants ?? [])
      : (builtinGrants[user.platformRole ?? ""] ?? [])
  ).includes(permission);
}
export const sectionPermission: Record<string, PlatformPermission> = {
  labs: "labs.view",
  resellers: "resellers.view",
  users: "platform-users.view",
  settings: "settings.view",
  roles: "roles.manage",
  wallets: "wallets.view",
  pricing: "pricing.view",
  "reseller-pricing": "pricing.view",
  leads: "leads.view",
  "delete-requests": "labs.delete-request",
  audit: "audit.view",
};
