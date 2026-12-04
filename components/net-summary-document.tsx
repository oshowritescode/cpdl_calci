import Link from "next/link";
import type { ConsumerDetails } from "@/lib/consumer";
import type { HistoryEntry } from "@/lib/history";
import {
  isBlankLedgerEntry,
  numericValue,
  type LedgerEntry,
} from "@/lib/ledger";
import { buildNetSummary, NET_ROWS } from "@/lib/net";
import {
  amountInWords,
  formatCurrency,
  formatDate,
  formatFullDate,
  formatNetAmount,
  formatNetAmountWithDirection,
  formatQuantity,
} from "@/lib/format";
import { getSubtypeLabel } from "@/lib/tariff";

function valueOrDash(value: string): string {
  const trimmed = value.trim();
  return trimmed === "" ? "—" : trimmed;
}

function formatMoneyValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed === "") return "—";

  const numeric = Number(trimmed.replace(/,/g, ""));
  return Number.isFinite(numeric) ? formatCurrency(numeric) : `₹${trimmed}`;
}

function sundryTypeLabel(
  type: "normal" | "enforcement" | "revision" | undefined,
  percent: number | undefined,
): string {
  if (type === "enforcement") {
    return `Enforcement (+${formatQuantity(percent ?? 0)}%)`;
  }

  if (type === "revision") return "Revision (manual units)";

  return "Normal";
}

export function displayConsumer(
  consumer: ConsumerDetails,
  latest: HistoryEntry | null,
) {
  const load =
    consumer.load.trim() !== ""
      ? consumer.load.trim()
      : latest
        ? formatQuantity(latest.load)
        : "—";

  return {
    name: valueOrDash(consumer.name),
    caNumber: valueOrDash(consumer.caNumber),
    address: valueOrDash(consumer.address),
    load,
    division: valueOrDash(consumer.division),
    subDivision: valueOrDash(consumer.subDivision),
    currentBalance: valueOrDash(consumer.currentBalance),
    netPayable: valueOrDash(consumer.netPayable),
    premisesType: valueOrDash(consumer.premisesType),
    rateCategory: valueOrDash(consumer.rateCategory),
    meterNumber: valueOrDash(consumer.meterNumber),
    description: valueOrDash(consumer.description),
  };
}

interface NetSummaryDocumentProps {
  latest: HistoryEntry | null;
  ledger: LedgerEntry[];
  consumer: ConsumerDetails;
  generatedOn: string;
  id?: string;
}

