"use client";

import { LoadError } from "@/components/load-error";
import { AdminFormSkeleton } from "@/components/skeleton";
import { AdminNotice, parseProfileEntries, useAdminAction } from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { getAdminTeamMembers, updateTeamMember } from "@/lib/admin-api";
import { useResource } from "@/lib/use-resource";

export function AdminProfile({ memberId }: { memberId: number }) {
  const members = useResource(getAdminTeamMembers);
  const { busy, error, notice, run } = useAdminAction(members.refresh);
  const ownMember = members.data?.find((member) => member.id === memberId);

  if (!ownMember) {
    return (
      <section id="profil" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle title="Profilul meu" />
        {members.data ? (
          <p className="mt-5 text-sm text-text-secondary">
            Profilul asociat contului nu mai există.
          </p>
        ) : members.status === "error" ? (
          <LoadError message={members.error?.message ?? ""} onRetry={members.refresh} />
        ) : (
          <AdminFormSkeleton label="Se încarcă profilul..." />
        )}
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <AdminNotice error={error || members.error?.message} notice={notice} />
      <section
        id="profil"
        className="admin-panel scroll-mt-6 p-5 sm:p-7"
      >
        <SectionTitle eyebrow={ownMember.position} title="Profilul meu" />
        <p className="mt-2 text-sm text-text-secondary">
          Poți edita doar profilul tău. Detaliile de contact sunt
          publicate pe site numai dacă le completezi.
        </p>
        <form
          className="mt-5 grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            await run(
              () =>
                updateTeamMember(ownMember.id, {
                  bio: String(values.get("bio") ?? ""),
                  responsibilities: parseProfileEntries(
                    values.get("responsibilities"),
                  ),
                  projects: parseProfileEntries(values.get("projects")),
                  achievements: parseProfileEntries(
                    values.get("achievements"),
                  ),
                  contact_email:
                    String(values.get("contact_email") ?? "").trim() ||
                    null,
                  contact_url:
                    String(values.get("contact_url") ?? "").trim() || null,
                }),
              "Profilul a fost actualizat.",
            );
          }}
        >
          <Field label="Biografie">
            <textarea
              name="bio"
              defaultValue={ownMember.bio ?? ""}
              maxLength={5000}
              rows={6}
              className="admin-input resize-y"
              placeholder="Scrie câteva cuvinte despre tine și activitatea ta în BEx..."
            />
          </Field>
          <Field label="Responsabilități (una pe rând)">
            <textarea
              name="responsibilities"
              defaultValue={ownMember.responsibilities?.join("\n") ?? ""}
              maxLength={4000}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Proiecte (unul pe rând)">
            <textarea
              name="projects"
              defaultValue={ownMember.projects?.join("\n") ?? ""}
              maxLength={4000}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Realizări (una pe rând)">
            <textarea
              name="achievements"
              defaultValue={ownMember.achievements?.join("\n") ?? ""}
              maxLength={4000}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="E-mail public (opțional)">
            <input
              name="contact_email"
              type="email"
              maxLength={254}
              defaultValue={ownMember.contact_email ?? ""}
              className="admin-input"
            />
          </Field>
          <Field label="Link de contact public (HTTPS, opțional)">
            <input
              name="contact_url"
              type="url"
              pattern="https://.+"
              title="Introdu un link HTTPS."
              maxLength={500}
              defaultValue={ownMember.contact_url ?? ""}
              className="admin-input"
              placeholder="https://..."
            />
          </Field>
          <button disabled={busy} className="admin-primary-button w-fit">
            Salvează profilul
          </button>
        </form>
      </section>
    </div>
  );
}
