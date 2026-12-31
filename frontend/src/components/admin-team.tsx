"use client";

import { ImageFields, PublishingChecklist } from "@/components/admin-media";
import { LoadError } from "@/components/load-error";
import { AdminFormSkeleton, AdminListSkeleton } from "@/components/skeleton";
import {
  AdminNotice,
  changedUrl,
  parseProfileEntries,
  useAdminAction,
} from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import {
  getAdminTeamMembers,
  getTeamPresentation,
  updateTeamMember,
  updateTeamPresentation,
} from "@/lib/admin-api";
import type { TeamMember } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

export function AdminTeam({ isAdmin }: { isAdmin: boolean }) {
  const presentation = useResource(getTeamPresentation);
  const members = useResource(getAdminTeamMembers);
  const { busy, error, notice, run } = useAdminAction(() =>
    Promise.all([presentation.refresh(), members.refresh()]),
  );
  const staleError =
    (presentation.data && presentation.error?.message) ||
    (members.data && members.error?.message) ||
    "";

  return (
    <div className="space-y-8">
      <AdminNotice error={error || staleError} notice={notice} />
      <section
        id="echipa"
        className="admin-panel scroll-mt-6 p-5 sm:p-7"
      >
        <SectionTitle
          eyebrow={isAdmin ? "Administrator / președinte" : "Președinte"}
          title="Prezentarea BEx"
        />
        {!presentation.data && presentation.status === "error" && (
          <LoadError message={presentation.error?.message ?? ""} onRetry={presentation.refresh} />
        )}
        {!presentation.data && presentation.status === "loading" && (
          <AdminFormSkeleton label="Se încarcă prezentarea..." />
        )}
        {presentation.data && (
          <form
            className="mt-5 grid gap-4"
            onSubmit={async (event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              await run(
                () =>
                  updateTeamPresentation({
                    title: String(values.get("title") ?? ""),
                    description: String(values.get("description") ?? ""),
                  }),
                "Prezentarea BEx a fost actualizată.",
              );
            }}
          >
            <Field label="Titlul secțiunii">
              <input
                name="title"
                defaultValue={presentation.data.title}
                required
                maxLength={200}
                className="admin-input"
              />
            </Field>
            <Field label="Text introductiv">
              <textarea
                name="description"
                defaultValue={presentation.data.description}
                required
                maxLength={5000}
                rows={5}
                className="admin-input resize-y"
              />
            </Field>
            <button disabled={busy} className="admin-primary-button w-fit">
              Salvează prezentarea
            </button>
          </form>
        )}
        <div className="mt-8 grid gap-4">
          <h3 className="font-semibold text-brand-navy">
            Ordine, funcții și fotografii
          </h3>
          <PublishingChecklist />
          {!members.data && members.status === "error" && (
            <LoadError message={members.error?.message ?? ""} onRetry={members.refresh} />
          )}
          {!members.data && members.status === "loading" && (
            <AdminListSkeleton label="Se încarcă echipa..." />
          )}
          {members.data?.map((member) => (
            <TeamMemberEditor
              key={member.id}
              member={member}
              allowBio={isAdmin}
              isAdmin={isAdmin}
              busy={busy}
              onSave={(updates) =>
                run(
                  () => updateTeamMember(member.id, updates),
                  `Datele lui ${member.name} au fost actualizate.`,
                )
              }
            />
          ))}
        </div>
      </section>
    </div>
  );
}

function TeamMemberEditor({
  member,
  allowBio,
  isAdmin,
  busy,
  onSave,
}: {
  member: TeamMember;
  allowBio: boolean;
  isAdmin: boolean;
  busy: boolean;
  onSave: (
    updates: Partial<
      Pick<
        TeamMember,
        | "name"
        | "bio"
        | "responsibilities"
        | "projects"
        | "achievements"
        | "contact_email"
        | "contact_url"
        | "position"
        | "photo_url"
        | "photo_alt"
        | "display_order"
        | "is_active"
      >
    >,
  ) => Promise<boolean>;
}) {
  return (
    <form
      className="grid gap-3 border border-brand-gold/30 bg-brand-gold-soft p-4 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        await onSave({
          ...(isAdmin ? { name: String(values.get("name") ?? "") } : {}),
          position: String(values.get("position") ?? ""),
          ...changedUrl("photo_url", values.get("photo_url"), member.photo_url),
          photo_alt: String(values.get("photo_alt") ?? "") || null,
          display_order: Number(values.get("display_order") ?? 0),
          ...(allowBio ? { bio: String(values.get("bio") ?? "") || null } : {}),
          ...(allowBio
            ? {
                responsibilities: parseProfileEntries(
                  values.get("responsibilities"),
                ),
                projects: parseProfileEntries(values.get("projects")),
                achievements: parseProfileEntries(values.get("achievements")),
                contact_email:
                  String(values.get("contact_email") ?? "").trim() || null,
                contact_url:
                  String(values.get("contact_url") ?? "").trim() || null,
              }
            : {}),
          ...(isAdmin ? { is_active: values.get("is_active") === "on" } : {}),
        });
      }}
    >
      {isAdmin ? (
        <Field label="Nume" full>
          <input
            name="name"
            defaultValue={member.name}
            required
            className="admin-input"
          />
        </Field>
      ) : (
        <p className="font-semibold text-brand-navy sm:col-span-2">{member.name}</p>
      )}
      <Field label="Funcție">
        <input
          name="position"
          defaultValue={member.position}
          required
          className="admin-input"
        />
      </Field>
      <Field label="Ordine de afișare">
        <input
          name="display_order"
          type="number"
          defaultValue={member.display_order}
          required
          className="admin-input"
        />
      </Field>
      <ImageFields
        urlName="photo_url"
        altName="photo_alt"
        urlLabel="Adresa fotografiei"
        url={member.photo_url}
        alt={member.photo_alt}
        full
      />
      {allowBio && (
        <>
          <Field label="Biografie" full>
            <textarea
              name="bio"
              defaultValue={member.bio ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Responsabilități (una pe rând)" full>
            <textarea
              name="responsibilities"
              defaultValue={member.responsibilities?.join("\n") ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Proiecte (unul pe rând)">
            <textarea
              name="projects"
              defaultValue={member.projects?.join("\n") ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="Realizări (una pe rând)">
            <textarea
              name="achievements"
              defaultValue={member.achievements?.join("\n") ?? ""}
              rows={3}
              className="admin-input resize-y"
            />
          </Field>
          <Field label="E-mail public (opțional)">
            <input
              name="contact_email"
              type="email"
              maxLength={254}
              defaultValue={member.contact_email ?? ""}
              className="admin-input"
            />
          </Field>
          <Field label="Link de contact public (HTTPS, opțional)" full>
            <input
              name="contact_url"
              type="url"
              pattern="https://.+"
              title="Introdu un link HTTPS."
              maxLength={500}
              defaultValue={member.contact_url ?? ""}
              className="admin-input"
              placeholder="https://..."
            />
          </Field>
        </>
      )}
      {isAdmin && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            name="is_active"
            type="checkbox"
            defaultChecked={member.is_active}
          />
          Membru activ
        </label>
      )}
      <button disabled={busy} className="admin-secondary-button w-fit">
        Salvează
      </button>
    </form>
  );
}
