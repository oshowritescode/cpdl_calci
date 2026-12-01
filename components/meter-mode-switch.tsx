"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calculator, Check, CircleAlert } from "lucide-react";

const modes = [
  {
    href: "/to-be-charged",
    label: "Regular meter",
    note: "Prepare a normal sundry bill estimate.",
    icon: Calculator,
  },
  {
    href: "/defective-meter",
    label: "Defective meter",
    note: "Stuck, stopped or burnt — JERC 7.12 assessment.",
    icon: CircleAlert,
  },
] as const;

export function MeterModeSwitch() {
  const pathname = usePathname();

  return (
    <nav className="meter-mode-switch" aria-label="Meter condition">
      <span className="meter-mode-kicker">Meter condition</span>

      <div className="meter-mode-options">
        {modes.map((mode) => {
          const Icon = mode.icon;
          const active = pathname === mode.href;

          return (
            <Link
              key={mode.href}
              className={`meter-mode-option${active ? " is-active" : ""}`}
              href={mode.href}
              aria-current={active ? "page" : undefined}
            >
              <Icon
                className="meter-mode-icon"
                size={16}
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="meter-mode-copy">
                <span className="meter-mode-label">{mode.label}</span>
                <span className="meter-mode-note">{mode.note}</span>
              </span>
              {active ? (
                <Check
                  className="meter-mode-check"
                  size={15}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
