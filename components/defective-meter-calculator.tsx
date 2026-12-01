"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  Calculator,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Copy,
  Info,
  Printer,
  RotateCcw,
} from "lucide-react";
import {
  FIXED_LOAD_FACTOR,
  TARIFFS,
  TARIFF_GROUPS,
  billingDays,
  calculateBill,
  getDefaultSubtype,
  getLoadLabel,
  getLoadUnit,
  getSubtypeLabel,
  getSubtypeOptions,
  getConsumptionUnit,
  type BillResult,
  type TariffKey,
  type TariffSubtype,
} from "@/lib/tariff";
import {
  MAX_DEFECTIVE_CYCLES,
  MAX_DEFECTIVE_DAYS,
  assessedUnitsForPeriod,
  assessDefectiveConsumption,
  chargeableCycles,
  isInvalidConsumptionValue,
  type DefectiveAssessment,
} from "@/lib/defective";
import {
  formatCurrency,
  formatDate,
  formatQuantity,
} from "@/lib/format";
import {
  saveCalculation,
  type SaveCalculationStatus,
} from "@/lib/history";
import {
  CONSUMER_UPDATED_EVENT,
  readConsumer,
} from "@/lib/consumer";

interface FormState {
  previousYear: string;
  threeMonths: string[];
  fallbackMonths: string[];
  from: string;
  to: string;
  category: TariffKey;
  subtype: TariffSubtype;
  load: string;
  fppcaPercent: string;
}

interface FormErrors {
  dates?: string;
  assessment?: string;
  load?: string;
  fppcaPercent?: string;
}

type ScalarField =
  | "previousYear"
  | "from"
  | "to"
  | "load"
  | "fppcaPercent";

interface Estimate extends BillResult {
  units: number;
  load: number;
  cycles: number;
  assessment: DefectiveAssessment;
}

type StatusTone = "idle" | "success" | "error";
type CopyState = "idle" | "copied" | "error";

interface StatusState {
  tone: StatusTone;
  message: string;
}

const INITIAL_FORM: FormState = {
  previousYear: "",
  threeMonths: ["", "", ""],
  fallbackMonths: ["", "", "", "", "", ""],
  from: "",
  to: "",
  category: "LTDS-II",
  subtype: getDefaultSubtype("LTDS-II"),
  load: "5",
  fppcaPercent: "0",
};

const INITIAL_STATUS: StatusState = {
  tone: "idle",
  message:
    "Enter the available consumption history and the defective billing period, then calculate the assessed bill.",
};

const THREE_MONTH_LABELS = ["3 months ago", "2 months ago", "Last month"];
const FALLBACK_LABELS = [
  "Month 1 (oldest)",
  "Month 2",
  "Month 3",
  "Month 4",
  "Month 5",
  "Month 6 (latest)",
];

function parseAmount(value: string): number {
  return value.trim() === "" ? 0 : Number(value);
}

