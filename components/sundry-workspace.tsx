"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { DefectiveMeterCalculator } from "@/components/defective-meter-calculator";
import type { SundryType } from "@/lib/history";

const SUNDRY_TYPE_KEY = "cpdl-sundry-type-v1";

function readStoredSundryType(): SundryType | null {
  if (typeof window === "undefined") return null;

  try {
    const value = window.localStorage.getItem(SUNDRY_TYPE_KEY);
    return value === "normal" || value === "enforcement" || value === "revision"
      ? value
      : null;
  } catch {
    return null;
  }
}

function writeStoredSundryType(type: SundryType): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(SUNDRY_TYPE_KEY, type);
  } catch {
    // Sundry type persistence is best effort.
  }
}

const TYPE_NOTES: Record<SundryType, string> = {
  normal:
    "Normal bills the base-period assessment directly, with no enforcement uplift or manual revision.",
  enforcement:
    "Enforcement bills the defective-period assessment plus the percentage you enter, with the base-period readings shown in full.",
  revision:
    "Revision bills the final units you enter after assessing the defective period, with the base-period readings shown in full.",
};

interface SundryWorkspaceProps {
  defaultSundryType?: SundryType;
}

export function SundryWorkspace({
  defaultSundryType = "normal",
}: SundryWorkspaceProps) {
  const [sundryType, setSundryType] = useState<SundryType>(defaultSundryType);

  useEffect(() => {
    const stored = readStoredSundryType();
    if (stored && stored !== sundryType) setSundryType(stored);
    // Restore only on mount; later changes are handled by the selector.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSundryTypeChange(next: SundryType) {
    setSundryType(next);
    writeStoredSundryType(next);
  }

  function handleResetCase() {
    setSundryType(defaultSundryType);
    writeStoredSundryType(defaultSundryType);
  }

  return (
    <>
      <section className="card sundry-mode-card">
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">00</span>
            <div>
              <h2>Sundry type</h2>
              <p className="card-sub">
                Choose Normal, Enforcement or Revision for this case.
              </p>
            </div>
          </div>
        </div>

        <div className="card-body sundry-mode-body">
          <div className="field">
            <label className="field-label" htmlFor="sundry-type">
              Sundry type
            </label>
            <div className="select-wrap">
              <select
                id="sundry-type"
                className="control"
                value={sundryType}
                onChange={(event) =>
                  handleSundryTypeChange(event.target.value as SundryType)
                }
              >
                <option value="normal">Normal</option>
                <option value="enforcement">Enforcement</option>
                <option value="revision">Revision</option>
              </select>
              <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
            </div>
          </div>
          <p className="sundry-mode-note">{TYPE_NOTES[sundryType]}</p>
        </div>
      </section>

      <DefectiveMeterCalculator
        key={sundryType}
        sundryType={sundryType}
        onResetCase={handleResetCase}
      />
    </>
  );
}
