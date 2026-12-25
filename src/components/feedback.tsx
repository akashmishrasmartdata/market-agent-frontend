import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Button, cx } from "./ui";

// Toasts (say what went wrong and what to do) and an in-page confirm dialog (never the browser's own popups).

type Toast = { id: number; kind: "ok" | "error" | "info"; text: string };

type ConfirmOptions = { title: string; body?: ReactNode; confirmLabel?: string; danger?: boolean };

type Ctx = {
  toast: (text: string, kind?: Toast["kind"]) => void;
  confirm: (o: ConfirmOptions) => Promise<boolean>;
};

const FeedbackCtx = createContext<Ctx | null>(null);

export function useFeedback(): Ctx {
  const c = useContext(FeedbackCtx);
  if (!c) throw new Error("FeedbackProvider is missing");
  return c;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const next = useRef(1);

  const toast = useCallback((text: string, kind: Toast["kind"] = "info") => {
    const id = next.current++;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 9000 : 4500);
  }, []);

  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve })), []);

  const close = (v: boolean) => {
    dialog?.resolve(v);
    setDialog(null);
  };

  return (
    <FeedbackCtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(420px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-sm text-ink shadow-lg">
            {t.kind === "ok" ? (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-up" aria-hidden />
            ) : t.kind === "error" ? (
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />
            ) : (
              <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            )}
            <div className="min-w-0 flex-1">{t.text}</div>
            <button aria-label="Close" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} className="text-ink-3 hover:text-ink">
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
      {dialog && <ConfirmDialog {...dialog} onClose={close} />}
    </FeedbackCtx.Provider>
  );
}

function ConfirmDialog({ title, body, confirmLabel = "Confirm", danger, onClose }: ConfirmOptions & { onClose: (v: boolean) => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  // Focus the button once, when the dialog opens: a toast re-rendering the provider must not pull the focus out of a
  // text box in the body (a typed space would then press the button).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    ok.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xl">
        <h2 id="confirm-title" className="text-base font-semibold text-ink">
          {title}
        </h2>
        {body && <div className="mt-2 text-sm text-ink-2">{body}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => onClose(false)}>
            Cancel
          </Button>
          <button
            ref={ok}
            onClick={() => onClose(true)}
            className={cx(
              "inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-medium",
              danger ? "bg-[var(--status-critical)] text-white hover:opacity-90" : "bg-accent text-accent-ink hover:opacity-90",
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