function buildReport(
  estimate: Estimate,
  dates: { from: string; to: string },
  fppcaPercent: number,
): string {
  const config = TARIFFS[estimate.category];
  const fixedUnit =
    config.fixedBasis === "connection" ? "connection" : config.fixedBasis;
  const assessment = estimate.assessment;
  const lines = [
    "CPDL — DEFECTIVE METER ASSESSMENT",
    "Rule: JERC Electricity Supply Code Regulations, 2018 — clause 7.12",
    `Billing period: ${dates.from} to ${dates.to}`,
    `Billing days: ${estimate.days}`,
    `Chargeable cycles (maximum ${MAX_DEFECTIVE_CYCLES}): ${formatQuantity(estimate.cycles)}`,
    "",
    "ASSESSMENT",
    `Previous-year corresponding month: ${
      assessment.previousYear === null
        ? "Not available"
        : `${formatQuantity(assessment.previousYear)} ${estimate.unit}`
    }`,
    `Preceding three-month average: ${
      assessment.threeMonthAverage === null
        ? "Not available"
        : `${formatQuantity(assessment.threeMonthAverage)} ${estimate.unit}`
    }`,
    `Last six correct-month average: ${
      assessment.fallbackAverage === null
        ? "Not available"
        : `${formatQuantity(assessment.fallbackAverage)} ${estimate.unit}`
    }`,
    `Selected basis: ${assessment.basisLabel}`,
    `Assessed monthly consumption: ${formatQuantity(assessment.monthlyUnits)} ${estimate.unit}`,
    `Assessed consumption for the period: ${formatQuantity(estimate.units)} ${estimate.unit}`,
    "",
    `Category: ${estimate.category}`,
    `Tariff subtype: ${getSubtypeLabel(estimate.category, estimate.subtype)}`,
    `${getLoadLabel(config)}: ${formatQuantity(estimate.load)} ${getLoadUnit(config)}`,
    `Calculated load (${FIXED_LOAD_FACTOR * 100}%): ${formatQuantity(estimate.calculatedLoad)} ${getLoadUnit(config)}`,
    "",
    "ENERGY CHARGES",
    ...estimate.rows.map(
      (row) =>
        `${row.label}: ${formatQuantity(row.units)} × ${formatCurrency(row.rate)} = ${formatCurrency(row.amount)}`,
    ),
    `Energy charges: ${formatCurrency(estimate.energy)}`,
    "",
    "OTHER CHARGES",
    `Electricity duty: ${formatCurrency(estimate.ed)}`,
    `MC tax: ${formatCurrency(estimate.mc)}`,
    `Fixed charges (${formatCurrency(config.fixed)} / ${fixedUnit} / month): ${formatCurrency(estimate.fixed)}`,
    `FPPCA (${formatQuantity(fppcaPercent)}% of energy + fixed charges): ${formatCurrency(estimate.fppca)}`,
    "",
    `APPROXIMATE TOTAL: ${formatCurrency(estimate.total)}`,
    "",
    "JERC 7.12 limits defective-meter charges to three billing cycles. The Licensee must replace the meter within this period; no bill can be raised beyond three months.",
    "Estimate only. Verify the applicable tariff order and SOP before official billing.",
  ];

  return lines.join("\n");
}

