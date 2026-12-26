export function PortraitPlaceholder() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-brand-emerald-soft text-brand-navy">
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        fill="none"
        className="size-12 text-brand-emerald"
      >
        <circle cx="24" cy="16" r="8" fill="currentColor" />
        <path
          d="M8 42c0-8.837 7.163-16 16-16s16 7.163 16 16"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="4"
        />
      </svg>
      <span className="text-xs font-medium uppercase tracking-wider">
        Fotografie în curând
      </span>
    </div>
  );
}
