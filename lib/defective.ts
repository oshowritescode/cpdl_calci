import { FIXED_CHARGE_MONTH, billingDays } from "@/lib/tariff";

/**
 * JERC (Electricity Supply Code) Regulations, 2018 — clause 7.12.
 *
 * A defective, stuck, stopped or burnt meter is assessed from correctly
 * metered periods. For every period the per-day consumption is
 *
 *   (to reading − from reading) ÷ number of days
 *
 * and the highest per-day rate is applied to the defective period. Charges
 * are limited to three billing cycles.
 */
export const MAX_DEFECTIVE_CYCLES = 3;
export const MAX_DEFECTIVE_DAYS = Math.floor(
  MAX_DEFECTIVE_CYCLES * FIXED_CHARGE_MONTH,
);
export const MAX_READING_ROWS = 8;

export interface ReadingRow {
  id: string;
  from: string;
  to: string;
  fromReading: string;
  toReading: string;
}

export type ReadingRowState = "empty" | "invalid" | "valid";

export interface ReadingRowResult {
  rowId: string;
  state: ReadingRowState;
  days: number | null;
  units: number | null;
  perDay: number | null;
  message: string | null;
}

export interface DefectiveAssessment {
  rows: ReadingRowResult[];
  selectedIndex: number;
  selectedRowId: string;
  perDayUnits: number;
  defectiveDays: number;
  chargeableDays: number;
  capped: boolean;
  assessedUnits: number;
}

function parseReading(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function rowResult(
  rowId: string,
  state: ReadingRowState,
  message: string | null,
  values: Partial<Pick<ReadingRowResult, "days" | "units" | "perDay">> = {},
): ReadingRowResult {
  return {
    rowId,
    state,
    days: values.days ?? null,
    units: values.units ?? null,
    perDay: values.perDay ?? null,
    message,
  };
}

export function computeReadingRow(row: ReadingRow): ReadingRowResult {
  const allEmpty =
    row.from === "" &&
    row.to === "" &&
    row.fromReading.trim() === "" &&
    row.toReading.trim() === "";

  if (allEmpty) {
    return rowResult(row.id, "empty", null);
  }

  if (!row.from || !row.to) {
    return rowResult(row.id, "invalid", "Select both the from and to dates.");
  }

  const fromReading = parseReading(row.fromReading);
  const toReading = parseReading(row.toReading);

  if (fromReading === null || toReading === null) {
    return rowResult(row.id, "invalid", "Enter both meter readings.");
  }

  if (fromReading < 0 || toReading < 0) {
    return rowResult(row.id, "invalid", "Readings must be zero or more.");
  }

  const days = billingDays(row.from, row.to);

  if (days === null) {
    return rowResult(row.id, "invalid", "Enter valid reading dates.");
  }

  if (days <= 0) {
    return rowResult(
      row.id,
      "invalid",
      "The to date must be after the from date.",
    );
  }

  if (toReading < fromReading) {
    return rowResult(
      row.id,
      "invalid",
      "The to reading must not be less than the from reading.",
    );
  }

  const units = toReading - fromReading;

  return rowResult(row.id, "valid", null, {
    days,
    units,
    perDay: units / days,
  });
}

export function highestReadingRow(
  results: ReadingRowResult[],
): ReadingRowResult | null {
  let best: ReadingRowResult | null = null;

  for (const result of results) {
    if (result.state !== "valid" || result.perDay === null) continue;

    if (best === null || (best.perDay ?? 0) < result.perDay) {
      best = result;
    }
  }

  return best;
}

export function chargeableDays(days: number): number {
  if (!Number.isFinite(days) || days <= 0) return 0;
  return Math.min(days, MAX_DEFECTIVE_DAYS);
}

export function assessDefectiveConsumption(
  rows: ReadingRow[],
  defectiveDays: number,
): DefectiveAssessment | null {
  if (!Number.isFinite(defectiveDays) || defectiveDays <= 0) return null;

  const results = rows.map(computeReadingRow);
  const selected = highestReadingRow(results);

  if (selected === null || selected.perDay === null) return null;

  const selectedIndex = results.findIndex(
    (result) => result.rowId === selected.rowId,
  );
  const chargeable = chargeableDays(defectiveDays);
  const assessedUnits = Math.round(selected.perDay * chargeable * 100) / 100;

  return {
    rows: results,
    selectedIndex,
    selectedRowId: selected.rowId,
    perDayUnits: selected.perDay,
    defectiveDays,
    chargeableDays: chargeable,
    capped: defectiveDays > chargeable,
    assessedUnits,
  };
}
