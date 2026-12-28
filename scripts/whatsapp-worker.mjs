// Protocol dependencies can log raw Signal records. Only emit fixed worker diagnostics.
for (const method of [
  "debug",
  "log",
  "info",
  "warn",
  "error",
  "trace",
  "dir",
]) {
  console[method] = () => {};
}
function stop() {
  process.stderr.write(
    "WhatsApp worker stopped. Check database connectivity, session encryption and the mounted volume.\n",
  );
  process.exit(1);
}
process.once("uncaughtException", stop);
process.once("unhandledRejection", stop);
try {
  const { run } = await import("./whatsapp/runtime.mjs");
  process.stdout.write("Starting WhatsApp delivery worker.\n");
  await run();
} catch {
  stop();
}
