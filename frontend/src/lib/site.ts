export const siteUrl = (
  process.env.SITE_URL ?? "https://cse-cneab.adv.ro"
).replace(/\/+$/, "");

export function absoluteSiteUrl(path: string): string {
  return new URL(path, `${siteUrl}/`).toString();
}
