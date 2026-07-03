export function Logo({ className = 'h-5' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 32 32" className="h-full w-auto" aria-hidden>
        <circle cx="16" cy="16" r="15" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M18.5 5 10 18h5l-1.5 9L22 14h-5l1.5-9z" fill="#e82127" stroke="none" />
      </svg>
      <span className="text-sm font-semibold uppercase tracking-[0.35em]">
        Helios<span className="text-accent">·</span>HR
      </span>
    </span>
  );
}
