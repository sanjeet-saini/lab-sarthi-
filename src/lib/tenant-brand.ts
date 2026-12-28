// Optional identity for a dedicated, single-lab application deployment.
export const tenantBrand = {
  name: process.env.NEXT_PUBLIC_LAB_NAME?.trim() || "",
  logo: process.env.NEXT_PUBLIC_LAB_LOGO?.trim() || "",
  origin: process.env.NEXT_PUBLIC_LAB_ORIGIN?.trim() || "",
};
