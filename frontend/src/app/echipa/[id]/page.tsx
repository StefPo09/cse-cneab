import type { Metadata } from "next";
import { ServerMemberProfile } from "@/components/server/public-content";

export const metadata: Metadata = {
  title: "Profil membru | Consiliul Școlar al Elevilor CNEAB",
  description:
    "Biografia unui membru al Biroului executiv al Consiliului Școlar al Elevilor CNEAB.",
};

export default function MemberPage({ params }: PageProps<"/echipa/[id]">) {
  return <ServerMemberProfile params={params} />;
}
