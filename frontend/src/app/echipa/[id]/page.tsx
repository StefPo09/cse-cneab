import type { Metadata } from "next";
import { Suspense } from "react";

import { MemberProfile } from "@/components/member-profile";

export const metadata: Metadata = {
  title: "Profil membru | Consiliul Elevilor CNEAB",
  description:
    "Biografia unui membru al Biroului Executiv al Consiliului Școlar al Elevilor CNEAB.",
};

export default function MemberPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-bg-page px-5 py-20 text-center text-text-secondary">
          Se încarcă profilul...
        </main>
      }
    >
      <MemberProfile />
    </Suspense>
  );
}
