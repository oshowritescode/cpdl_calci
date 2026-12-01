import { FIXED_CHARGE_MONTH } from "@/lib/tariff";

/**
 * JERC (Electricity Supply Code) Regulations, 2018 — clause 7.12.
 *
 * A defective, stuck, stopped or burnt meter is billed on the higher of:
 *   1. monthly consumption of the corresponding month of the previous year;
 *   2. average monthly consumption of the immediately preceding three months.
 *
 * If neither basis is available, the average consumption of the period the
 * meter worked correctly during the last six months is used. Charges are
 * limited to three billing cycles.
 */
export const MAX_DEFECTIVE_CYCLES = 3;
export const MAX_DEFECTIVE_DAYS = Math.ceil(
  MAX_DEFECTIVE_CYCLES * FIXED_CHARGE_MONTH,
);

export type AssessmentSource =
  | "previous-year"
  | "three-month-average"
  | "six-month-fallback";

export interface DefectiveAssessmentInput {
  previousYear: string;
  precedingThree: string[];
  fallbackSix: string[];
}

export interface AssessmentCandidate {
  source: AssessmentSource;
  label: string;
  monthlyUnits: number | null;
  available: boolean;
  detail: string;
}

export interface DefectiveAssessment {
  previousYear: number | null;
  threeMonthAverage: number | null;
  threeMonthCount: number;
  fallbackAverage: number | null;
  fallbackCount: number;
  monthlyUnits: number;
  source: AssessmentSource;
  basisLabel: string;
  basisDetail: string;
  candidates: AssessmentCandidate[];
  usedFallback: boolean;
}

function parseUnits(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === "") return null;

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function isInvalidConsumptionValue(value: string): boolean {
  if (value.trim() === "") return false;
  const parsed = Number(value);
  return !Number.isFinite(parsed) || parsed < 0;
}

export function chargeableCycles(days: number): number {
  if (!Number.isFinite(days) || days <= 0) return 0;
  return Math.min(days / FIXED_CHARGE_MONTH, MAX_DEFECTIVE_CYCLES);
}

export function assessedUnitsForPeriod(
  monthlyUnits: number,
  days: number,
): number {
  const units = monthlyUnits * chargeableCycles(days);
  return Math.round(units * 100) / 100;
}

export function assessDefectiveConsumption(
  input: DefectiveAssessmentInput,
): DefectiveAssessment | null {
  const previousYear = parseUnits(input.previousYear);

  const threeValues = input.precedingThree.map(parseUnits);
  const threeMonthCount = threeValues.filter(
    (value) => value !== null,
  ).length;
  const threeMonthAverage =
    threeMonthCount === 3
      ? average(threeValues as number[])
      : null;

  const fallbackValues = input.fallbackSix
    .map(parseUnits)
    .filter((value): value is number => value !== null);
  const fallbackAverage = average(fallbackValues);

  let source: AssessmentSource | null = null;
  let monthlyUnits: number | null = null;

  if (previousYear !== null || threeMonthAverage !== null) {
    if (previousYear !== null && threeMonthAverage !== null) {
      if (previousYear >= threeMonthAverage) {
        source = "previous-year";
        monthlyUnits = previousYear;
      } else {
        source = "three-month-average";
        monthlyUnits = threeMonthAverage;
      }
    } else if (previousYear !== null) {
      source = "previous-year";
      monthlyUnits = previousYear;
    } else {
      source = "three-month-average";
      monthlyUnits = threeMonthAverage;
    }
  } else if (fallbackAverage !== null) {
    source = "six-month-fallback";
    monthlyUnits = fallbackAverage;
  }

  if (source === null || monthlyUnits === null) return null;

  const bothPrimaryAvailable =
    previousYear !== null && threeMonthAverage !== null;

  const basisLabel =
    source === "previous-year"
      ? "Corresponding month, previous year"
      : source === "three-month-average"
        ? "Average of preceding three months"
        : "Average of last six correct months";

  const basisDetail =
    source === "six-month-fallback"
      ? "Neither previous-year nor complete three-month data was available. The average of correctly working months in the last six is used."
      : bothPrimaryAvailable
        ? "The higher of the previous-year month and the preceding three-month average is used."
        : source === "previous-year"
          ? "The previous-year corresponding month is available; the three-month average is not complete."
          : "The preceding three-month average is available; the previous-year month is not entered.";

  const candidates: AssessmentCandidate[] = [
    {
      source: "previous-year",
      label: "Corresponding month, previous year",
      monthlyUnits: previousYear,
      available: previousYear !== null,
      detail:
        previousYear !== null
          ? "Same month from the previous year."
          : "Not entered.",
    },
    {
      source: "three-month-average",
      label: "Average of preceding three months",
      monthlyUnits: threeMonthAverage,
      available: threeMonthAverage !== null,
      detail:
        threeMonthAverage !== null
          ? "All three preceding months entered."
          : `${threeMonthCount} of 3 months entered — all three are required.`,
    },
    {
      source: "six-month-fallback",
      label: "Average of last six correct months",
      monthlyUnits: fallbackAverage,
      available: fallbackAverage !== null,
      detail:
        fallbackAverage !== null
          ? `${fallbackValues.length} correctly working month${
              fallbackValues.length === 1 ? "" : "s"
            } entered.`
          : "No correctly working months entered.",
    },
  ];

  return {
    previousYear,
    threeMonthAverage,
    threeMonthCount,
    fallbackAverage,
    fallbackCount: fallbackValues.length,
    monthlyUnits,
    source,
    basisLabel,
    basisDetail,
    candidates,
    usedFallback: source === "six-month-fallback",
  };
}
