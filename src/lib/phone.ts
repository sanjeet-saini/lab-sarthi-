export function normalizeIndianMobile(input: string): string | null {
  let value = input.trim().replace(/[\s()-]/g, "");
  if (value.startsWith("+91")) value = value.slice(3);
  else if (/^91\d{10}$/.test(value)) value = value.slice(2);
  else if (/^0\d{10}$/.test(value)) value = value.slice(1);
  return /^[6-9]\d{9}$/.test(value) ? `+91 ${value}` : null;
}

export function phoneDraft(value: string) {
  return value.replace(/[^0-9+ ()-]/g, "").replace(/(?!^)\+/g, "");
}
