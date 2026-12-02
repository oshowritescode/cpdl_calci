import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { DefectiveMeterCalculator } from "@/components/defective-meter-calculator";

export const metadata: Metadata = {
  title: "Defective meter",
  description:
    "Assess consumption for a defective, stuck, stopped or burnt meter from meter readings and per-day consumption under JERC clause 7.12.",
};

export default function DefectiveMeterPage() {
  return (
    <div className="container page-shell">
      <PageHeader
        section="Sundry billing · 01A"
        title="Defective meter"
        description="Enter the defective period and the meter readings for correctly metered periods. The highest per-day consumption is applied to the defective period, and charges are capped at 91 days."
        facts={[
          { label: "Assessment", value: "Per-day readings" },
          { label: "Maximum", value: "91 days" },
        ]}
      />
      <div className="workspace-stack">
        <DefectiveMeterCalculator />
      </div>
    </div>
  );
}
