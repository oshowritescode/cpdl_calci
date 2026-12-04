import { billingDays } from "@/lib/tariff";

/**
 * JERC (Electricity Supply Code) Regulations, 2018 — clause 7.12.
 *
 * A defective, stuck, stopped or burnt meter is assessed from correctly
 * metered periods. For every period the per-day consumption is
 *
 *   (to reading − from reading) ÷ number of days
 *
 * and the highest per-day rate is applied to every day of the defective
 * period, however long it is.
 */
export const MAX_READING_ROWS = 8;

export function readingPeriodLabel(index: number): string {
  if (index === 0) return "Corresponding base period";
  if (index === 1) return "Preceding base period";
  return `Additional base period ${index + 1}`;
}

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

export function computeReadingRow(
  row: ReadingRow,
  multiplyingFactor = 1,
): ReadingRowResult {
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

  const units = (toReading - fromReading) * multiplyingFactor;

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

export function assessDefectiveConsumption(
  rows: ReadingRow[],
  defectiveDays: number,
  multiplyingFactor = 1,
): DefectiveAssessment | null {
  if (!Number.isFinite(defectiveDays) || defectiveDays <= 0) return null;

  const results = rows.map((row) => computeReadingRow(row, multiplyingFactor));
  const selected = highestReadingRow(results);

  if (selected === null || selected.perDay === null) return null;

  const selectedIndex = results.findIndex(
    (result) => result.rowId === selected.rowId,
  );
  const assessedUnits = Math.round(selected.perDay * defectiveDays * 100) / 100;

  return {
    rows: results,
    selectedIndex,
    selectedRowId: selected.rowId,
    perDayUnits: selected.perDay,
    defectiveDays,
    assessedUnits,
  };
}
