import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ConsumerDetailsCard } from "@/components/consumer-details";
import { MeterModeSwitch } from "@/components/meter-mode-switch";
import { DefectiveMeterCalculator } from "@/components/defective-meter-calculator";

export const metadata: Metadata = {
  title: "Defective meter",
  description:
    "Assess consumption for a defective, stuck, stopped or burnt meter under JERC clause 7.12 and calculate the assessed bill.",
};

export default function DefectiveMeterPage() {
  return (
    <div className="container page-shell">
      <PageHeader
        section="Sundry billing · 01A"
        title="Defective meter"
        description="Assess units for a defective, stuck, stopped or burnt meter using the higher of the previous-year corresponding month and the preceding three-month average. If neither is available, the last six months of correct meter operation are used. Charges are capped at three billing cycles."
        facts={[
          { label: "Assessment", value: "JERC 7.12" },
          { label: "Maximum", value: "3 cycles" },
        ]}
      />
      <div className="workspace-stack">
        <MeterModeSwitch />
        <ConsumerDetailsCard />
        <DefectiveMeterCalculator />
      </div>
    </div>
  );
}
