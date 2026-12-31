import type { Metadata } from "next";

import { AdminLoginForm } from "@/components/admin-login-form";

export const metadata: Metadata = {
  title: "Autentificare | Consiliul Școlar al Elevilor CNEAB",
  robots: { index: false, follow: false },
};

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg-page px-5 py-12">
      <AdminLoginForm />
    </main>
  );
}