export function DefectiveMeterCalculator() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [status, setStatus] = useState<StatusState>(INITIAL_STATUS);
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const [historyStatus, setHistoryStatus] =
    useState<SaveCalculationStatus | null>(null);

  const reportRef = useRef("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<FormState>(INITIAL_FORM);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    const { load } = readConsumer();

    if (load.trim() !== "") {
      const nextForm = { ...formRef.current, load };
      formRef.current = nextForm;
      setForm(nextForm);
    }

    function syncConsumerLoad() {
      const consumer = readConsumer();
      if (consumer.load.trim() === "") return;
      if (formRef.current.load === consumer.load) return;

      const nextForm = { ...formRef.current, load: consumer.load };
      formRef.current = nextForm;
      setForm(nextForm);
      clearCalculatedState();
    }

    window.addEventListener(CONSUMER_UPDATED_EVENT, syncConsumerLoad);

    return () => {
      window.removeEventListener(CONSUMER_UPDATED_EVENT, syncConsumerLoad);
    };
  }, []);

  const config = TARIFFS[form.category];
  const unit = getConsumptionUnit(config);
  const loadUnit = getLoadUnit(config);
  const loadLabel = getLoadLabel(config);
  const subtypeOptions = getSubtypeOptions(form.category);
  const liveDays = billingDays(form.from, form.to);
  const liveCycles =
    liveDays !== null && liveDays > 0 ? chargeableCycles(liveDays) : null;
  const liveLoad = form.load.trim() === "" ? null : parseAmount(form.load);
  const visibleCalculatedLoad =
    liveLoad !== null && Number.isFinite(liveLoad) && liveLoad >= 0
      ? liveLoad * FIXED_LOAD_FACTOR
      : null;

  const liveAssessment = useMemo(
    () =>
      assessDefectiveConsumption({
        previousYear: form.previousYear,
        precedingThree: form.threeMonths,
        fallbackSix: form.fallbackMonths,
      }),
    [form.previousYear, form.threeMonths, form.fallbackMonths],
  );

  const liveUnits =
    liveAssessment !== null && liveDays !== null && liveDays > 0
      ? assessedUnitsForPeriod(liveAssessment.monthlyUnits, liveDays)
      : null;

  function clearCopyTimer() {
    if (copyTimer.current) {
      clearTimeout(copyTimer.current);
      copyTimer.current = null;
    }
  }

  function markCopyState(next: CopyState) {
    clearCopyTimer();
    setCopyState(next);

    if (next !== "idle") {
      copyTimer.current = setTimeout(() => setCopyState("idle"), 1800);
    }
  }

  function clearCalculatedState() {
    setEstimate(null);
    setErrors({});
    setStatus(INITIAL_STATUS);
    setCopyState("idle");
    setHistoryStatus(null);
    reportRef.current = "";
    clearCopyTimer();
  }

  function updateField(field: ScalarField, value: string) {
    setForm({ ...form, [field]: value });
    clearCalculatedState();
  }

  function updateThreeMonth(index: number, value: string) {
    const nextMonths = [...form.threeMonths];
    nextMonths[index] = value;
    setForm({ ...form, threeMonths: nextMonths });
    clearCalculatedState();
  }

  function updateFallbackMonth(index: number, value: string) {
    const nextMonths = [...form.fallbackMonths];
    nextMonths[index] = value;
    setForm({ ...form, fallbackMonths: nextMonths });
    clearCalculatedState();
  }

  function handleCategoryChange(category: TariffKey) {
    setForm({
      ...form,
      category,
      subtype: getDefaultSubtype(category),
    });
    clearCalculatedState();
  }

  function handleSubtypeChange(subtype: TariffSubtype) {
    setForm({ ...form, subtype });
    clearCalculatedState();
  }

  function handleReset() {
    setForm(INITIAL_FORM);
    clearCalculatedState();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    const days = billingDays(form.from, form.to);
    const load = parseAmount(form.load);
    const fppcaPercent = parseAmount(form.fppcaPercent);

    if (!form.from || !form.to) {
      nextErrors.dates = "Select both the from and to dates.";
    } else if (days === null) {
      nextErrors.dates = "Enter valid billing dates.";
    } else if (days <= 0) {
      nextErrors.dates = "The to date must be after the from date.";
    } else if (days > MAX_DEFECTIVE_DAYS) {
      nextErrors.dates = `JERC 7.12 limits defective-meter billing to ${MAX_DEFECTIVE_CYCLES} billing cycles (about ${MAX_DEFECTIVE_DAYS} days). Shorten the period.`;
    }

    const invalidAssessmentField = [
      form.previousYear,
      ...form.threeMonths,
      ...form.fallbackMonths,
    ].some(isInvalidConsumptionValue);

    if (invalidAssessmentField) {
      nextErrors.assessment =
        "Consumption values must be zero or more. Remove any negatives.";
    } else if (liveAssessment === null) {
      nextErrors.assessment =
        "Enter the previous-year month, all three preceding months, or at least one correctly working month from the last six.";
    }

    if (form.load.trim() === "" || !Number.isFinite(load) || load < 0) {
      nextErrors.load = "Enter the Contract Demand as zero or more.";
    }

    if (!Number.isFinite(fppcaPercent)) {
      nextErrors.fppcaPercent =
        "Enter a valid FPPCA percentage (negative values are allowed).";
    }

    if (Object.keys(nextErrors).length > 0 || liveAssessment === null) {
      setErrors(nextErrors);
      setEstimate(null);
      setCopyState("idle");
      reportRef.current = "";
      setStatus({
        tone: "error",
        message: nextErrors.dates
          ? "Check the highlighted billing period and try again."
          : nextErrors.assessment
            ? "Enter enough consumption history to select an assessment basis."
            : "Check the highlighted fields and try again.",
      });
      return;
    }

    if (days === null || days <= 0) return;

    const cycles = chargeableCycles(days);
    const units = assessedUnitsForPeriod(liveAssessment.monthlyUnits, days);

    const calculated = calculateBill(form.category, {
      from: form.from,
      to: form.to,
      units,
      load,
      fppcaPercent,
      subtype: form.subtype,
    });

    const nextEstimate: Estimate = {
      ...calculated,
      units,
      load,
      cycles,
      assessment: liveAssessment,
    };

    const effectiveEdRate = units > 0 ? calculated.ed / units : 0;

    const saveStatus = saveCalculation({
      category: nextEstimate.category,
      subtype: nextEstimate.subtype,
      from: form.from,
      to: form.to,
      days: nextEstimate.days,
      units: nextEstimate.units,
      load: nextEstimate.load,
      fppca: nextEstimate.fppca,
      fppcaPercent,
      edRate: effectiveEdRate,
      unit: nextEstimate.unit,
      months: nextEstimate.months,
      exactLimit: nextEstimate.exactLimit,
      slabLimit: nextEstimate.slabLimit,
      rows: nextEstimate.rows,
      energy: nextEstimate.energy,
      ed: nextEstimate.ed,
      mc: nextEstimate.mc,
      fixed: nextEstimate.fixed,
      total: nextEstimate.total,
      calculatedLoad: nextEstimate.calculatedLoad,
      segments: nextEstimate.segments,
      note: `Defective meter · ${liveAssessment.basisLabel}`,
    });

    setEstimate(nextEstimate);
    setErrors({});
    setCopyState("idle");
    setHistoryStatus(saveStatus);
    setStatus({
      tone: "success",
      message:
        saveStatus === "unavailable"
          ? `Assessed ${formatQuantity(units)} ${nextEstimate.unit} for ${formatQuantity(cycles)} billing cycles. The result could not be saved to browser history.`
          : saveStatus === "duplicate"
            ? `Assessed ${formatQuantity(units)} ${nextEstimate.unit} for ${formatQuantity(cycles)} billing cycles. This calculation is already in history.`
            : `Assessed ${formatQuantity(units)} ${nextEstimate.unit} for ${formatQuantity(cycles)} billing cycles and saved to history.`,
    });
    reportRef.current = buildReport(
      nextEstimate,
      {
        from: form.from,
        to: form.to,
      },
      fppcaPercent,
    );
  }

  async function handleCopy() {
    if (!estimate || !reportRef.current) return;

    try {
      await navigator.clipboard.writeText(reportRef.current);
      markCopyState("copied");
    } catch {
      markCopyState("error");
    }
  }

  const hasEstimate = estimate !== null;
  const assessment = hasEstimate ? estimate.assessment : liveAssessment;
  const shownUnit = hasEstimate ? estimate.unit : unit;

  const copyLabel =
    copyState === "copied"
      ? "Copied"
      : copyState === "error"
        ? "Copy failed"
        : "Copy report";

  const statusIcon =
    status.tone === "success" ? (
      <CircleCheck size={14} strokeWidth={1.8} aria-hidden="true" />
    ) : status.tone === "error" ? (
      <CircleAlert size={14} strokeWidth={1.8} aria-hidden="true" />
    ) : (
      <Info size={14} strokeWidth={1.8} aria-hidden="true" />
    );

  return (
    <div className="calc-grid">
      <form className="card form-card" onSubmit={handleSubmit} noValidate>
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">01</span>
            <div>
              <h2>Assessment &amp; billing inputs</h2>
              <p className="card-sub">
                JERC 7.12 · defective, stuck, stopped or burnt meter
              </p>
            </div>
          </div>
          <span className="card-tag">
            Maximum {MAX_DEFECTIVE_CYCLES} cycles
          </span>
        </div>

        <div className="card-body">
          <fieldset className="form-section">
            <legend className="form-section-title">
              Corresponding month · previous year
            </legend>
            <p className="form-section-note">
              Enter the metered consumption for the same billing month last
              year, if it is available.
            </p>

            <div className="assessment-grid-3">
              <div className="field">
                <label className="field-label" htmlFor="defective-previous">
                  Previous year consumption
                </label>
                <div className="input-group">
                  <input
                    id="defective-previous"
                    className="control control-suffix"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={form.previousYear}
                    onChange={(event) =>
                      updateField("previousYear", event.target.value)
                    }
                    placeholder="0"
                  />
                  <span className="affix affix-suffix">{unit}</span>
                </div>
              </div>
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend className="form-section-title">
              Preceding three months
            </legend>
            <p className="form-section-note">
              All three months are needed for this average. It is compared with
              the previous-year month and the higher value is used.
            </p>

            <div className="assessment-grid-3">
              {form.threeMonths.map((value, index) => (
                <div className="field" key={THREE_MONTH_LABELS[index]}>
                  <label
                    className="field-label"
                    htmlFor={`defective-three-${index}`}
                  >
                    {THREE_MONTH_LABELS[index]}
                  </label>
                  <div className="input-group">
                    <input
                      id={`defective-three-${index}`}
                      className="control control-suffix"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={value}
                      onChange={(event) =>
                        updateThreeMonth(index, event.target.value)
                      }
                      placeholder="0"
                    />
                    <span className="affix affix-suffix">{unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend className="form-section-title">
              Fallback · last six months of correct operation
            </legend>
            <p className="form-section-note">
              Used only when neither basis above is available. Enter only the
              months the meter worked correctly; the average of the values
              entered is taken.
            </p>

            <div className="assessment-grid-6">
              {form.fallbackMonths.map((value, index) => (
                <div className="field" key={FALLBACK_LABELS[index]}>
                  <label
                    className="field-label"
                    htmlFor={`defective-fallback-${index}`}
                  >
                    {FALLBACK_LABELS[index]}
                  </label>
                  <div className="input-group">
                    <input
                      id={`defective-fallback-${index}`}
                      className="control control-suffix"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={value}
                      onChange={(event) =>
                        updateFallbackMonth(index, event.target.value)
                      }
                      placeholder="0"
                    />
                    <span className="affix affix-suffix">{unit}</span>
                  </div>
                </div>
              ))}
            </div>
          </fieldset>

          <div className="assessment-summary" aria-live="polite">
            <div className="assessment-summary-head">
              <div>
                <span className="assessment-summary-kicker">
                  Selected basis
                </span>
                <strong>
                  {assessment
                    ? assessment.basisLabel
                    : "Waiting for consumption history"}
                </strong>
              </div>
              <span
                className={`basis-badge${
                  assessment?.usedFallback ? " is-fallback" : ""
                }`}
              >
                {assessment
                  ? assessment.usedFallback
                    ? "Fallback"
                    : "Primary"
                  : "—"}
              </span>
            </div>

            <p>
              {assessment
                ? assessment.basisDetail
                : "Enter the previous-year month, all three preceding months, or the fallback months."}
            </p>

            <div className="assessment-summary-meta">
              <div>
                <span>Monthly consumption</span>
                <strong>
                  {assessment
                    ? `${formatQuantity(assessment.monthlyUnits)} ${shownUnit}`
                    : "—"}
                </strong>
              </div>
              <div>
                <span>Chargeable cycles</span>
                <strong>
                  {liveCycles !== null ? formatQuantity(liveCycles) : "—"}
                </strong>
              </div>
              <div>
                <span>Assessed units</span>
                <strong>
                  {liveUnits !== null
                    ? `${formatQuantity(liveUnits)} ${shownUnit}`
                    : "—"}
                </strong>
              </div>
            </div>
          </div>

          {errors.assessment ? (
            <p className="field-error" id="defective-assessment-error">
              <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
              {errors.assessment}
            </p>
          ) : null}
        </div>

        <div className="card-body assessment-billing">
          <fieldset className="form-section">
            <legend className="form-section-title">
              Billing period &amp; tariff
            </legend>
            <p className="form-section-note">
              The assessment is prorated across the defective period and capped
              at three billing cycles. Fixed charges follow the dates entered.
            </p>

            <div className="period-grid">
              <div className="field">
                <label className="field-label" htmlFor="defective-from">
                  From date
                </label>
                <input
                  id="defective-from"
                  className="control"
                  type="date"
                  value={form.from}
                  onChange={(event) =>
                    updateField("from", event.target.value)
                  }
                  aria-invalid={errors.dates ? true : undefined}
                  aria-describedby={
                    errors.dates ? "defective-dates-error" : undefined
                  }
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="defective-to">
                  To date
                </label>
                <input
                  id="defective-to"
                  className="control"
                  type="date"
                  value={form.to}
                  onChange={(event) => updateField("to", event.target.value)}
                  aria-invalid={errors.dates ? true : undefined}
                  aria-describedby={
                    errors.dates ? "defective-dates-error" : undefined
                  }
                />
              </div>

              <div className="field">
                <span className="field-label">Chargeable cycles</span>
                <div
                  className={`readout${
                    liveCycles === null ? " is-empty" : ""
                  }`}
                >
                  <strong>
                    {liveCycles !== null ? formatQuantity(liveCycles) : "—"}
                  </strong>
                  <span className="readout-unit">cycles</span>
                </div>
              </div>
            </div>

            {errors.dates ? (
              <p className="field-error" id="defective-dates-error">
                <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
                {errors.dates}
              </p>
            ) : null}

            <div className="field">
              <label className="field-label" htmlFor="defective-category">
                Tariff category
              </label>
              <div className="select-wrap">
                <select
                  id="defective-category"
                  className="control"
                  value={form.category}
                  onChange={(event) =>
                    handleCategoryChange(event.target.value as TariffKey)
                  }
                >
                  {TARIFF_GROUPS.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.keys.map((key) => (
                        <option key={key} value={key}>
                          {key}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
              </div>
            </div>

            {subtypeOptions.length > 0 ? (
              <div className="field subtype-field">
                <label className="field-label" htmlFor="defective-subtype">
                  Tariff subtype
                </label>
                <div className="select-wrap">
                  <select
                    id="defective-subtype"
                    className="control"
                    value={form.subtype}
                    onChange={(event) =>
                      handleSubtypeChange(event.target.value as TariffSubtype)
                    }
                  >
                    {subtypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
                </div>
              </div>
            ) : null}

            <div className="form-grid">
              <div className="field">
                <label className="field-label" htmlFor="defective-load">
                  {loadLabel}
                </label>
                <div className="input-group">
                  <input
                    id="defective-load"
                    className="control control-suffix"
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={form.load}
                    onChange={(event) =>
                      updateField("load", event.target.value)
                    }
                    aria-invalid={errors.load ? true : undefined}
                    aria-describedby={
                      errors.load ? "defective-load-error" : undefined
                    }
                  />
                  <span className="affix affix-suffix">{loadUnit}</span>
                </div>
                {errors.load ? (
                  <p className="field-error" id="defective-load-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.load}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <label className="field-label" htmlFor="defective-fppca">
                  FPPCA percentage
                </label>
                <div className="input-group">
                  <input
                    id="defective-fppca"
                    className="control control-suffix"
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    value={form.fppcaPercent}
                    onChange={(event) =>
                      updateField("fppcaPercent", event.target.value)
                    }
                    aria-invalid={errors.fppcaPercent ? true : undefined}
                    aria-describedby={
                      errors.fppcaPercent
                        ? "defective-fppca-error"
                        : undefined
                    }
                  />
                  <span className="affix affix-suffix">%</span>
                </div>
                {errors.fppcaPercent ? (
                  <p className="field-error" id="defective-fppca-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.fppcaPercent}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <span className="field-label">
                  Calculated load ({FIXED_LOAD_FACTOR * 100}%)
                </span>
                <div
                  className={`readout${
                    visibleCalculatedLoad === null ? " is-empty" : ""
                  }`}
                >
                  <strong>
                    {visibleCalculatedLoad !== null
                      ? formatQuantity(visibleCalculatedLoad)
                      : "—"}
                  </strong>
                  <span className="readout-unit">{loadUnit}</span>
                </div>
              </div>

              <div className="field">
                <span className="field-label">
                  Assessed consumption for this period
                </span>
                <div
                  className={`readout${liveUnits === null ? " is-empty" : ""}`}
                >
                  <strong>
                    {liveUnits !== null ? formatQuantity(liveUnits) : "—"}
                  </strong>
                  <span className="readout-unit">{unit}</span>
                </div>
              </div>
            </div>
          </fieldset>
        </div>

        <div className="form-actions">
          <button
            className="btn btn-ghost"
            type="button"
            onClick={handleReset}
          >
            <RotateCcw size={15} strokeWidth={1.8} aria-hidden="true" />
            Reset
          </button>
          <button className="btn btn-primary" type="submit">
            <Calculator size={15} strokeWidth={1.8} aria-hidden="true" />
            Calculate assessed bill
          </button>
        </div>
      </form>

      <aside className="result-column" aria-label="Defective-meter estimate">
        <section className="card estimate-card">
          <div className="estimate-total">
            <div className="estimate-total-top">
              <span className="estimate-kicker">Assessed total</span>
              <span className="approx-badge">Approx.</span>
            </div>

            <div
              className={`estimate-amount${hasEstimate ? "" : " is-empty"}`}
            >
              {hasEstimate ? formatCurrency(estimate.total) : "₹ —"}
            </div>

            <p className="estimate-caption">
              {hasEstimate
                ? `${formatQuantity(estimate.units)} ${estimate.unit} assessed over ${estimate.days} billing days and ${formatQuantity(estimate.cycles)} chargeable cycles.`
                : "Complete the assessment history and billing inputs to generate the defective-meter estimate."}
            </p>

            <div className="estimate-meta">
              <div>
                <span>Billing days</span>
                <strong>
                  {hasEstimate ? estimate.days : liveDays ?? "—"}
                </strong>
              </div>
              <div>
                <span>Chargeable cycles</span>
                <strong>
                  {hasEstimate
                    ? formatQuantity(estimate.cycles)
                    : liveCycles !== null
                      ? formatQuantity(liveCycles)
                      : "—"}
                </strong>
              </div>
              <div>
                <span>Assessed units</span>
                <strong>
                  {hasEstimate
                    ? formatQuantity(estimate.units)
                    : liveUnits !== null
                      ? formatQuantity(liveUnits)
                      : "—"}
                </strong>
              </div>
            </div>
          </div>

          <div className="estimate-body">
            <div className="estimate-basis">
              <span>Assessment basis</span>
              <strong>
                {assessment ? assessment.basisLabel : "Not selected yet"}
              </strong>
              <p>
                {assessment
                  ? assessment.basisDetail
                  : "The rule uses the higher of the previous-year month and the preceding three-month average."}
              </p>
            </div>

            <div className="line-items">
              <div className="line-item">
                <div>
                  <span className="line-item-label">Energy charges</span>
                  <span className="line-item-meta">
                    {hasEstimate
                      ? `${formatQuantity(estimate.units)} ${estimate.unit} at period-wise slab rates`
                      : "Slab-wise energy rates"}
                  </span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.energy) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">Electricity duty</span>
                  <span className="line-item-meta">By tariff period</span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.ed) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">MC tax</span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.mc) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">Fixed charges</span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.fixed) : "—"}
                </span>
              </div>

              <div className="line-item">
                <div>
                  <span className="line-item-label">FPPCA</span>
                  <span className="line-item-meta">
                    {hasEstimate
                      ? `${formatQuantity(
                          parseAmount(form.fppcaPercent),
                        )}% of energy + fixed charges`
                      : "Percentage of energy + fixed charges"}
                  </span>
                </div>
                <span
                  className={`line-item-value${
                    hasEstimate ? "" : " is-empty"
                  }`}
                >
                  {hasEstimate ? formatCurrency(estimate.fppca) : "—"}
                </span>
              </div>
            </div>

            <div className={`estimate-status ${status.tone}`} aria-live="polite">
              {statusIcon}
              <p>{status.message}</p>
            </div>

            {historyStatus === "unavailable" ? (
              <p className="history-save-note">
                <AlertTriangle size={13} strokeWidth={1.8} aria-hidden="true" />
                Browser storage is unavailable; print or copy this result.
              </p>
            ) : null}

            <div className="estimate-actions">
              <button
                className="btn btn-secondary btn-print"
                type="button"
                onClick={() => window.print()}
                disabled={!hasEstimate}
              >
                <Printer size={16} strokeWidth={1.8} aria-hidden="true" />
                Print / save PDF
              </button>
              <button
                className="btn btn-secondary btn-sm btn-copy"
                type="button"
                onClick={handleCopy}
                disabled={!hasEstimate}
              >
                {copyState === "copied" ? (
                  <Check size={14} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Copy size={14} strokeWidth={1.8} aria-hidden="true" />
                )}
                {copyLabel}
              </button>
            </div>
          </div>

          {hasEstimate ? (
            <div className="print-only print-parameters">
              <div>
                <span>Assessment basis</span>
                <strong>{estimate.assessment.basisLabel}</strong>
              </div>
              <div>
                <span>Billing period</span>
                <strong>
                  {formatDate(form.from)} – {formatDate(form.to)}
                </strong>
              </div>
              <div>
                <span>Tariff category</span>
                <strong>
                  {estimate.category} ·{" "}
                  {getSubtypeLabel(estimate.category, estimate.subtype)}
                </strong>
              </div>
              <div>
                <span>Assessed consumption</span>
                <strong>
                  {formatQuantity(estimate.units)} {estimate.unit}
                </strong>
              </div>
            </div>
          ) : null}
        </section>
      </aside>

      <section className="card breakup-card assessment-card">
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">02</span>
            <div>
              <h2>Assessment calculation</h2>
              <p className="card-sub">
                How the assessed units were selected under JERC 7.12.
              </p>
            </div>
          </div>
          <span className="card-tag">
            Cap · {MAX_DEFECTIVE_CYCLES} billing cycles
          </span>
        </div>

        {hasEstimate ? (
          <div className="assessment-card-body">
            <div className="table-wrap">
              <table className="data-table assessment-table">
                <thead>
                  <tr>
                    <th scope="col">Basis</th>
                    <th scope="col">Data used</th>
                    <th scope="col" className="num">
                      Monthly units
                    </th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {estimate.assessment.candidates.map((candidate) => {
                    const selected =
                      candidate.source === estimate.assessment.source;

                    return (
                      <tr
                        key={candidate.source}
                        className={selected ? "is-selected" : undefined}
                      >
                        <td>{candidate.label}</td>
                        <td>{candidate.detail}</td>
                        <td className="num">
                          {candidate.monthlyUnits !== null
                            ? formatQuantity(candidate.monthlyUnits)
                            : "—"}
                        </td>
                        <td>
                          {selected ? (
                            <span className="basis-badge">Selected</span>
                          ) : candidate.available ? (
                            "Available"
                          ) : (
                            "Not available"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="assessment-outcome">
              <div>
                <span>Selected monthly consumption</span>
                <strong>
                  {formatQuantity(estimate.assessment.monthlyUnits)}{" "}
                  {estimate.unit}
                </strong>
              </div>
              <div>
                <span>Chargeable cycles</span>
                <strong>{formatQuantity(estimate.cycles)}</strong>
              </div>
              <div>
                <span>Assessed units for the period</span>
                <strong>
                  {formatQuantity(estimate.units)} {estimate.unit}
                </strong>
              </div>
            </div>

            <p className="assessment-footnote">
              Charges are leviable for a maximum of three billing cycles only.
              The Licensee is expected to replace the defective meter within
              that time, and no bill can be raised beyond the three-month
              period.
            </p>
          </div>
        ) : (
          <div className="card-body">
            <p className="assessment-placeholder">
              Complete the calculation to see which basis was applied and how
              the monthly assessment was prorated to the defective period.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
