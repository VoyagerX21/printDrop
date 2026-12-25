export const SITE_NAME = "PrintOnce";
export const SITE_TAGLINE = "Print it. Don't leave it.";
export const SITE_DESCRIPTION =
  "Encrypted one-time print links for cyber cafes and print shops. Print confidential PDFs, ID cards, bank statements, and offer letters without leaving a conventional download behind.";

export function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.RENDER_EXTERNAL_URL?.trim() ||
    "https://printonce.onrender.com";

  const normalized = raw.replace(/\/+$/, "");
  if (/^https?:\/\//i.test(normalized)) {
    return normalized;
  }
  return `https://${normalized}`;
}
