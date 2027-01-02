"use client";

import { useState } from "react";

import { ImageFields } from "@/components/admin-media";
import { Field } from "@/components/admin-ui";
import type { Event, EventInput } from "@/lib/api";
import { CATEGORY_LABELS } from "@/lib/events";

/** `<input type="datetime-local">` takes the stored Romanian time unchanged. */
function inputTime(value: string | null | undefined): string {
  return value?.slice(0, 16) ?? "";
}

/** The fields shared by the form that creates an event and the one that edits it. */
export function EventFields({ event, canUpload }: { event?: Event; canUpload?: boolean }) {
  const [registration, setRegistration] = useState<Event["registration"]>(
    event?.registration ?? "unknown",
  );

  return (
    <>
      <Field label="Locație">
        <input
          name="location"
          maxLength={200}
          defaultValue={event?.location ?? ""}
          className="admin-input"
        />
      </Field>
      <Field label="Categorie (opțional)">
        <select
          name="category"
          defaultValue={event?.category ?? ""}
          className="admin-input"
        >
          <option value="">Fără categorie</option>
          {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Începe la (ora României)">
        <input
          name="starts_at"
          type="datetime-local"
          defaultValue={inputTime(event?.starts_at)}
          required
          className="admin-input"
        />
      </Field>
      <Field label="Se încheie la (opțional)">
        <input
          name="ends_at"
          type="datetime-local"
          defaultValue={inputTime(event?.ends_at)}
          className="admin-input"
        />
      </Field>
      <ImageFields
        urlName="cover_image_url"
        altName="cover_image_alt"
        urlLabel="Link imagine (opțional)"
        url={event?.cover_image_url}
        alt={event?.cover_image_alt}
        httpsOnly={!event}
        canUpload={canUpload}
      />
      <Field label="Descriere" full>
        <textarea
          name="description"
          defaultValue={event?.description}
          required
          rows={4}
          className="admin-input resize-y"
        />
      </Field>
      <Field label="Pentru cine este (opțional)">
        <input
          name="audience"
          maxLength={200}
          defaultValue={event?.audience ?? ""}
          placeholder="Doar ce au confirmat organizatorii"
          className="admin-input"
        />
      </Field>
      <Field label="Înscriere">
        <select
          name="registration"
          value={registration}
          onChange={(change) =>
            setRegistration(change.target.value as Event["registration"])
          }
          className="admin-input"
        >
          <option value="unknown">Nespecificat</option>
          <option value="required">Obligatorie (în afara site-ului)</option>
          <option value="not_required">Nu este necesară</option>
        </select>
      </Field>
      {registration === "required" && (
        <>
          <Field label="Link extern de înscriere (https, opțional)">
            <input
              name="registration_url"
              type="url"
              maxLength={500}
              defaultValue={event?.registration_url ?? ""}
              className="admin-input"
            />
          </Field>
          <Field label="Termen de înscriere (opțional)">
            <input
              name="registration_deadline"
              type="datetime-local"
              defaultValue={inputTime(event?.registration_deadline)}
              className="admin-input"
            />
          </Field>
        </>
      )}
      <Field label="Condiții de participare (opțional)" full>
        <textarea
          name="registration_note"
          maxLength={500}
          rows={2}
          defaultValue={event?.registration_note ?? ""}
          className="admin-input resize-y"
        />
      </Field>
      <Field label="Link cu informații oficiale (https, opțional)">
        <input
          name="info_url"
          type="url"
          maxLength={500}
          defaultValue={event?.info_url ?? ""}
          className="admin-input"
        />
      </Field>
      <Field label="Contact public al organizatorilor (opțional)">
        <input
          name="organiser_contact"
          maxLength={200}
          defaultValue={event?.organiser_contact ?? ""}
          placeholder="Doar date aprobate pentru publicare"
          className="admin-input"
        />
      </Field>
    </>
  );
}

export function readEventFields(values: FormData) {
  const text = (name: string) => String(values.get(name) ?? "").trim() || null;
  return {
    location: text("location"),
    category: text("category") as EventInput["category"],
    starts_at: text("starts_at") ?? "",
    ends_at: text("ends_at"),
    description: text("description") ?? "",
    cover_image_alt: text("cover_image_alt"),
    audience: text("audience"),
    registration: (text("registration") ?? "unknown") as Event["registration"],
    // Hidden unless registration is required, so they are cleared otherwise.
    registration_url: text("registration_url"),
    registration_deadline: text("registration_deadline"),
    registration_note: text("registration_note"),
    info_url: text("info_url"),
    organiser_contact: text("organiser_contact"),
  };
}
