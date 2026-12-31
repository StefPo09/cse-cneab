import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/components/forgot-password-form";

export const metadata: Metadata = {
  title: "Parolă uitată | Consiliul Școlar al Elevilor CNEAB",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg-page px-5 py-12">
      <ForgotPasswordForm />
    </main>
  );
}
