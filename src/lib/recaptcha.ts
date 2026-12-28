/** One name per protected form; the server accepts a token only for its own form. */
export type CaptchaAction =
  | "login_password"
  | "login_code_request"
  | "login_code_verify"
  | "register"
  | "settings_check";
type Recaptcha = {
  ready(callback: () => void): void;
  execute(siteKey: string, options: { action: string }): PromiseLike<string>;
};
declare global {
  interface Window {
    grecaptcha?: Recaptcha;
  }
}
const UNAVAILABLE =
  "Security check is not available right now. Please try again.";
const loading = new Map<string, Promise<void>>();

/** Google's script, only on pages with a protected form. */
export function loadRecaptcha(siteKey: string): Promise<void> {
  let promise = loading.get(siteKey);
  if (!promise) {
    promise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading.delete(siteKey); // A later attempt may succeed.
        script.remove();
        reject(new Error(UNAVAILABLE));
      };
      document.head.append(script);
    });
    loading.set(siteKey, promise);
  }
  return promise;
}

/** A token works once and for two minutes: ask for a new one at every submit. */
export async function captchaToken(
  siteKey: string,
  action: CaptchaAction,
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      loadRecaptcha(siteKey).then(
        () =>
          new Promise<string>((resolve, reject) => {
            if (!window.grecaptcha) return reject(new Error());
            window.grecaptcha.ready(() => {
              try {
                window
                  .grecaptcha!.execute(siteKey, { action })
                  .then(resolve, reject);
              } catch (error) {
                reject(error);
              }
            });
          }),
      ),
      new Promise<string>((_, reject) => {
        timer = setTimeout(() => reject(new Error()), 10_000);
      }),
    ]);
  } catch {
    throw new Error(UNAVAILABLE);
  } finally {
    clearTimeout(timer);
  }
}
