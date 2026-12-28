import type { Metadata } from "next";
import { ServerMemberProfile } from "@/components/server/public-content";

export const metadata: Metadata = {
  title: "Profil membru | Consiliul Elevilor CNEAB",
  description:
    "Biografia unui membru al Biroului Executiv al Consiliului Școlar al Elevilor CNEAB.",
};

export default function MemberPage({ params }: PageProps<"/echipa/[id]">) {
  return <ServerMemberProfile params={params} />;
}
