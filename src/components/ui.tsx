import { AlertTriangle, ArrowDownRight, ArrowUpRight, Inbox, Loader2, Minus, RotateCw } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { signed, signedPct } from "../lib/format";

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");

export function Card({ children, className, pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <section className={cx("rounded-xl border border-line bg-surface shadow-[var(--shadow)]", pad && "p-5", className)}>{children}</section>;
}

export function CardHeader({ title, subtitle, right, icon }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && <span className="mt-0.5 text-ink-2">{icon}</span>}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-6 text-ink">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] leading-5 text-ink-2">{subtitle}</p>}
        </div>
      </div>
      {right && <div className="flex max-w-full flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, right }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-ink-2">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

type Tone = "neutral" | "accent" | "up" | "down" | "warn";

const TONES: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2 border-line",
  accent: "bg-accent-soft text-accent border-transparent",
  up: "bg-up-soft text-up border-transparent",
  down: "bg-down-soft text-down border-transparent",
  warn: "bg-warn-soft text-warn border-transparent",
};

export function Badge({ children, tone = "neutral", className, title }: { children: ReactNode; tone?: Tone; className?: string; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; busy?: boolean; icon?: ReactNode };

export function Button({ variant = "secondary", size = "md", busy, icon, children, className, disabled, ...rest }: ButtonProps) {
  const v = {
    primary: "bg-accent text-accent-ink hover:opacity-90 border-transparent",
    secondary: "bg-surface text-ink border-line hover:bg-surface-2",
    ghost: "bg-transparent text-ink-2 border-transparent hover:bg-surface-2 hover:text-ink",
    danger: "bg-surface text-down border-line hover:bg-down-soft",
  }[variant];
  const s = size === "sm" ? "h-8 px-2.5 text-[13px] gap-1.5" : "h-9 px-3.5 text-sm gap-2";
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={cx("inline-flex select-none items-center justify-center whitespace-nowrap rounded-lg border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50", v, s, className)}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange, size = "md", label }: { value: T; options: { value: T; label: ReactNode; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; size?: "sm" | "md"; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-surface-2 p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cx(
            "shrink-0 whitespace-nowrap rounded-md font-medium transition-colors",
            size === "sm" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-[13px]",
            o.value === value ? "bg-surface text-ink shadow-sm ring-1 ring-[var(--ring)]" : "text-ink-2 hover:text-ink",
            o.disabled && "cursor-not-allowed opacity-50 hover:text-ink-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={cx(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
            t.value === value ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Signed change with an arrow; colour follows the sign and never carries it alone. */
export function Delta({ value, pct, className, size = "sm" }: { value?: number | null; pct?: number | null; className?: string; size?: "sm" | "md" }) {
  const x = pct ?? value;
  if (x === null || x === undefined || Number.isNaN(x)) return <span className={cx("text-ink-3", className)}>—</span>;
  const dir = x > 0 ? "up" : x < 0 ? "down" : "flat";
  const Icon = dir === "up" ? ArrowUpRight : dir === "down" ? ArrowDownRight : Minus;
  return (
    <span className={cx("num inline-flex items-center gap-0.5 font-medium", dir === "up" ? "text-up" : dir === "down" ? "text-down" : "text-ink-2", size === "md" ? "text-sm" : "text-[13px]", className)}>
      <Icon className={size === "md" ? "size-4" : "size-3.5"} aria-hidden />
      {value !== undefined && value !== null && <span>{signed(value)}</span>}
      {pct !== undefined && pct !== null && <span>{value !== undefined && value !== null ? `(${signedPct(pct)})` : signedPct(pct)}</span>}
    </span>
  );
}

export function Spinner({ label, className }: { label?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex items-center gap-2 text-sm text-ink-2", className)}>
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function Loading({ label = "Loading…", className }: { label?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex min-h-[120px] items-center justify-center", className)}>
      <Spinner label={label} />
    </div>
  );
}

export function ErrorNote({ message, onRetry, className }: { message: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cx("flex items-start gap-3 rounded-lg border border-transparent bg-down-soft px-4 py-3 text-sm text-ink", className)}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />
      <div className="min-w-0 flex-1">{message}</div>
      {onRetry && (
        <Button size="sm" variant="secondary" icon={<RotateCw className="size-3.5" />} onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Notice({ children, tone = "neutral", icon, className }: { children: ReactNode; tone?: Tone; icon?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex items-start gap-3 rounded-lg border px-4 py-3 text-sm", TONES[tone], tone === "neutral" ? "" : "text-ink", className)}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Empty({ title, children, icon, action }: { title: ReactNode; children?: ReactNode; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex size-10 items-center justify-center rounded-full bg-surface-2 text-ink-2">{icon || <Inbox className="size-5" />}</div>
      <div className="text-sm font-semibold text-ink">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-ink-2">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** label · value · optional delta/caption, the stat-tile contract. */
export function Stat({ label, value, sub, className, title }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string; title?: string }) {
  return (
    <div className={cx("min-w-0", className)} title={title}>
      <div className="truncate text-[13px] text-ink-2">{label}</div>
      <div className="mt-1 truncate text-xl font-semibold text-ink">{value}</div>
      {sub && <div className="mt-0.5 text-[13px] text-ink-2">{sub}</div>}
    </div>
  );
}

/** A labelled value row for detail lists. */
export function Row({ label, children, hint }: { label: ReactNode; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-b-0">
      <div className="min-w-0 text-[13px] text-ink-2">
        {label}
        {hint && <div className="text-xs text-ink-3">{hint}</div>}
      </div>
      <div className="num text-right text-sm font-medium text-ink">{children}</div>
    </div>
  );
}

/** A horizontal meter: the fill shows the value on a 0..1 scale; the track is a lighter step of the same hue. */
export function Meter({ value, tone = "accent", label }: { value: number; tone?: "accent" | "up" | "down" | "warn"; label?: string }) {
  const v = Math.max(0, Math.min(1, value));
  const fill = { accent: "bg-accent", up: "bg-[var(--status-good)]", down: "bg-[var(--status-critical)]", warn: "bg-[var(--status-warning)]" }[tone];
  const track = { accent: "bg-accent-soft", up: "bg-up-soft", down: "bg-down-soft", warn: "bg-warn-soft" }[tone];
  return (
    <div className={cx("h-2 w-full overflow-hidden rounded-full", track)} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-label={label}>
      <div className={cx("h-full rounded-full", fill)} style={{ width: `${v * 100}%` }} />
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">{children}</kbd>;
}

/** Direction of a prediction as a badge with its arrow. */
export function DirectionBadge({ direction, className }: { direction: string; className?: string }) {
  const d = direction.toLowerCase();
  if (d === "bullish")
    return (
      <Badge tone="up" className={className}>
        <ArrowUpRight className="size-3.5" aria-hidden /> Bullish
      </Badge>
    );
  if (d === "bearish")
    return (
      <Badge tone="down" className={className}>
        <ArrowDownRight className="size-3.5" aria-hidden /> Bearish
      </Badge>
    );
  return (
    <Badge tone="neutral" className={className}>
      <Minus className="size-3.5" aria-hidden /> Sideways
    </Badge>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: string }) {
  const tone = confidence === "high" ? "up" : confidence === "medium" ? "accent" : "neutral";
  return <Badge tone={tone}>Confidence: {confidence}</Badge>;
}

export function RiskBadge({ level }: { level?: string | null }) {
  if (!level) return <span className="text-ink-3">—</span>;
  const tone = level === "high" ? "down" : level === "medium" ? "warn" : "up";
  return <Badge tone={tone}>{level[0].toUpperCase() + level.slice(1)} risk</Badge>;
}

/** An on/off switch (a button with aria-pressed: the label says what it switches). */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cx(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        on ? "border-transparent bg-accent" : "border-line bg-surface-2",
      )}
    >
      <span className={cx("inline-block size-3.5 rounded-full bg-white shadow transition-transform", on ? "translate-x-[18px]" : "translate-x-[3px]")} />
    </button>
  );
}

/** A small text field with its label above. */
export function Field({ label, hint, error, children, className }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block min-w-0", className)}>
      <span className="mb-1 block text-xs font-medium text-ink-2">{label}</span>
      {children}
      {error ? <span role="alert" className="mt-1 block text-xs text-down">{error}</span> : hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export const inputClass = "h-9 w-full rounded-lg border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none disabled:opacity-60";
