import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { ConsumerDetailsCard } from "@/components/consumer-details";
import { SundryWorkspace } from "@/components/sundry-workspace";

export const metadata: Metadata = {
  title: "To be charged",
  description:
    "Prepare a sundry estimate for normal, enforcement or revision billing, with full tariff and defective-period details.",
};

export default function ToBeChargedPage() {
  return (
    <div className="container page-shell">
      <PageHeader
        section="Sundry billing · 01"
        title="To be charged"
        description="Choose Normal for a straightforward consumption estimate, or Enforcement and Revision to assess a defective meter with base-period readings and bill the result."
        facts={[
          { label: "Sundry types", value: "Normal · Enforcement · Revision" },
          { label: "Amounts", value: "INR (₹)" },
        ]}
      />
      <div className="workspace-stack">
        <ConsumerDetailsCard />
        <SundryWorkspace defaultSundryType="normal" />
      </div>
    </div>
  );
}
