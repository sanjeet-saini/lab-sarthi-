import { tenantBrand } from "@/lib/tenant-brand";
export const marketingConfig = {
  origin: tenantBrand.origin || "https://labsarthi.in",
  appUrl: tenantBrand.origin || "https://app.labsarthi.in",
  get supportEmail() {
    return process.env.PUBLIC_SUPPORT_EMAIL?.trim() || "care@labsarthi.in";
  },
  get phone() {
    return process.env.PUBLIC_PHONE_NUMBER === undefined
      ? "+91-8800567676"
      : process.env.PUBLIC_PHONE_NUMBER.trim();
  },
  get phoneHref() {
    return `tel:${this.phone.replace(/[^+\d]/g, "")}`;
  },
  get whatsapp() {
    const value =
      process.env.PUBLIC_WHATSAPP_NUMBER === undefined
        ? "918800567676"
        : process.env.PUBLIC_WHATSAPP_NUMBER.trim();
    return /^\d{11,15}$/.test(value) ? value : "";
  },
  get whatsappHref() {
    return this.whatsapp
      ? `https://wa.me/${this.whatsapp}?text=${encodeURIComponent("Hi, I want to know about Lab Sarthi")}`
      : "";
  },
  get address() {
    return (
      process.env.PUBLIC_CONTACT_ADDRESS?.trim() ||
      "DD-35, LGF, Kalkaji, New Delhi – 110019"
    );
  },
  /** What the sign-in page shows beside the form. */
  get loginContact() {
    return {
      website: `${this.origin}/`,
      phone: this.phone,
      phoneHref: this.phoneHref,
      email: this.supportEmail,
    };
  },
  mapHref: "https://maps.google.com/?q=DD-35+LGF+Kalkaji+New+Delhi+110019",
};
