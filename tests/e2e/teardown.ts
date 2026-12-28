export default async function teardown() {
  const base = process.env.E2E_BASE_URL;
  const token = process.env.E2E_SHUTDOWN_TOKEN;
  if (!base || !token) return;
  try {
    await fetch(new URL("/__e2e_shutdown", base), {
      method: "POST",
      headers: { "x-e2e-shutdown": token },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    /* The test server may already have exited. */
  }
}
