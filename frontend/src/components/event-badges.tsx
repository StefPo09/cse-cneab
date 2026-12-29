import type { Event } from "@/lib/api";
import {
  CATEGORY_LABELS,
  STATE_LABELS,
  type EventState,
} from "@/lib/events";

const STATE_STYLES: Record<EventState, string> = {
  upcoming: "border-status-success/30 bg-status-success-bg text-status-success",
  ongoing: "border-status-success bg-status-success text-white",
  completed: "border-border-subtle text-text-secondary",
  cancelled: "border-alert-red bg-alert-red text-white",
};

const badge = "inline-block border px-2.5 py-1 text-xs font-semibold";

export function EventBadges({
  event,
  state,
}: {
  event: Pick<Event, "category" | "rescheduled">;
  state: EventState;
}) {
  return (
    <p className="flex flex-wrap gap-2">
      <span className={`${badge} ${STATE_STYLES[state]}`}>
        {STATE_LABELS[state]}
      </span>
      {event.rescheduled && state !== "cancelled" && (
        <span
          className={`${badge} border-status-warning/40 bg-status-warning-bg text-status-warning`}
        >
          Reprogramat
        </span>
      )}
      {event.category && (
        <span className={`${badge} border-border-subtle text-brand-navy`}>
          {CATEGORY_LABELS[event.category]}
        </span>
      )}
    </p>
  );
}
