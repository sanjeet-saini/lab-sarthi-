import { emails } from "./templates";

export function emailExamples() {
  const details = { name: "Asha Mehta", labName: "Example Diagnostics", city: "New Delhi" };
  return {
    "sign-in": emails.signIn("390112"),
    invitation: emails.invitation("sample-invitation"),
    "password-reset": emails.reset("sample-reset"),
    "password-changed": emails.passwordChanged(),
    "trial-verification": emails.trialVerification("013542"),
    "trial-welcome": emails.welcome("Example Diagnostics"),
    "trial-day-5": emails.trialReminder(2),
    "trial-expired": emails.trialExpired(),
    enquiry: emails.lead({ kind: "contact", ...details }),
    "demo-request": emails.lead({ kind: "demo", ...details, preferredTime: "Friday at 10 AM" }),
    "custom-pricing": emails.lead({ kind: "custom_pricing", ...details, branches: 3 }),
    "trial-signup": emails.lead({ kind: "trial_signup", ...details }),
    "low-balance": emails.lowBalance("₹50.00"),
    "credit-receipt": emails.creditReceipt("₹500.00", "00000000-0000-4000-a000-000000000001", "00000000-0000-4000-a000-000000000002"),
  };
}
