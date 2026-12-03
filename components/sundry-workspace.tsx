"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { TariffCalculator } from "@/components/tariff-calculator";
import { DefectiveMeterCalculator } from "@/components/defective-meter-calculator";
import type { SundryType } from "@/lib/history";

const TYPE_NOTES: Record<SundryType, string> = {
  normal:
    "Normal billing uses the billing period and total consumption you enter. Use this for a straightforward sundry estimate.",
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
                  setSundryType(event.target.value as SundryType)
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

      {sundryType === "normal" ? (
        <TariffCalculator />
      ) : (
        <DefectiveMeterCalculator
          key={sundryType}
          sundryType={sundryType}
        />
      )}
    </>
  );
}