export function NetSummaryDocument({
  latest,
  ledger,
  consumer,
  generatedOn,
  id,
}: NetSummaryDocumentProps) {
  const visibleLedger = ledger.filter((entry) => !isBlankLedgerEntry(entry));
  const net = buildNetSummary(latest, visibleLedger);
  const details = displayConsumer(consumer, latest);
  const selectedDefectiveRow =
    latest?.defective?.rows.find((row) => row.selected) ?? null;
  const sundryType = latest?.defective?.sundryType ?? "normal";
  const isNormalBasePeriod = sundryType === "normal";
  const baseDefectiveUnits = latest?.defective?.assessedUnits ?? 0;
  const billedDefectiveUnits =
    latest?.defective?.billedUnits ?? baseDefectiveUnits;
  const defectiveMf = latest?.defective?.mf ?? 1;
  const hasDefectiveMf =
    latest?.defective?.mf !== undefined && defectiveMf !== 1;
  const revisionBaseUnits =
    defectiveMf > 0 ? billedDefectiveUnits / defectiveMf : billedDefectiveUnits;

  return (
    <section className="card net-card" id={id}>
      <div className="net-hero">
        <div>
          <p className="net-brand">CPDL · Consumer bill summary</p>
          <h2>Chandigarh Power Distribution Limited</h2>
          <p className="net-sub">Net amount = To be charged − Already charged</p>
          {latest ? (
            <p className="net-case">
              Sundry type:{" "}
              <strong>
                {sundryTypeLabel(
                  sundryType,
                  latest.defective?.enforcementPercent,
                )}
              </strong>
            </p>
          ) : null}
        </div>
        <div className="net-generated">
          <span>Generated</span>
          <strong>{generatedOn}</strong>
        </div>
      </div>

      <div className="net-body">
        <section className="net-section">
          <h3>Consumer credentials</h3>
          <table className="data-table net-credentials">
            <tbody>
              <tr>
                <th scope="row">Consumer name</th>
                <td>{details.name}</td>
                <th scope="row">CA number</th>
                <td>{details.caNumber}</td>
              </tr>
              <tr>
                <th scope="row">Meter number</th>
                <td>{details.meterNumber}</td>
                <th scope="row">Rate category</th>
                <td>{details.rateCategory}</td>
              </tr>
              <tr>
                <th scope="row">Premises type</th>
                <td>{details.premisesType}</td>
                <th scope="row">Contract Demand</th>
                <td>{details.load}</td>
              </tr>
              <tr>
                <th scope="row">Address</th>
                <td colSpan={3}>{details.address}</td>
              </tr>
              <tr>
                <th scope="row">Brief description</th>
                <td colSpan={3}>{details.description}</td>
              </tr>
              <tr>
                <th scope="row">Division</th>
                <td>{details.division}</td>
                <th scope="row">Sub division</th>
                <td>{details.subDivision}</td>
              </tr>
              <tr>
                <th scope="row">Current balance as per FPL9</th>
                <td>{formatMoneyValue(details.currentBalance)}</td>
                <th scope="row">Net payable after adjustment</th>
                <td>{details.netPayable}</td>
              </tr>
              <tr>
                <th scope="row">Net units</th>
                <td>{formatQuantity(net.net.units)}</td>
                <th scope="row">Net amount</th>
                <td>
                  <strong className="net-credit">
                    {formatNetAmountWithDirection(net.netTotal)}
                  </strong>
                </td>
              </tr>
              <tr>
                <th scope="row">Net amount in words</th>
                <td colSpan={3}>{amountInWords(net.netTotal)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="net-section">
          <div className="net-section-head">
            <h3>Charge-wise net summary</h3>
            <span>Difference between to be charged and already charged</span>
          </div>
          <div className="table-wrap">
            <table className="data-table net-compare net-charges">
              <thead>
                <tr>
                  <th scope="col">Particulars</th>
                  <th scope="col" className="num">
                    To be charged
                  </th>
                  <th scope="col" className="num">
                    Already charged
                  </th>
                  <th scope="col" className="num">
                    Net amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {NET_ROWS.map((row) => (
                  <tr key={row.key}>
                    <td>{row.label}</td>
                    <td className="num">
                      {row.isUnits
                        ? formatQuantity(net.toBe[row.key])
                        : formatCurrency(net.toBe[row.key])}
                    </td>
                    <td className="num">
                      {row.isUnits
                        ? formatQuantity(net.already[row.key])
                        : formatCurrency(net.already[row.key])}
                    </td>
                    <td className="num">
                      {row.isUnits
                        ? formatQuantity(net.net[row.key])
                        : formatNetAmount(net.net[row.key])}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Subtotal</td>
                  <td className="num">{formatCurrency(net.toBeTotal)}</td>
                  <td className="num">{formatCurrency(net.alreadyTotal)}</td>
                  <td className="num">{formatNetAmount(net.netTotal)}</td>
                </tr>
                <tr className="grand">
                  <td colSpan={3}>Grand total net amount</td>
                  <td className="num">
                    {formatNetAmountWithDirection(net.netTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        <section
          className={`net-section${latest ? " net-to-be-section" : ""}`}
        >
          <h3>1. To be charged — tariff calculation</h3>
          {latest ? (
            <>
              <dl className="net-params">
                <div>
                  <dt>Tariff category</dt>
                  <dd>
                    {latest.category}
                    {latest.subtype && latest.subtype !== "default"
                      ? ` · ${getSubtypeLabel(latest.category, latest.subtype)}`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>Billing period</dt>
                  <dd>
                    {formatDate(latest.from)} – {formatDate(latest.to)}
                  </dd>
                </div>
                <div>
                  <dt>Billing days</dt>
                  <dd>{latest.days}</dd>
                </div>
                <div>
                  <dt>Units</dt>
                  <dd>
                    {formatQuantity(latest.units)} {latest.unit}
                  </dd>
                </div>
                <div>
                  <dt>Contract Demand</dt>
                  <dd>{formatQuantity(latest.load)}</dd>
                </div>
                <div>
                  <dt>Calculated load (85%)</dt>
                  <dd>
                    {formatQuantity(latest.calculatedLoad ?? latest.load * 0.85)}
                  </dd>
                </div>
                <div>
                  <dt>Tariff periods</dt>
                  <dd>{latest.segments?.length ?? 1}</dd>
                </div>
                <div>
                  <dt>Total</dt>
                  <dd>{formatCurrency(latest.total)}</dd>
                </div>
              </dl>

            </>
          ) : (
            <p className="net-empty">
              Calculate a bill on{" "}
              <Link href="/to-be-charged">To be charged</Link> to populate this
              section.
            </p>
          )}
        </section>

        {latest?.defective ? (
          <section className="net-section net-defective-section">
            <h3>
              {isNormalBasePeriod
                ? "2. Base period assessment"
                : "2. Defective period assessment"}
            </h3>
            <dl className="net-params">
              <div>
                <dt>
                  {isNormalBasePeriod ? "Billing period" : "Defective period"}
                </dt>
                <dd>
                  {formatFullDate(latest.from)} – {formatFullDate(latest.to)}
                </dd>
              </div>
              <div>
                <dt>
                  {isNormalBasePeriod ? "Billing days" : "Defective days"}
                </dt>
                <dd>{formatQuantity(latest.defective.defectiveDays)}</dd>
              </div>
              <div>
                <dt>Selected per-day consumption</dt>
                <dd>
                  {formatQuantity(latest.defective.perDayUnits)} {latest.unit}
                  /day
                </dd>
              </div>
              {hasDefectiveMf ? (
                <div>
                  <dt>Multiplying factor (MF)</dt>
                  <dd>{formatQuantity(defectiveMf)}</dd>
                </div>
              ) : null}
              <div>
                <dt>Base assessed units</dt>
                <dd>
                  {formatQuantity(baseDefectiveUnits)} {latest.unit}
                </dd>
              </div>
              <div>
                <dt>Sundry type</dt>
                <dd>
                  {sundryTypeLabel(
                    sundryType,
                    latest.defective.enforcementPercent,
                  )}
                </dd>
              </div>
              <div>
                <dt>Billed units</dt>
                <dd>
                  {formatQuantity(billedDefectiveUnits)} {latest.unit}
                </dd>
              </div>
            </dl>

            <div className="table-wrap">
              <table className="data-table net-compare net-defective">
                <thead>
                  <tr>
                    <th scope="col">Base period</th>
                    <th scope="col">Metered period</th>
                    <th scope="col">Meter readings</th>
                    <th scope="col" className="num">
                      Days
                    </th>
                    <th scope="col" className="num">
                      Units
                    </th>
                    <th scope="col" className="num">
                      Per day
                    </th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {latest.defective.rows.map((row, index) => (
                    <tr key={`${row.label}-${index}`}>
                      <td>{row.label}</td>
                      <td>
                        {formatFullDate(row.from)} – {formatFullDate(row.to)}
                      </td>
                      <td>
                        {row.fromReading !== undefined &&
                        row.toReading !== undefined
                          ? `${formatQuantity(row.fromReading)} - ${formatQuantity(row.toReading)}`
                          : "—"}
                      </td>
                      <td className="num">{formatQuantity(row.days)}</td>
                      <td className="num">{formatQuantity(row.units)}</td>
                      <td className="num">{formatQuantity(row.perDay)}</td>
                      <td>{row.selected ? "Highest" : "Complete"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="net-calculation">
              <p>
                {formatQuantity(selectedDefectiveRow?.units ?? latest.defective.assessedUnits)}{" "}
                {latest.unit} ÷{" "}
                {formatQuantity(
                  selectedDefectiveRow?.days ?? latest.defective.defectiveDays,
                )}{" "}
                days ={" "}
                <strong>
                  {formatQuantity(latest.defective.perDayUnits)} {latest.unit}
                  /day
                </strong>
              </p>
              <p>
                {formatQuantity(latest.defective.perDayUnits)} {latest.unit}/day ×{" "}
                {formatQuantity(latest.defective.defectiveDays)} days ={" "}
                <strong>
                  {formatQuantity(baseDefectiveUnits)} {latest.unit}
                </strong>
              </p>
              {hasDefectiveMf ? (
                <p>
                  Meter readings × MF {formatQuantity(defectiveMf)} = units
                  shown in the base-period table.
                </p>
              ) : null}
              {sundryType === "enforcement" ? (
                <p>
                  {formatQuantity(baseDefectiveUnits)} {latest.unit} ×{" "}
                  {formatQuantity(
                    100 + (latest.defective.enforcementPercent ?? 0),
                  )}
                  % ={" "}
                  <strong>
                    {formatQuantity(billedDefectiveUnits)} {latest.unit}
                  </strong>
                </p>
              ) : null}
              {sundryType === "revision" ? (
                hasDefectiveMf ? (
                  <p>
                    Revision units {formatQuantity(revisionBaseUnits)}{" "}
                    {latest.unit} × MF {formatQuantity(defectiveMf)} ={" "}
                    <strong>
                      {formatQuantity(billedDefectiveUnits)} {latest.unit}
                    </strong>
                  </p>
                ) : (
                  <p>
                    Revision units entered manually ={" "}
                    <strong>
                      {formatQuantity(billedDefectiveUnits)} {latest.unit}
                    </strong>
                  </p>
                )
              ) : null}
            </div>

            {latest.defective.rows.some(
              (row) =>
                row.fromReading === undefined || row.toReading === undefined,
            ) ? (
              <p className="net-empty">
                Meter readings were not recorded for this older saved
                calculation. Recalculate the defective period to include the
                readings in this assessment.
              </p>
            ) : null}

            <p className="net-empty">
              The highest per-day consumption from the correctly metered
              periods is applied to every day of the{" "}
              {isNormalBasePeriod ? "billing period" : "defective period"}.
            </p>
          </section>
        ) : null}

        <section className="net-section">
          <h3>
            {latest?.defective ? "3" : "2"}. Already charged — entry-wise
            details
          </h3>
          {visibleLedger.length > 0 ? (
            <div className="table-wrap">
              <table className="data-table net-ledger">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">From</th>
                    <th scope="col">To</th>
                    <th scope="col" className="num">
                      Units
                    </th>
                    <th scope="col" className="num">
                      Energy
                    </th>
                    <th scope="col" className="num">
                      Fixed
                    </th>
                    <th scope="col" className="num">
                      MC
                    </th>
                    <th scope="col" className="num">
                      ED
                    </th>
                    <th scope="col" className="num">
                      Solar
                    </th>
                    <th scope="col" className="num">
                      FPPCA
                    </th>
                    <th scope="col" className="num">
                      Others
                    </th>
                    <th scope="col" className="num">
                      Delay payment charges
                    </th>
                    <th scope="col" className="num">
                      Allowance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLedger.map((entry, index) => (
                    <tr key={entry.id}>
                      <td>{index + 1}</td>
                      <td>{entry.from ? formatDate(entry.from) : "—"}</td>
                      <td>{entry.to ? formatDate(entry.to) : "—"}</td>
                      <td className="num">
                        {formatQuantity(numericValue(entry.units))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.energy))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.fixed))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.mc))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.ed))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.solar))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.fppca))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.others))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.late))}
                      </td>
                      <td className="num">
                        {formatCurrency(numericValue(entry.allowance))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="net-empty">
              Add entries on <Link href="/already-charged">Already charged</Link>{" "}
              to populate this section.
            </p>
          )}
        </section>

        <section className="net-section">
          <h3>{latest?.defective ? "4" : "3"}. Net calculation</h3>
          <div className="net-result">
            <div>
              <span>To be charged</span>
              <strong>{formatCurrency(net.toBeTotal)}</strong>
            </div>
            <div>
              <span>Already charged</span>
              <strong>{formatCurrency(net.alreadyTotal)}</strong>
            </div>
            <div className="is-net">
              <span>Net amount</span>
              <strong>{formatNetAmountWithDirection(net.netTotal)}</strong>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
