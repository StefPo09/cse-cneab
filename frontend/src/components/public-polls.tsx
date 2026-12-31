"use client";

import { memo, useCallback, useState } from "react";

import { getOpenPolls, voteOnPoll, type AdminPoll } from "@/lib/api";
import { useClock } from "@/lib/use-clock";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { PollSkeletons } from "@/components/skeleton";

function formatDate(value: string | null) {
  if (!value) return null;
  return new Intl.DateTimeFormat("ro-RO", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatRemainingTime(totalSeconds: number) {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const time = [hours, minutes, seconds]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

  return days > 0 ? `${days} ${days === 1 ? "zi" : "zile"} ${time}` : time;
}

/** The only part of a poll that changes every second. */
function PollTimer({ closesAt }: { closesAt: string | null }) {
  const secondsRemaining = useClock(
    (now) =>
      closesAt
        ? Math.max(0, Math.ceil((new Date(closesAt).getTime() - now) / 1000))
        : null,
    null,
  );

  return (
    <p role="timer" className="mt-1 text-sm font-bold text-alert-red">
      {secondsRemaining === null
        ? "Se calculează timpul rămas..."
        : secondsRemaining === 0
          ? "Timpul pentru vot s-a încheiat"
          : `Timp rămas: ${formatRemainingTime(secondsRemaining)}`}
    </p>
  );
}

// Memoised: choosing an option or voting renders one poll, not all of them.
const PollCard = memo(function PollCard({
  poll,
  onVoted,
  onRefused,
}: {
  poll: AdminPoll;
  onVoted: (updated: AdminPoll) => void;
  onRefused: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState({ text: "", isError: false });
  const [busy, setBusy] = useState(false);
  // Changes once, when the poll closes, so the countdown does not render the card.
  const isExpired = useClock(
    (now) => Boolean(poll.closes_at) && new Date(poll.closes_at!).getTime() <= now,
    Boolean(poll.closes_at),
  );

  async function submitVote() {
    if (!selected) return;
    setBusy(true);
    setMessage({ text: "", isError: false });
    try {
      onVoted(await voteOnPoll(poll.id, selected));
      setMessage({ text: "Votul tău a fost înregistrat.", isError: false });
    } catch (error) {
      setMessage({
        text:
          error instanceof Error ? error.message : "Nu am putut înregistra votul.",
        isError: true,
      });
      await onRefused();
    } finally {
      setBusy(false);
    }
  }

  const totalVotes = poll.options.reduce(
    (total, option) => total + option.vote_count,
    0,
  );
  const closesAt = formatDate(poll.status === "open" ? poll.closes_at : null);

  return (
    <article className="brand-card bg-bg-surface p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-emerald">
            Sondaj CȘE CNEAB
          </p>
          <h2 className="mt-2 font-serif text-2xl font-bold text-brand-navy">
            {poll.question}
          </h2>
        </div>
        {closesAt && (
          <div className="text-right">
            <p className="text-xs text-text-secondary">
              Se închide: {closesAt}
            </p>
            <PollTimer closesAt={poll.closes_at} />
          </div>
        )}
      </div>
      {poll.description && (
        <p className="mt-3 text-sm leading-6 text-text-secondary">
          {poll.description}
        </p>
      )}

      <form
        className="mt-5 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submitVote();
        }}
      >
        <fieldset
          disabled={poll.has_voted || busy || isExpired}
          className="grid gap-3"
        >
          <legend className="sr-only">Alege o opțiune</legend>
          {poll.options.map((option) => {
            const percentage =
              totalVotes === 0
                ? 0
                : Math.round((option.vote_count / totalVotes) * 100);
            return (
              <label
                key={option.id}
                className={`grid cursor-pointer gap-2 border px-4 py-3 has-[:disabled]:cursor-default ${
                  poll.has_voted && poll.voted_option_id === option.id
                    ? "border-brand-emerald bg-brand-emerald/5"
                    : "border-border-subtle"
                }`}
              >
                <span className="flex items-center gap-3">
                  <input
                    type="radio"
                    name={`poll-${poll.id}`}
                    value={option.id}
                    checked={
                      poll.has_voted
                        ? poll.voted_option_id === option.id
                        : selected === option.id
                    }
                    onChange={() => setSelected(option.id)}
                    required={!poll.has_voted}
                    className="accent-brand-emerald"
                  />
                  <span className="flex-1 text-sm font-medium text-text-primary">
                    {option.text}
                  </span>
                  {poll.has_voted && (
                    <span className="text-xs text-text-secondary">
                      {option.vote_count} · {percentage}%
                    </span>
                  )}
                </span>
                {poll.has_voted &&
                  poll.voted_option_id === option.id && (
                    <span className="text-xs font-semibold text-brand-emerald">
                      Votul tău
                    </span>
                  )}
                {poll.has_voted && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 overflow-hidden bg-bg-page"
                  >
                    <span
                      className="poll-bar block h-full bg-brand-emerald"
                      style={{ transform: `scaleX(${percentage / 100})` }}
                    />
                  </span>
                )}
              </label>
            );
          })}
        </fieldset>
        {!poll.has_voted && !isExpired && (
          <button
            type="submit"
            disabled={!selected || busy}
            className="mt-1 w-fit bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Se înregistrează..." : "Votează"}
          </button>
        )}
        {!poll.has_voted && isExpired && (
          <p className="text-sm font-semibold text-alert-red">
            Timpul pentru vot s-a încheiat.
          </p>
        )}
        {poll.has_voted && (
          <p className="text-sm text-status-success">
            Ai votat deja de pe această adresă IP. Îți mulțumim!
          </p>
        )}
        {message.text && (
          <p
            role={message.isError ? "alert" : "status"}
            className={`text-sm ${
              message.isError ? "text-alert-red" : "text-status-success"
            }`}
          >
            {message.text}
          </p>
        )}
      </form>
    </article>
  );
});

export function PublicPolls() {
  const {
    data: polls,
    status,
    refresh,
    setData: setPolls,
  } = useResource(getOpenPolls);
  const showVote = useCallback(
    (updated: AdminPoll) =>
      setPolls((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      ),
    [setPolls],
  );

  return (
    <div>
      <p className="mx-auto mb-8 max-w-2xl text-center text-sm leading-6 text-text-secondary">
        Votul este anonim și poate fi trimis o singură dată de pe aceeași adresă
        IP.
      </p>
      {!polls ? (
        status === "error" ? (
          <LoadError
            message="Sondajele nu au putut fi încărcate. Încearcă din nou puțin mai târziu."
            onRetry={refresh}
          />
        ) : (
          <PollSkeletons label="Se încarcă sondajele..." />
        )
      ) : polls.length === 0 ? (
        <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-sm text-text-secondary">
          Momentan nu există sondaje deschise.
        </p>
      ) : (
        <div className="motion-fade grid gap-5">
          {polls.map((poll) => (
            <PollCard
              key={poll.id}
              poll={poll}
              onVoted={showVote}
              onRefused={refresh}
            />
          ))}
        </div>
      )}
    </div>
  );
}
