import type { ReactNode } from "react";

/** One placeholder shape. Its size comes from the classes. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block ${className}`} />;
}

/** Placeholders for one loading area, announced once to screen readers. */
export function SkeletonRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-busy="true" className={className}>
        {children}
      </div>
    </div>
  );
}

const repeat = (count: number, render: (index: number) => ReactNode) =>
  Array.from({ length: count }, (_, index) => render(index));

function Lines({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-2">
      {repeat(count, (index) => (
        <Skeleton key={index} className={`h-4 ${index === count - 1 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

export function PostCardSkeletons({
  label,
  count,
  className,
}: {
  label: string;
  count: number;
  className: string;
}) {
  return (
    <SkeletonRegion label={label} className={className}>
      {repeat(count, (index) => (
        <div key={index} className="brand-card overflow-hidden bg-bg-surface">
          <Skeleton className="aspect-video w-full" />
          <div className="grid gap-3 p-5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-6 w-4/5" />
            <Lines />
            <Skeleton className="mt-1 h-4 w-32" />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function EventCardSkeletons({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="grid gap-5">
      {repeat(3, (index) => (
        <div
          key={index}
          className="brand-card grid gap-5 bg-bg-surface p-5 sm:grid-cols-[88px_1fr] sm:items-start"
        >
          <Skeleton className="h-20 w-full" />
          <div className="grid gap-3">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-7 w-3/4" />
            <Lines />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function CompactEventSkeletons({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="grid gap-3">
      {repeat(3, (index) => (
        <div key={index} className="brand-card flex gap-4 bg-bg-surface p-5">
          <Skeleton className="h-16 w-16 shrink-0" />
          <div className="grid min-w-0 flex-1 gap-2">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-6 w-3/4" />
            <Lines count={2} />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function TeamCardSkeletons({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="grid gap-6 sm:grid-cols-2 lg:grid-cols-5">
      {repeat(5, (index) => (
        <div key={index} className="brand-card brand-card-gold bg-bg-surface">
          <Skeleton className="aspect-[4/5] w-full" />
          <div className="grid justify-items-center gap-3 px-4 py-5">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-6 w-1/2 rounded-full" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function DocumentCardSkeletons({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="grid gap-4 md:grid-cols-2">
      {repeat(4, (index) => (
        <div key={index} className="brand-card brand-card-gold grid gap-3 bg-bg-surface p-5">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="h-6 w-3/4" />
          <Lines count={2} />
          <Skeleton className="mt-3 h-4 w-40" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function FaqSkeletons({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="grid gap-3">
      {repeat(5, (index) => (
        <Skeleton key={index} className="h-14 w-full" />
      ))}
    </SkeletonRegion>
  );
}

export function PollSkeletons({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="grid gap-5">
      {repeat(2, (index) => (
        <div key={index} className="brand-card grid gap-3 bg-bg-surface p-5 sm:p-7">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-7 w-2/3" />
          {repeat(3, (option) => (
            <Skeleton key={option} className="h-12 w-full" />
          ))}
          <Skeleton className="h-11 w-28" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function MemberProfileSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <div className="brand-hero px-5 py-12 md:py-16">
        <div className="mx-auto grid max-w-5xl items-center gap-10 md:grid-cols-[280px_1fr]">
          <Skeleton className="mx-auto aspect-[4/5] w-full max-w-[280px]" />
          <div className="grid gap-4">
            <Skeleton className="h-3 w-48" />
            <Skeleton className="h-12 w-3/4" />
            <Skeleton className="h-6 w-40" />
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-5xl gap-4 px-5 py-12 md:py-16">
        <Skeleton className="h-8 w-44" />
        <Lines count={4} />
      </div>
    </SkeletonRegion>
  );
}

export function ArticleSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="mx-auto grid max-w-4xl gap-5 px-5 py-10 md:py-16">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-10 w-4/5" />
      <Skeleton className="h-4 w-48" />
      <Skeleton className="mt-3 aspect-video w-full" />
      <Lines count={6} />
    </SkeletonRegion>
  );
}

/** Rows of an admin list: notifications, messages, accounts and the like. */
export function AdminListSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="mt-5 grid gap-4">
      {repeat(3, (index) => (
        <div key={index} className="grid gap-3 border border-border-subtle p-4">
          <Skeleton className="h-5 w-1/3" />
          <Lines count={2} />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function AdminFormSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label} className="mt-5 grid gap-4">
      {repeat(3, (index) => (
        <div key={index} className="grid gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-11 w-full" />
        </div>
      ))}
      <Skeleton className="h-11 w-44" />
    </SkeletonRegion>
  );
}
