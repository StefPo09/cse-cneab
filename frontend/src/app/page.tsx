import { HealthStatus } from "@/components/health-status";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <section className="w-full max-w-2xl text-center">
        <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-blue-700">
          Colegiul Național Economic „Andrei Bârseanu”
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Consiliul Școlar al Elevilor
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-zinc-600">
          Platforma pentru vocea elevilor, proiectele CSE și comunicarea cu comunitatea școlară.
        </p>
        <HealthStatus />
      </section>
    </main>
  );
}
