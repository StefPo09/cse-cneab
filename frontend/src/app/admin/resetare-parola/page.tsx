import type { Metadata } from "next";

import { ResetPasswordForm } from "@/components/reset-password-form";

export const metadata: Metadata = {
  title: "Parolă nouă | Consiliul Școlar al Elevilor CNEAB",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-bg-page px-5 py-12">
      <ResetPasswordForm />
    </main>
  );
}
