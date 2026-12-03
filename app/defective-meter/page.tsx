import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ConsumerDetailsCard } from "@/components/consumer-details";
import { SundryWorkspace } from "@/components/sundry-workspace";

export const metadata: Metadata = {
  title: "Defective meter",
  description:
    "Assess a defective meter and bill it as enforcement or revision, with base-period readings and full tariff details.",
};

export default function DefectiveMeterPage() {
  return (
    <div className="container page-shell">
      <PageHeader
        section="Sundry billing · 01A"
        title="Defective meter"
        description="Assess consumption from correctly metered base periods, then bill it as Enforcement or Revision. Switch the sundry type to Normal for a straightforward estimate."
        facts={[
          { label: "Assessment", value: "Base-period readings" },
          { label: "Sundry type", value: "Enforcement · Revision" },
        ]}
      />
      <div className="workspace-stack">
        <ConsumerDetailsCard />
        <SundryWorkspace defaultSundryType="enforcement" />
      </div>
    </div>
  );
}
