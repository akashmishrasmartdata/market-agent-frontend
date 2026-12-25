// Continuous optimisation from measured performance (Backend app/trading/optimize.py): each strategy in use tried with a
// small menu of changes on fresh bars, chosen on the older sessions and checked on the newest, applied as its next
// version (or proposed), its live trades followed and the change undone if they do worse.

import { http } from "./api";
import type { ArmScore, Paired } from "./versus";

const { get, post, put } = http;

export type OptDecision = "passed" | "nothing_better" | "failed_check" | "too_few_sessions" | "error";

export type Assessment = {
  paired: Paired;
  trades: [number, number];
  avg_r: [number | null, number | null];
  net: [number, number];
  ok: boolean;
  why: string;
};

export type OptRun = {
  at: number;
  strategy: string;
  name?: string;
  version?: number;
  trigger?: "schedule" | "manual";
  decision: OptDecision;
  why: string;
  seconds?: number;
  days?: number;
  symbols?: number;
  sessions?: number;
  check_sessions?: number;
  choose_period?: [string, string] | null;
  check_period?: [string, string] | null;
  base?: { choose: ArmScore; check: ArmScore };
  candidates?: { key: string; label: string; choose: Assessment }[];
  chosen?: string | null;
  chosen_label?: string;
  check?: Assessment;
  applied?: { from: number; to: number } | false;
  proposed?: string;
  problems?: string[];
};

export type Applied = {
  at: number;
  from: number;
  to: number;
  change: string;
  label: string;
  how: string;
  expected: { before: number | null; after: number | null };
  state: "waiting" | "kept" | "rolled back" | "undone";
  why: string;
  live?: { trades: number; before_trades: number };
  back_to?: number;
};

export type OptimizerView = {
  /** auto_apply: in effect now; auto_apply_setting: the owner's saved choice; auto_apply_allowed: the server's OPTIMIZER_AUTO_APPLY (off by default). */
  settings: { auto_apply: boolean; every_days: number; days: number; paper_only: boolean; single_strategy?: boolean; auto_apply_setting?: boolean; auto_apply_allowed?: boolean };
  status:
    | { state: "idle" }
    | { state: "running"; strategy: string; name: string; started_at: number; progress: number; step: string; trigger: string }
    | { state: "done"; strategy: string; finished_at: number; decision: OptDecision }
    | { state: "cancelled"; strategy: string; finished_at: number }
    | { state: "failed"; strategy: string; finished_at: number; error: string };
  strategies: { strategy: string; last: OptRun | null; runs: Partial<OptRun>[]; applied: Applied[]; last_run?: number }[];
  in_use: string[];
  names: Record<string, string>;
  versions: Record<string, number>;
  menu: string[];
  rules: { choose_share: number; min_sessions: number; min_trades: number; min_live: number };
};

export const optimizerApi = {
  view: () => get<OptimizerView>("/v1/trading/optimizer"),
  settings: (body: { auto_apply?: boolean; every_days?: number; days?: number }) => put<OptimizerView["settings"]>("/v1/trading/optimizer/settings", body),
  run: (sid: string) => post<OptimizerView["status"]>(`/v1/trading/optimizer/${encodeURIComponent(sid)}/run`, {}),
  apply: (sid: string) => post<unknown>(`/v1/trading/optimizer/${encodeURIComponent(sid)}/apply`, {}),
  undo: (sid: string) => post<unknown>(`/v1/trading/optimizer/${encodeURIComponent(sid)}/undo`, {}),
};
