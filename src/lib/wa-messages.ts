export const waEnglish =
  "Hello {patient}, your report from {lab} is ready. Open your private report: {link}";
export const waHindi =
  "नमस्ते {patient}, {lab} की आपकी रिपोर्ट तैयार है। अपनी निजी रिपोर्ट यहाँ देखें: {link}";
export function renderWa(
  template: string,
  patient: string,
  lab: string,
  link: string,
) {
  const values: Record<string, string> = { patient, lab, link };
  return template.replace(
    /\{(patient|lab|link)\}/g,
    (_, key: string) => values[key],
  );
}
export type WaSettings = {
  provider?: "qr" | "meta";
  language?: "en" | "hi";
  english?: string;
  hindi?: string;
  daily?: number;
  autoPatient?: boolean;
  autoDoctor?: boolean;
  template?: string;
};
export interface WhatsAppSender {
  send(job: {
    phone: string;
    body: string;
    pdf: Uint8Array;
    patient: string;
    lab: string;
    link: string;
  }): Promise<string>;
}
