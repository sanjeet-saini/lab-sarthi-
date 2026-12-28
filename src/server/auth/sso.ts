import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import {
  createLocalJWKSet,
  decodeJwt,
  jwtVerify,
  type JSONWebKeySet,
  type JWTPayload,
} from "jose";
import { createIdentityClient } from "./oidc-http";
import { labSettings, platformSettings, type User } from "../db/schema";
import { withPlatform } from "../db/tenant";
import { PublicError } from "../http-error";
import { findActiveUser, normalizeIdentifier } from "./identity";
import { decryptSecret } from "./crypto";
import { activeCaptcha, readSignInSettings } from "./sign-in-settings";
export { encryptSecret, decryptSecret } from "./crypto";

export type OidcConfig = {
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** Email domains; only the platform's own staff sign-in stores them. */
  domains?: string[];
};
/** Company sign-in is confined to one lab, or to platform staff who have no lab. */
type ScopedConfig = OidcConfig & { labId?: string; staff?: boolean };
type OidcDiscovery = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
};
const PROVIDERS = ["google", "microsoft", "zoho"] as const;
const STAFF_ROLES = ["super_admin", "admin", "custom"];
const validConfig = (value: unknown): value is OidcConfig =>
  !!value &&
  typeof value === "object" &&
  (["issuer", "clientId", "clientSecret"] as const).every(
    (key) =>
      typeof (value as OidcConfig)[key] === "string" &&
      !!(value as OidcConfig)[key],
  );
export const DEFAULT_ISSUERS: Record<string, string> = {
  google: "https://accounts.google.com",
  microsoft: "https://login.microsoftonline.com/common/v2.0",
  zoho: "https://accounts.zoho.in",
};
/** A public provider must be the real one: any other issuer could assert any email. */
export function issuerAllowed(provider: string, issuer: string): boolean {
  if (provider === "company") return true;
  const value = issuer.replace(/\/$/, "");
  if (provider === "google") return value === DEFAULT_ISSUERS.google;
  if (provider === "microsoft") return !!microsoftTenant(value);
  return (
    provider === "zoho" &&
    /^https:\/\/accounts\.(zoho\.(in|com|eu|com\.au|jp|sa|uk)|zohocloud\.ca)$/.test(
      value,
    )
  );
}

const emailDomain = (email?: string) =>
  normalizeIdentifier(email ?? "")?.split("@")[1] ?? null;

async function getConfig(
  provider: string,
  email?: string,
): Promise<ScopedConfig | null> {
  return withPlatform(async (tx) => {
    const platform = await readSignInSettings(tx);
    if (provider === "company") {
      const domain = emailDomain(email);
      if (!domain) return null;
      const staff = platform.company;
      if (validConfig(staff) && staff.domains?.includes(domain))
        return { ...staff, staff: true };
      const [settings] = await tx
        .select()
        .from(labSettings)
        .where(
          and(
            eq(labSettings.oidcDomain, domain),
            eq(labSettings.oidcStatus, "approved"),
          ),
        )
        .limit(1);
      if (!settings?.encryptedOidc) return null;
      const config = decryptSecret<OidcConfig>(settings.encryptedOidc);
      return validConfig(config)
        ? { ...config, domains: [domain], labId: settings.labId }
        : null;
    }
    const known = PROVIDERS.find((value) => value === provider);
    const config = known && platform[known];
    return validConfig(config) && issuerAllowed(provider, config.issuer)
      ? config
      : null;
  });
}

/** What the sign-in page may show. A method without its keys is never offered. */
export async function signInOptions() {
  return withPlatform(async (tx) => {
    const platform = await readSignInSettings(tx);
    const providers: string[] = PROVIDERS.filter((provider) => {
      const config = platform[provider];
      return validConfig(config) && issuerAllowed(provider, config.issuer);
    });
    const [lab] = await tx
      .select({ id: labSettings.id })
      .from(labSettings)
      .where(
        and(
          isNotNull(labSettings.encryptedOidc),
          isNotNull(labSettings.oidcDomain),
          eq(labSettings.oidcStatus, "approved"),
        ),
      )
      .limit(1);
    if (
      lab ||
      (validConfig(platform.company) && platform.company.domains?.length)
    )
      providers.push("company");
    const [whatsapp] = await tx
      .select({ id: platformSettings.id })
      .from(platformSettings)
      .where(isNotNull(platformSettings.msg91Whatsapp))
      .limit(1);
    return {
      providers,
      whatsapp: !!whatsapp,
      captchaSiteKey: activeCaptcha(platform)?.siteKey ?? null,
    };
  });
}
export type SignInOptions = Awaited<ReturnType<typeof signInOptions>>;

function microsoftTenant(issuer: string): string | null {
  const url = URL.parse(issuer);
  if (!url) return null;
  const match = url.pathname.match(
    /^\/(common|organizations|consumers|[a-f\d-]{36})\/v2\.0\/?$/i,
  );
  return url.origin === "https://login.microsoftonline.com" && match
    ? match[1].toLowerCase()
    : null;
}

