import { Calculator } from "lucide-react";
import { formatCurrency, formatDate, formatQuantity } from "@/lib/format";
import type { BillResult, BillSegment } from "@/lib/tariff";

function segmentNote(segment: BillSegment): string {
  if (segment.fixedBasis === "connection") {
    return segment.fixedLoadLabel;
  }

  return `${segment.fixedLoadLabel} · ${formatQuantity(segment.fixedLoad)} ${segment.fixedBasis}`;
}

interface BillBreakupProps {
  estimate: BillResult | null;
}

export function BillBreakup({ estimate }: BillBreakupProps) {
  const hasEstimate = estimate !== null;

  return (
    <section className="card breakup-card">
      <div className="card-head">
        <div className="card-heading">
          <span className="card-index">02</span>
          <div>
            <h2>Energy charge breakup</h2>
          </div>
        </div>
        {estimate ? (
          <span className="card-tag">
            {estimate.category} · {estimate.unit} · {estimate.segments.length}{" "}
            {estimate.segments.length === 1 ? "period" : "periods"}
          </span>
        ) : null}
      </div>

      {estimate ? (
        <>
          <div className="period-cards">
            {estimate.segments.map((segment) => (
              <article
                className="period-card"
                key={`${segment.period}-${segment.from}`}
              >
                <div className="period-card-head">
                  <h3>{segment.label}</h3>
                  <span>
                    {formatDate(segment.from)} – {formatDate(segment.to)}
                  </span>
                </div>
                <p className="period-card-meta">
                  {segment.days} billing days ·{" "}
                  {formatQuantity(segment.units)} {estimate.unit} allocated
                </p>
                <div className="table-wrap">
                  <table className="data-table period-table">
                    <thead>
                      <tr>
                        <th scope="col">Slab</th>
                        <th scope="col" className="num">
                          Units
                        </th>
                        <th scope="col" className="num">
                          Rate
                        </th>
                        <th scope="col" className="num">
                          Energy
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {segment.rows.map((row, index) => (
                        <tr key={`${row.label}-${index}`}>
                          <td>{row.label}</td>
                          <td className="num">{formatQuantity(row.units)}</td>
                          <td className="num">{formatCurrency(row.rate)}</td>
                          <td className="num amount">
                            {formatCurrency(row.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={3}>Energy subtotal</td>
                        <td className="num">{formatCurrency(segment.energy)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <p className="period-card-basis">
                  <strong>Fixed-charge basis:</strong> {segmentNote(segment)} ·{" "}
                  {formatCurrency(segment.fixedRate)} /{" "}
                  {segment.fixedBasis === "connection"
                    ? "connection"
                    : segment.fixedBasis}{" "}
                  / month
                </p>
                <div className="period-card-totals">
                  <span>
                    Fixed charges <b>{formatCurrency(segment.fixed)}</b>
                  </span>
                  <span>
                    ED ({formatCurrency(segment.edRate)} / {estimate.unit}){" "}
                    <b>{formatCurrency(segment.ed)}</b>
                  </span>
                  <span>
                    Energy + fixed{" "}
                    <b>{formatCurrency(segment.energy + segment.fixed)}</b>
                  </span>
                </div>
              </article>
            ))}
          </div>

          <div className="table-wrap">
            <table className="data-table slab-table">
              <thead>
                <tr>
                  <th scope="col">Tariff period · consumption slab</th>
                  <th scope="col" className="num">
                    Units
                  </th>
                  <th scope="col" className="num">
                    Rate (₹ / unit)
                  </th>
                  <th scope="col" className="num">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {estimate.rows.map((row, index) => (
                  <tr key={`${row.label}-${index}`}>
                    <td>{row.label}</td>
                    <td className="num">{formatQuantity(row.units)}</td>
                    <td className="num">{formatCurrency(row.rate)}</td>
                    <td className="num amount">{formatCurrency(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Total energy charges</td>
                  <td className="num">{formatCurrency(estimate.energy)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <Calculator size={18} strokeWidth={1.8} aria-hidden="true" />
          </div>
          <p className="empty-title">No breakup available</p>
        </div>
      )}
    </section>
  );
}
