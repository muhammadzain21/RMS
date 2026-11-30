export default function PageHero({ title, subtitle, icon: Icon, actions, children, className = '' }) {
  return (
    <div className={`page-hero-compact flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 ${className}`.trim()}>
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        {Icon ? (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--color-surface-muted)] ring-1 ring-[var(--color-border)]">
            <Icon className="h-5 w-5 text-[var(--color-text-primary)]" />
          </div>
        ) : null}
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black tracking-tight text-[var(--color-text-primary)] leading-tight">{title}</h2>
          {subtitle ? <div className="mt-0.5 text-xs sm:text-sm font-bold text-[var(--color-text-muted)] leading-snug">{subtitle}</div> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end">{actions}</div> : null}
      {children}
    </div>
  )
}
