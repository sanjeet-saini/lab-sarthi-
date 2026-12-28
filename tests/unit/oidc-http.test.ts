import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { createIdentityClient } from "../../src/server/auth/oidc-http";
const transport = vi.hoisted(() => ({ lookup: vi.fn(), request: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup: transport.lookup }));
vi.mock("node:https", () => ({ request: transport.request }));

describe("OIDC pinned HTTPS requests", () => {
  beforeEach(() => {
    transport.lookup
      .mockReset()
      .mockResolvedValue([{ address: "20.190.128.1", family: 4 }]);
    transport.request
      .mockReset()
      .mockImplementation((_url, _options, callback) => {
        const request = new EventEmitter() as EventEmitter & {
          end: () => void;
          destroy: (error: Error) => void;
        };
        request.end = () =>
          queueMicrotask(() => {
            const response = Readable.from([JSON.stringify({ keys: [] })]);
            Object.assign(response, { statusCode: 200 });
            callback(response);
          });
        request.destroy = (error) => {
          request.emit("error", error);
        };
        return request;
      });
  });
  it.each([
    "127.0.0.1",
    "10.1.1.1",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "100.127.255.254",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "64:ff9b::a00:1",
    "64:ff9b:0:0:0:0:7f00:1",
  ])(
    "rejects private or special address %s before connecting",
    async (address) => {
      transport.lookup.mockResolvedValue([
        { address, family: address.includes(":") ? 6 : 4 },
      ]);
      await expect(
        createIdentityClient().json(
          "https://identity.example/.well-known/openid-configuration",
        ),
      ).rejects.toThrow("public HTTPS");
      expect(transport.request).not.toHaveBeenCalled();
    },
  );
  it("resolves a host once and pins discovery, token and JWKS requests to that address", async () => {
    transport.lookup
      .mockResolvedValueOnce([{ address: "20.190.128.1", family: 4 }])
      .mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    const client = createIdentityClient();
    await client.json(
      "https://identity.example/.well-known/openid-configuration",
    );
    await client.json("https://identity.example/token", {
      method: "POST",
      body: "code=fixture",
    });
    await client.json("https://identity.example/keys");
    expect(transport.lookup).toHaveBeenCalledTimes(1);
    for (const [url, options] of transport.request.mock.calls) {
      expect(url.hostname).toBe("identity.example");
      expect(options.agent).toBe(false);
      const callback = vi.fn();
      options.lookup("identity.example", {}, callback);
      expect(callback).toHaveBeenCalledWith(null, "20.190.128.1", 4);
      const all = vi.fn();
      options.lookup("identity.example", { all: true }, all);
      expect(all).toHaveBeenCalledWith(null, [
        { address: "20.190.128.1", family: 4 },
      ]);
    }
  });
  it("validates and pins the separate JWKS host and rejects mixed public/private DNS answers", async () => {
    const client = createIdentityClient();
    await client.json(
      "https://identity.example/.well-known/openid-configuration",
    );
    transport.lookup.mockResolvedValue([
      { address: "20.190.128.2", family: 4 },
      { address: "100.64.1.1", family: 4 },
    ]);
    await expect(client.json("https://keys.example/jwks")).rejects.toThrow(
      "public HTTPS",
    );
    expect(transport.request).toHaveBeenCalledTimes(1);
  });
  it("rejects redirects without connecting to the redirect destination", async () => {
    transport.request.mockImplementation((_url, _options, callback) => {
      const request = new EventEmitter() as EventEmitter & { end: () => void };
      request.end = () =>
        queueMicrotask(() => {
          const response = Readable.from([]);
          Object.assign(response, {
            statusCode: 302,
            headers: { location: "https://127.0.0.1" },
          });
          callback(response);
        });
      return request;
    });
    await expect(
      createIdentityClient().json("https://identity.example/keys"),
    ).rejects.toThrow();
    expect(transport.request).toHaveBeenCalledTimes(1);
  });
  it("accepts public IPv6 literals without DNS resolution", async () => {
    expect(
      await createIdentityClient().json("https://[2606:4700:4700::1111]/jwks"),
    ).toEqual({ keys: [] });
    expect(transport.lookup).not.toHaveBeenCalled();
  });
  it.each([
    "http://identity.example/keys",
    "https://user:password@identity.example/keys",
    "https://identity.example/keys#fragment",
  ])("rejects unsafe URL %s", async (url) => {
    await expect(createIdentityClient().json(url)).rejects.toThrow();
    expect(transport.request).not.toHaveBeenCalled();
  });
});
