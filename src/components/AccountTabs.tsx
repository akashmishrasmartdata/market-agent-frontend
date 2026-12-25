// The two pages of the real Upstox account, as tabs at the top of each: the account itself and the earlier trades' P&L.

import { ChartColumn, Landmark } from "lucide-react";
import { NavLink } from "react-router-dom";
import { cx } from "./ui";

const TABS = [
  { to: "/account", label: "Account", icon: Landmark },
  { to: "/account/trades", label: "Trades & P&L", icon: ChartColumn },
];

export function AccountTabs() {
  return (
    <nav aria-label="Upstox account pages" className="flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end
          className={({ isActive }) =>
            cx(
              "-mb-px inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              isActive ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink",
            )
          }
        >
          <t.icon className="size-4" aria-hidden />
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
