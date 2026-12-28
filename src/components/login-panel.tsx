import { tenantBrand } from "@/lib/tenant-brand";
import { ChevronLeft } from "lucide-react";
import { AppLink } from "@/components/app-link";
import { Brand } from "./ui";
export type LoginContact = {
  website: string;
  phone: string;
  phoneHref: string;
  email: string;
};
// The website's own words; nothing it marks as "Coming soon".
const POINTS = [
  "Patient details, tests and payment together",
  "Sample labels and collection time in view",
  "A review step between result entry and delivery",
  "Reports on your letterhead, with QR verification",
];
/** Brand half of the sign-in page, from 1024 px on. */
export function LoginPanel({ contact }: { contact: LoginContact }) {
  return (
    <aside className="login-panel">
      <div className="login-panel-in">
        <div className="login-panel-mid">
          <AppLink
            className="login-logo"
            href={contact.website}
            aria-label={(tenantBrand.name || "Lab Sarthi") + " website"}
          >
            <Brand />
          </AppLink>
          <p className="login-head">Your lab. Your care. All in flow.</p>
          <p className="login-text">
            Keep reception, samples and signed reports connected.
          </p>
          <ul>
            {POINTS.map((point) => (
              <li key={point}>
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <circle cx="12" cy="12" r="11" fill="#ffffff2e" />
                  <path
                    d="M7.5 12.4l3 3 6-6.4"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="login-help">
          Need help?
          {contact.phone && (
            <AppLink href={contact.phoneHref}>{contact.phone}</AppLink>
          )}
          <AppLink href={`mailto:${contact.email}`}>{contact.email}</AppLink>
        </p>
      </div>
    </aside>
  );
}
export function BackToWebsite({ website }: { website: string }) {
  return (
    <AppLink className="login-back" href={website}>
      <ChevronLeft size={16} aria-hidden="true" />
      Back to website
    </AppLink>
  );
}
