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
        description="Enter the defective period and the meter readings for correctly metered periods. The highest per-day consumption is applied to every day of the defective period."
        facts={[
          { label: "Assessment", value: "Per-day readings" },
          { label: "Billing", value: "Full period" },
        ]}
      />
      <div className="workspace-stack">
        <DefectiveMeterCalculator />
      </div>
    </div>
  );
}
