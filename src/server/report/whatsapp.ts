import { normalizeIndianMobile } from "../../lib/phone";
import { PublicError } from "../http-error";
export function whatsappLink(phone: string, text: string): string {
  const normalized = normalizeIndianMobile(phone);
  if (!normalized) throw new PublicError("Enter a valid Indian mobile number");
  return `https://wa.me/${normalized.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}
