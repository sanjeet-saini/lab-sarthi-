// Test-only server with cooperative shutdown, including on Windows.
import next from "next";
import { createServer } from "node:http";
if (
  process.env.NODE_ENV === "production" ||
  process.env.LAB_SARTHI_E2E !== "1" ||
  !process.env.E2E_SHUTDOWN_TOKEN
) {
  throw new Error(
    "This server is restricted to isolated local end-to-end tests",
  );
}
// Stands in for Google: a test page's token carries its own verdict, "fake:action:score".
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url !== "https://www.google.com/recaptcha/api/siteverify")
    return realFetch(input, init);
  const [kind, action, score] = (init.body.get("response") ?? "").split(":");
  return Response.json(
    kind === "fake"
      ? { success: true, action, score: Number(score), hostname: "127.0.0.1" }
      : { success: false },
  );
};
const port = Number(process.argv[2]);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error("A free test port is required");
const application = next({ dev: true, hostname: "127.0.0.1", port });
await application.prepare();
const handle = application.getRequestHandler();
const server = createServer((request, response) => {
  if (
    request.url === "/__e2e_shutdown" &&
    request.method === "POST" &&
    request.headers["x-e2e-shutdown"] === process.env.E2E_SHUTDOWN_TOKEN
  ) {
    response.writeHead(200, { "content-type": "text/plain" });
    response.end("Closing test server");
    setTimeout(async () => {
      const force = setTimeout(() => process.exit(0), 5000);
      force.unref();
      server.closeAllConnections();
      server.close();
      await application.close();
      process.exit(0);
    }, 50);
    return;
  }
  void Promise.resolve(handle(request, response)).catch(() => {
    if (!response.destroyed && !response.writableEnded) {
      if (!response.headersSent) response.writeHead(500);
      response.end("The test request could not be completed");
    }
  });
});
server.listen(port, "127.0.0.1");
