"use client";

import type { ReactNode } from "react";

import { getMonitoring } from "@/lib/admin-api";
import type { Monitoring, VitalRating } from "@/lib/api";
import { SectionTitle } from "@/components/admin-ui";
import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { useResource } from "@/lib/use-resource";

const RATINGS: Record<VitalRating, { label: string; className: string }> = {
  good: { label: "bun", className: "text-status-success" },
  "needs-improvement": { label: "de îmbunătățit", className: "text-status-warning" },
  poor: { label: "slab", className: "text-alert-red" },
};

/** The numbers are upper bounds of ranges; `over` means beyond the last one. */
function bound(value: number | null, over: boolean, unit = " ms") {
  if (value === null) return "–";
  return `${over ? ">" : "≤"} ${value}${unit}`;
}

function Table({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="mt-6 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="pb-2 text-left font-semibold text-brand-navy">{caption}</caption>
        <thead className="text-text-secondary">
          <tr>
            {head.map((title) => (
              <th key={title} scope="col" className="py-2 pr-4 font-semibold">
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border-subtle">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={head.length} className="py-2 text-text-secondary">
                Nu există încă măsurători.
              </td>
            </tr>
          ) : (
            rows.map((cells, row) => (
              <tr key={row}>
                {cells.map((cell, column) => (
                  <td key={column} className="py-2 pr-4 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function Report({ data }: { data: Monitoring }) {
  const { email } = data;
  return (
    <>
      {data.alerts.length > 0 ? (
        <ul role="alert" className="mt-4 grid gap-1 text-sm text-alert-red">
          {data.alerts.map((alert) => (
            <li key={alert}>{alert}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-status-success">Nu există probleme active.</p>
      )}
      <p className="mt-3 text-sm text-text-secondary">
        Ultimele {data.days} zile: {data.requests} cereri, {data.server_errors} erori de
        server, {data.database_locked} blocări ale bazei de date.
        {data.release && ` Versiunea curentă: ${data.release}.`}
      </p>
      <p className="mt-1 text-sm text-text-secondary">
        E-mailuri: {email.pending} în așteptare ({email.retrying} se reîncearcă,{" "}
        {email.overdue} întârziate), {email.failed} netrimise.
        {email.oldest_pending_minutes !== null &&
          ` Cel mai vechi așteaptă de ${email.oldest_pending_minutes} minute.`}
      </p>
      <Table
        caption="Experiența vizitatorilor (75% din vizite sunt cel mult atât)"
        head={["Indicator", "Pagina", "Dispozitiv", "p75", "Calificativ", "Măsurători"]}
        rows={data.vitals.map((item) => [
          item.metric,
          item.page,
          item.device === "mobile" ? "telefon" : "calculator",
          bound(item.p75, item.p75_over, item.metric === "CLS" ? "" : " ms"),
          <span key="rating" className={RATINGS[item.rating].className}>
            {RATINGS[item.rating].label}
          </span>,
          item.samples,
        ])}
      />
      <Table
        caption="API"
        head={["Ruta", "Cereri", "Erori 5xx", "Erori 4xx", "p75", "p95", "Interogări p95"]}
        rows={data.routes.map((item) => [
          <code key="route" className="break-all">{item.route}</code>,
          item.requests,
          item.server_errors,
          item.client_errors,
          bound(item.p75_ms, item.p75_over),
          bound(item.p95_ms, item.p95_over),
          bound(item.query_p95_ms, item.query_p95_over),
        ])}
      />
      <Table
        caption="Evoluție pe zile și versiuni"
        head={["Ziua", "Versiunea", "Cereri", "Erori 5xx", "API p75", "LCP p75"]}
        rows={data.trend.map((item) => [
          item.day,
          item.release || "–",
          item.requests,
          item.server_errors,
          bound(item.p75_ms, item.p75_over),
          bound(item.lcp_p75_ms, item.lcp_p75_over),
        ])}
      />
    </>
  );
}

export function AdminMonitoring() {
  const summary = useResource(getMonitoring, 60000);

  return (
    <section id="monitorizare" className="admin-panel scroll-mt-6 p-5 sm:p-7">
      <SectionTitle title="Monitorizare" count={summary.data?.alerts.length ?? 0} />
      {summary.data && summary.error && (
        <p role="alert" className="mt-4 text-sm text-alert-red">
          {summary.error.message}
        </p>
      )}
      {summary.data ? (
        <Report data={summary.data} />
      ) : summary.status === "error" ? (
        <LoadError message={summary.error?.message ?? ""} onRetry={summary.refresh} />
      ) : (
        <AdminListSkeleton label="Se încarcă măsurătorile..." />
      )}
    </section>
  );
}
