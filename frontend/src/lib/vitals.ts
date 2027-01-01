/**
 * What a Web Vitals report may contain (backend/app/schemas/monitoring.py):
 * the metric, a kind of page and a kind of device. Never the address itself.
 */
export const VITALS_PATH = "/api/v1/vitals";

const PAGES: Record<string, string> = {
  "": "home",
  admin: "admin",
  cautare: "search",
  confidentialitate: "privacy",
  contact: "contact",
  documente: "documents",
  echipa: "team",
  evenimente: "events",
  "implica-te": "get-involved",
  "intrebari-frecvente": "faq",
  noutati: "news",
  rezultate: "results",
  sondaje: "polls",
};

const ITEM_PAGES: Record<string, string> = {
  echipa: "member",
  evenimente: "event",
  noutati: "news-article",
  rezultate: "result-article",
};

export function pageCategory(pathname: string): string {
  const [section = "", item] = pathname.split("/").filter(Boolean);
  if (item && ITEM_PAGES[section]) return ITEM_PAGES[section];
  return PAGES[section] ?? "other";
}
