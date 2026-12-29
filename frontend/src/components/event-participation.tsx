import type { Event } from "@/lib/api";
import {
  formatEventDateTime,
  registrationDeadlinePassed,
  type EventState,
} from "@/lib/events";

const linkStyle =
  "font-semibold text-brand-emerald underline underline-offset-4 hover:text-brand-navy";

/** Registration and contact details; only what the organisers have filled in. */
export function EventParticipation({
  event,
  state,
}: {
  event: Event;
  state: EventState;
}) {
  // Nobody should register for an event that is over or will not take place.
  const open = state === "upcoming" || state === "ongoing";
  const registration = open ? event.registration : "unknown";
  const note = open ? event.registration_note : null;
  const deadlinePassed = registrationDeadlinePassed(event);
  const contact = event.organiser_contact;

  if (registration === "unknown" && !note && !event.info_url && !contact) {
    return null;
  }

  return (
    <section
      aria-labelledby="participation-heading"
      className="mt-8 border border-border-subtle bg-bg-surface p-5 sm:p-6"
    >
      <h2
        id="participation-heading"
        className="font-serif text-2xl font-bold text-brand-navy"
      >
        Participare
      </h2>
      <div className="mt-3 grid gap-3 text-sm leading-6">
        {registration === "not_required" && <p>Nu este necesară înscrierea.</p>}
        {registration === "required" && (
          <>
            <p className="font-semibold">Înscrierea este obligatorie.</p>
            {event.registration_deadline && (
              <p>
                Termen de înscriere:{" "}
                <time dateTime={event.registration_deadline}>
                  {formatEventDateTime(event.registration_deadline)}
                </time>
              </p>
            )}
            {deadlinePassed ? (
              <p className="font-semibold text-alert-red">
                Termenul de înscriere a trecut.
              </p>
            ) : event.registration_url ? (
              <div>
                <a
                  href={event.registration_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block bg-brand-navy px-5 py-3 font-semibold text-white transition hover:bg-brand-emerald"
                >
                  Înscrie-te pe un site extern{" "}
                  <span className="sr-only">(se deschide într-o filă nouă)</span>
                  <span aria-hidden="true">↗</span>
                </a>
              </div>
            ) : (
              <p>Nu există un link de înscriere. Urmează indicațiile organizatorilor.</p>
            )}
          </>
        )}
        {note && <p className="whitespace-pre-line">{note}</p>}
        {event.info_url && (
          <p>
            <a
              href={event.info_url}
              target="_blank"
              rel="noopener noreferrer"
              className={linkStyle}
            >
              Informații oficiale (site extern)
              <span className="sr-only">, se deschide într-o filă nouă</span>
            </a>
          </p>
        )}
        {contact && (
          <p className="[overflow-wrap:anywhere]">
            <span className="font-semibold text-brand-navy">Contact organizatori:</span>{" "}
            {/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) ? (
              <a href={`mailto:${contact}`} className={linkStyle}>
                {contact}
              </a>
            ) : (
              contact
            )}
          </p>
        )}
      </div>
    </section>
  );
}
