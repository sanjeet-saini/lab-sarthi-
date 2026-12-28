import { lookup } from "node:dns/promises";
import { request, type RequestOptions } from "node:https";
import { BlockList, isIP } from "node:net";
import { PublicError } from "../http-error";

const deniedV4 = new BlockList();
const deniedV6 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const)
  deniedV4.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
  ["::", 96],
  ["::ffff:0:0", 96],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  deniedV6.addSubnet(address, prefix, "ipv6");

type Address = { address: string; family: number };
export function createIdentityClient() {
  // One resolution per host per sign-in flow. The TLS connection retains the
  // original hostname for SNI/certificate checks and uses only this pinned IP.
  const hosts = new Map<string, Promise<Address>>();
  async function destination(value: string) {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.hash)
      throw new PublicError("Use a public HTTPS identity-provider URL");
    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    if (!hosts.has(hostname))
      hosts.set(
        hostname,
        (async () => {
          const family = isIP(hostname);
          const addresses = family
            ? [{ address: hostname, family }]
            : await lookup(hostname, { all: true });
          if (
            !addresses.length ||
            addresses.some(
              (entry) =>
                !isIP(entry.address) ||
                (entry.family === 6
                  ? deniedV6.check(entry.address, "ipv6")
                  : deniedV4.check(entry.address, "ipv4")),
            )
          )
            throw new PublicError("Use a public HTTPS identity-provider URL");
          return addresses[0];
        })(),
      );
    return { url, address: await hosts.get(hostname)! };
  }
  return {
    async validate(value: string) {
      return (await destination(value)).url;
    },
    async json(
      value: string,
      options: { method?: "GET" | "POST"; body?: string } = {},
    ): Promise<unknown> {
      const { url, address } = await destination(value);
      const pinnedLookup: NonNullable<RequestOptions["lookup"]> = (
        _hostname,
        lookupOptions,
        callback,
      ) => {
        if (lookupOptions.all) callback(null, [address]);
        else callback(null, address.address, address.family);
      };
      return new Promise((resolve, reject) => {
        const connection = request(
          url,
          {
            method: options.method ?? "GET",
            agent: false,
            lookup: pinnedLookup,
            signal: AbortSignal.timeout(10_000),
            headers: {
              accept: "application/json",
              ...(options.body
                ? { "content-type": "application/x-www-form-urlencoded" }
                : {}),
            },
          },
          (response) => {
            if (
              !response.statusCode ||
              response.statusCode < 200 ||
              response.statusCode >= 300
            ) {
              response.destroy();
              reject(new PublicError("Identity provider is unavailable"));
              return;
            }
            const chunks: Buffer[] = [];
            let size = 0;
            response.on("data", (chunk: Buffer) => {
              size += chunk.length;
              if (size > 1_048_576)
                response.destroy(new Error("Identity response is too large"));
              else chunks.push(Buffer.from(chunk));
            });
            response.on("error", () =>
              reject(new PublicError("Identity provider is unavailable")),
            );
            response.on("end", () => {
              try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
              } catch {
                reject(
                  new PublicError("Identity provider configuration is invalid"),
                );
              }
            });
          },
        );
        connection.on("error", () =>
          reject(new PublicError("Identity provider is unavailable")),
        );
        connection.end(options.body);
      });
    },
  };
}
