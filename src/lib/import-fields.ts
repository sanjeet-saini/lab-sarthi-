export const importFields = {
  patients: ["name", "phone", "gender", "years", "address", "email"],
  doctors: [
    "name",
    "registration",
    "phone",
    "qualification",
    "clinic",
    "email",
  ],
  tests: ["name", "code", "rate", "sampleType"],
} as const;
export type ImportKind = keyof typeof importFields;
export const headings: Record<string, string> = {
  name: "Name",
  phone: "Mobile",
  gender: "Gender",
  years: "Age in years",
  address: "Address",
  email: "Email",
  registration: "Registration number",
  qualification: "Qualification",
  clinic: "Clinic",
  code: "Test code",
  rate: "Rate (₹)",
  sampleType: "Sample type",
};
export const importExamples = {
  patients: ["Example Patient", "9876543210", "F", "35", "Example address", ""],
  doctors: ["Example Doctor", "REG123", "", "MD", "", ""],
  tests: ["Example Test", "EXAMPLE", "125.50", "Blood"],
};
export function csvLine(values: string[]) {
  return values
    .map(
      (v) =>
        '"' +
        (/^[\s]*[=+@\-\t\r]/.test(v) ? "'" : "") +
        v.replaceAll('"', '""') +
        '"',
    )
    .join(",");
}