async function discovery(
  config: OidcConfig,
  provider: string,
  client: ReturnType<typeof createIdentityClient>,
): Promise<OidcDiscovery> {
  const issuer = config.issuer.replace(/\/$/, "");
  const metadata = (await client.json(
    `${issuer}/.well-known/openid-configuration`,
  )) as OidcDiscovery;
  const microsoftTemplate =
    provider === "microsoft" &&
    microsoftTenant(config.issuer) &&
    metadata.issuer === "https://login.microsoftonline.com/{tenantid}/v2.0";
  if (metadata.issuer?.replace(/\/$/, "") !== issuer && !microsoftTemplate)
    throw new PublicError("Identity provider configuration is invalid");
  await Promise.all([
    client.validate(metadata.authorization_endpoint),
    client.validate(metadata.token_endpoint),
    client.validate(metadata.jwks_uri),
  ]);
  return metadata;
}

export async function beginOidc(provider: string, email?: string) {
  const config = await getConfig(provider, email);
  if (!config)
    throw new PublicError(
      provider === "company"
        ? "Company sign-in is not configured for this email address"
        : "This sign-in method is not configured",
    );
  const metadata = await discovery(config, provider, createIdentityClient());
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const url = new URL(metadata.authorization_endpoint);
  const callback = new URL(
    `/auth/${provider}/callback`,
    process.env.APP_URL || "https://app.labsarthi.in",
  ).toString();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: callback,
    scope: "openid email profile",
    state,
    nonce,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  if (provider === "company" && email) params.set("login_hint", email);
  // Lab computers are shared: never sign in silently as the last person's account.
  if (provider === "google" || provider === "microsoft")
    params.set("prompt", "select_account");
  url.search = params.toString();
  return { url: url.toString(), state, verifier, nonce };
}

export async function authenticateVerifiedSsoEmail(
  email: string,
  verified: boolean,
): Promise<User | null> {
  if (!verified) return null;
  return withPlatform((tx) => findActiveUser(tx, email));
}

/**
 * Microsoft sends no email_verified, and any tenant's administrator can set the
 * email or username to somebody else's address. Only the optional xms_edov claim
 * says that the owner of the email domain has been verified.
 */
function emailVerified(provider: string, claims: JWTPayload): boolean {
  const claim =
    provider === "microsoft" ? claims.xms_edov : claims.email_verified;
  return (
    claim === true ||
    claim === "true" ||
    (provider === "microsoft" && (claim === 1 || claim === "1"))
  );
}

export async function completeOidc(
  provider: string,
  input: {
    code: string;
    state: string;
    expectedState: string;
    verifier: string;
    nonce: string;
    email?: string;
  },
): Promise<User | null> {
  if (
    !input.state ||
    input.state.length !== input.expectedState.length ||
    !timingSafeEqual(
      Buffer.from(input.state),
      Buffer.from(input.expectedState),
    ) ||
    input.expectedState.length < 32
  )
    throw new PublicError("Sign-in verification failed");
  const config = await getConfig(provider, input.email);
  if (!config) throw new PublicError("This sign-in method is not configured");
  const client = createIdentityClient();
  const metadata = await discovery(config, provider, client);
  const token = (await client.json(metadata.token_endpoint, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: new URL(
        `/auth/${provider}/callback`,
        process.env.APP_URL || "https://app.labsarthi.in",
      ).toString(),
      code_verifier: input.verifier,
    }).toString(),
  })) as { id_token?: string };
  if (!token.id_token) throw new PublicError("Sign-in verification failed");
  let expectedIssuer = metadata.issuer;
  if (provider === "microsoft") {
    const tid = decodeJwt(token.id_token).tid;
    const configuredTenant = microsoftTenant(config.issuer);
    if (
      !configuredTenant ||
      typeof tid !== "string" ||
      !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(tid) ||
      (!["common", "organizations", "consumers"].includes(configuredTenant) &&
        configuredTenant !== tid.toLowerCase())
    )
      throw new PublicError("Sign-in verification failed");
    expectedIssuer = `https://login.microsoftonline.com/${tid}/v2.0`;
  }
  const jwks = (await client.json(metadata.jwks_uri)) as JSONWebKeySet;
  const { payload } = await jwtVerify(token.id_token, createLocalJWKSet(jwks), {
    issuer: expectedIssuer,
    audience: config.clientId,
    algorithms: ["RS256", "RS384", "RS512", "PS256", "ES256"],
    maxTokenAge: "15m",
    requiredClaims: ["exp", "iat", "sub", "nonce"],
  });
  if (
    payload.nonce !== input.nonce ||
    typeof payload.sub !== "string" ||
    !emailVerified(provider, payload) ||
    (payload.azp !== undefined && payload.azp !== config.clientId) ||
    (Array.isArray(payload.aud) &&
      payload.aud.length > 1 &&
      payload.azp !== config.clientId)
  )
    return null;
  const email = normalizeIdentifier(
    typeof payload.email === "string" ? payload.email : "",
  );
  if (!email?.includes("@")) return null;
  const user = await authenticateVerifiedSsoEmail(email, true);
  if (!user || provider !== "company") return user;
  // A company identity service speaks only for its own domain and its own lab.
  if (!config.domains?.includes(email.split("@")[1])) return null;
  if (config.staff)
    return !user.labId && STAFF_ROLES.includes(user.platformRole ?? "")
      ? user
      : null;
  return !!config.labId && user.labId === config.labId ? user : null;
}
