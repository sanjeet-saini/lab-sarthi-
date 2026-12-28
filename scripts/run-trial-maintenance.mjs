// Invoke nightly with APP_URL and TRIAL_JOB_SECRET supplied by the environment.
const secret = process.env.TRIAL_JOB_SECRET;
if (!secret || secret.length < 32 || !process.env.APP_URL)
  throw new Error("Configure APP_URL and TRIAL_JOB_SECRET");
const response = await fetch(new URL("/api/jobs/trials", process.env.APP_URL), {
  method: "POST",
  headers: { authorization: `Bearer ${secret}` },
});
if (!response.ok)
  throw new Error(`Trial maintenance failed (${response.status})`);
console.log(await response.json());
