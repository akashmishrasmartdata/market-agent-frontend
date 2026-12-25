import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./ui";

/** Briefly tints its content green or red when `value` goes up or down: a live price that has just traded. */
export function Flash({ value, children, className }: { value?: number; children: ReactNode; className?: string }) {
  const prev = useRef(value);
  const [flash, setFlash] = useState<{ dir: "up" | "down"; n: number } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = value;
    if (value === undefined || before === undefined || value === before) return;
    const dir = value > before ? "up" : "down";
    setFlash((f) => ({ dir, n: (f?.n || 0) + 1 }));
  }, [value]);
  // A new key restarts the animation on every change.
  return (
    <span key={flash?.n || 0} className={cx("-mx-1 rounded px-1", flash && `flash-${flash.dir}`, className)}>
      {children}
    </span>
  );
}
