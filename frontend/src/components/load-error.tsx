export function LoadError({
  message,
  onRetry,
  className = "bg-bg-surface",
}: {
  message: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      className={`border border-dashed border-border-subtle px-5 py-6 text-center text-sm leading-6 text-text-secondary ${className}`}
    >
      <p role="status">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 border border-brand-navy px-4 py-2 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
      >
        Încearcă din nou
      </button>
    </div>
  );
}
