import type { Metadata } from "next";

import { AdminDashboard } from "@/components/admin-dashboard";
import { absoluteSiteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Panou de administrare | Consiliul Școlar al Elevilor CNEAB",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  // SITE_URL exists only on the server, so the panel receives it from here.
  return <AdminDashboard siteUrl={absoluteSiteUrl("/")} />;
}
