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
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  FIXED_LOAD_FACTOR,
  TARIFFS,
  TARIFF_GROUPS,
  addDays,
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
  MAX_READING_ROWS,
  assessDefectiveConsumption,
  computeReadingRow,
  highestReadingRow,
  readingPeriodLabel,
  type DefectiveAssessment,
  type ReadingRow,
  type ReadingRowResult,
} from "@/lib/defective";
import {
  formatCurrency,
  formatDate,
  formatQuantity,
} from "@/lib/format";
import {
  saveCalculation,
  type SaveCalculationStatus,
  type SundryType,
} from "@/lib/history";
import {
  CONSUMER_UPDATED_EVENT,
  EMPTY_CONSUMER,
  readConsumer,
  writeConsumer,
} from "@/lib/consumer";
import { BillBreakup } from "@/components/bill-breakup";

interface FormState {
  from: string;
  to: string;
  rows: ReadingRow[];
  category: TariffKey;
  subtype: TariffSubtype;
  load: string;
  fppcaPercent: string;
  mf: string;
  sundryType: SundryType;
  enforcementPercent: string;
  revisionUnits: string;
}

interface FormErrors {
  dates?: string;
  readings?: string;
  load?: string;
  fppcaPercent?: string;
  mf?: string;
  enforcementPercent?: string;
  revisionUnits?: string;
}

type ScalarField =
  | "from"
  | "to"
  | "load"
  | "fppcaPercent"
  | "mf"
  | "enforcementPercent"
  | "revisionUnits";
type ReadingField = "from" | "to" | "fromReading" | "toReading";

interface Estimate extends BillResult {
  units: number;
  load: number;
  assessment: DefectiveAssessment;
}

type StatusTone = "idle" | "success" | "error";
type CopyState = "idle" | "copied" | "error";

interface StatusState {
  tone: StatusTone;
  message: string;
}

interface StoredResult {
  estimate: Estimate;
  report: string;
  status: StatusState;
  historyStatus: SaveCalculationStatus | null;
  sundryType: SundryType;
}

function emptyRow(id: string): ReadingRow {
  return { id, from: "", to: "", fromReading: "", toReading: "" };
}

const INITIAL_FORM: FormState = {
  from: "",
  to: "",
  rows: [emptyRow("period-1"), emptyRow("period-2")],
  category: "LTDS-II",
  subtype: getDefaultSubtype("LTDS-II"),
  load: "5",
  fppcaPercent: "0",
  mf: "",
  sundryType: "normal",
  enforcementPercent: "40",
  revisionUnits: "",
};

const INITIAL_STATUS: StatusState = {
  tone: "idle",
  message:
    "Enter the billing period and the available meter readings, then calculate the assessed bill.",
};

const DRAFT_KEY = "cpdl-defective-draft-v1";
const RESULT_KEY = "cpdl-defective-result-v1";

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asSundryType(value: unknown): SundryType {
  return value === "enforcement" || value === "revision" ? value : "normal";
}

function isTariffKey(value: string): value is TariffKey {
  return Object.prototype.hasOwnProperty.call(TARIFFS, value);
}

function readDraft(): FormState | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;

    const data = parsed as Record<string, unknown>;
    const category = data.category;

    if (typeof category !== "string" || !(category in TARIFFS)) return null;
    if (!Array.isArray(data.rows) || data.rows.length === 0) return null;

    const rows = data.rows.slice(0, MAX_READING_ROWS).map((value, index) => {
      const row =
        typeof value === "object" && value !== null
          ? (value as Record<string, unknown>)
          : {};

      return {
        id: asString(row.id, `period-${index + 1}`),
        from: asString(row.from),
        to: asString(row.to),
        fromReading: asString(row.fromReading),
        toReading: asString(row.toReading),
      };
    });

    return {
      from: asString(data.from),
      to: asString(data.to),
      rows,
      category: category as TariffKey,
      subtype: asString(
        data.subtype,
        getDefaultSubtype(category as TariffKey),
      ) as TariffSubtype,
      load: asString(data.load, INITIAL_FORM.load),
      fppcaPercent: asString(data.fppcaPercent, INITIAL_FORM.fppcaPercent),
      mf: asString(data.mf) === "1" ? "" : asString(data.mf),
      sundryType: asSundryType(data.sundryType),
      enforcementPercent: asString(
        data.enforcementPercent,
        INITIAL_FORM.enforcementPercent,
      ),
      revisionUnits: asString(data.revisionUnits),
    };
  } catch {
    return null;
  }
}

function isStoredResult(value: unknown): value is StoredResult {
  if (!value || typeof value !== "object") return false;

  const data = value as Record<string, unknown>;
  const estimate = data.estimate as Record<string, unknown> | undefined;
  const assessment = estimate?.assessment as
    | Record<string, unknown>
    | undefined;
  const status = data.status as Record<string, unknown> | undefined;

  return (
    !!estimate &&
    typeof estimate === "object" &&
    typeof estimate.category === "string" &&
    typeof estimate.total === "number" &&
    typeof estimate.units === "number" &&
    (estimate.unit === "kWh" || estimate.unit === "kVAh") &&
    Array.isArray(estimate.rows) &&
    Array.isArray(estimate.segments) &&
    !!assessment &&
    typeof assessment === "object" &&
    typeof assessment.assessedUnits === "number" &&
    Array.isArray(assessment.rows) &&
    !!status &&
    typeof status === "object" &&
    typeof status.message === "string" &&
    (data.sundryType === "normal" ||
      data.sundryType === "enforcement" ||
      data.sundryType === "revision") &&
    typeof data.report === "string"
  );
}

function readStoredResult(): StoredResult | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(RESULT_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    return isStoredResult(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredResult(result: StoredResult | null): void {
  if (typeof window === "undefined") return;

  try {
    if (result) {
      window.localStorage.setItem(RESULT_KEY, JSON.stringify(result));
    } else {
      window.localStorage.removeItem(RESULT_KEY);
    }
  } catch {
    // Result persistence is best effort.
  }
}

function nextRowNumber(rows: ReadingRow[]): number {
  let max = rows.length;

  for (const row of rows) {
    const match = /^period-(\d+)$/.exec(row.id);
    if (match) max = Math.max(max, Number(match[1]));
  }

  return max + 1;
}

function parseAmount(value: string): number {
  return value.trim() === "" ? 0 : Number(value);
}

function sundryTypeLabel(type: SundryType, percent: number): string {
  if (type === "enforcement") {
    return `Enforcement (meter slow by ${formatQuantity(percent)}%)`;
  }

  if (type === "revision") return "Revision (manual units)";

  return "Normal";
}

function billedUnitsFor(
  baseUnits: number | null,
  type: SundryType,
  enforcementPercent: string,
  revisionUnits: string,
  multiplyingFactor = 1,
): number | null {
  if (baseUnits === null) return null;

  if (type === "enforcement") {
    const percent = parseAmount(enforcementPercent);

    if (
      enforcementPercent.trim() === "" ||
      !Number.isFinite(percent) ||
      percent < 0 ||
      percent >= 100
    ) {
      return null;
    }

    return Math.round((baseUnits * 100) / (100 - percent));
  }

  if (type === "revision") {
    if (revisionUnits.trim() === "") return null;

    const units = parseAmount(revisionUnits);
    if (!Number.isFinite(units) || units < 0) return null;

    return Math.round(units * multiplyingFactor);
  }

  return baseUnits;
}

interface ReportSource {
  from: string;
  to: string;
  rows: ReadingRow[];
  sundryType: SundryType;
  enforcementPercent: string;
  revisionUnits: string;
  mf: string;
}

function buildReport(
  estimate: Estimate,
  source: ReportSource,
  fppcaPercent: number,
): string {
  const config = TARIFFS[estimate.category];
  const fixedUnit =
    config.fixedBasis === "connection" ? "connection" : config.fixedBasis;
  const assessment = estimate.assessment;
  const enforcementPercent = parseAmount(source.enforcementPercent);
  const mf = source.mf.trim() === "" ? 1 : parseAmount(source.mf);
  const hasMf = source.mf.trim() !== "" && mf !== 1;
  const mfNote = hasMf ? ` × MF ${formatQuantity(mf)}` : "";

  const readingLines = assessment.rows
    .map((row, index) => {
      const input = source.rows[index];
      const dates =
        input && input.from && input.to
          ? `${formatDate(input.from)} to ${formatDate(input.to)}`
          : "dates not entered";

      if (row.state === "empty") return null;

      if (row.state === "invalid") {
        return `${readingPeriodLabel(index)}: ${dates} · ${row.message ?? "Incomplete"}`;
      }

      const selected = index === assessment.selectedIndex ? " (highest)" : "";

      return `${readingPeriodLabel(index)}: ${dates} · ${formatQuantity(
        input ? Number(input.fromReading) : 0,
      )} - ${formatQuantity(
        input ? Number(input.toReading) : 0,
      )}${mfNote} = ${formatQuantity(row.units ?? 0)} ${estimate.unit} / ${formatQuantity(
        row.days ?? 0,
      )} days = ${formatQuantity(row.perDay ?? 0)} ${estimate.unit}/day${selected}`;
    })
    .filter((line): line is string => line !== null);

  const isNormal = source.sundryType === "normal";
  const periodLabel = isNormal ? "Billing" : "Defective";

  const lines = [
    isNormal
      ? "CPDL — BASE PERIOD BILLING"
      : "CPDL — DEFECTIVE METER ASSESSMENT",
    "Rule: JERC Electricity Supply Code Regulations, 2018 — clause 7.12",
    `${periodLabel} period: ${formatDate(source.from)} to ${formatDate(source.to)}`,
    "",
    "READING PERIODS",
    ...readingLines,
    "",
    `Highest per-day consumption: ${formatQuantity(
      assessment.perDayUnits,
    )} ${estimate.unit}/day (${readingPeriodLabel(assessment.selectedIndex)})`,
    ...(hasMf ? [`Multiplying factor (MF): ${formatQuantity(mf)}`] : []),
    `${periodLabel} days: ${assessment.defectiveDays}`,
    `Base assessed consumption: ${formatQuantity(
      assessment.assessedUnits,
    )} ${estimate.unit}`,
    ...(source.sundryType === "enforcement"
      ? [
          `Enforcement: ${formatQuantity(
            assessment.assessedUnits,
          )} ${estimate.unit} ÷ (100 − ${formatQuantity(
            enforcementPercent,
          )}) × 100 = ${formatQuantity(estimate.units)} ${estimate.unit}`,
        ]
      : []),
    `Sundry type: ${sundryTypeLabel(
      source.sundryType,
      enforcementPercent,
    )}`,
    `Billed consumption: ${formatQuantity(estimate.units)} ${estimate.unit}`,
    "",
    `Category: ${estimate.category}`,
    `Tariff subtype: ${getSubtypeLabel(estimate.category, estimate.subtype)}`,
    `${getLoadLabel(config)}: ${formatQuantity(estimate.load)} ${getLoadUnit(
      config,
    )}`,
    `Calculated load (${FIXED_LOAD_FACTOR * 100}%): ${formatQuantity(
      estimate.calculatedLoad,
    )} ${getLoadUnit(config)}`,
    "",
    "ENERGY CHARGES",
    ...estimate.rows.map(
      (row) =>
        `${row.label}: ${formatQuantity(row.units)} × ${formatCurrency(
          row.rate,
        )} = ${formatCurrency(row.amount)}`,
    ),
    `Energy charges: ${formatCurrency(estimate.energy)}`,
    "",
    "OTHER CHARGES",
    `Electricity duty: ${formatCurrency(estimate.ed)}`,
    `MC: ${formatCurrency(estimate.mc)}`,
    `Fixed charges (${formatCurrency(config.fixed)} / ${fixedUnit} / month): ${formatCurrency(
      estimate.fixed,
    )}`,
    `FPPCA (${formatQuantity(fppcaPercent)}% of energy + fixed charges): ${formatCurrency(
      estimate.fppca,
    )}`,
    "",
    `APPROXIMATE TOTAL: ${formatCurrency(estimate.total)}`,
    "",
    `JERC 7.12: the highest per-day consumption from the correctly metered periods is applied to every day of the ${isNormal ? "billing" : "defective"} period.`,
    "Estimate only. Verify the applicable tariff order and SOP before official billing.",
  ];

  return lines.join("\n");
}

export function DefectiveMeterCalculator({
  sundryType: controlledSundryType,
  onResetCase,
}: {
  sundryType?: SundryType;
  onResetCase?: () => void;
} = {}) {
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
  const nextRowId = useRef(3);
  const hadDraft = useRef(false);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    const draft = readDraft();

    if (draft) {
      hadDraft.current = true;
      formRef.current = draft;
      nextRowId.current = nextRowNumber(draft.rows);
      setForm(draft);
      setStatus({
        tone: "idle",
        message:
          "Restored the values from your last case. Use New case to clear them.",
      });
    }

    setRestored(true);
  }, []);

  useEffect(() => {
    const stored = readStoredResult();
    if (!stored) return;

    const currentType = controlledSundryType ?? formRef.current.sundryType;
    if (stored.sundryType !== currentType) return;

    setEstimate(stored.estimate);
    setStatus(stored.status);
    setHistoryStatus(stored.historyStatus);
    reportRef.current = stored.report;
  }, []);

  useEffect(() => {
    if (!restored) return;

    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      // Draft persistence is best effort.
    }
  }, [form, restored]);

  useEffect(() => {
    const initialConsumer = readConsumer();

    if (!hadDraft.current && initialConsumer.load.trim() !== "") {
      const nextForm = { ...formRef.current, load: initialConsumer.load };
      formRef.current = nextForm;
      setForm(nextForm);
    }

    if (
      isTariffKey(initialConsumer.rateCategory) &&
      formRef.current.category !== initialConsumer.rateCategory
    ) {
      const nextForm = {
        ...formRef.current,
        category: initialConsumer.rateCategory,
        subtype: getDefaultSubtype(initialConsumer.rateCategory),
      };
      formRef.current = nextForm;
      setForm(nextForm);
      clearCalculatedState();
    }

    const initialMf = parseAmount(initialConsumer.mf);
    if (
      initialConsumer.mf.trim() !== "" &&
      Number.isFinite(initialMf) &&
      initialMf > 0 &&
      formRef.current.mf !== initialConsumer.mf
    ) {
      const nextForm = { ...formRef.current, mf: initialConsumer.mf };
      formRef.current = nextForm;
      setForm(nextForm);
      clearCalculatedState();
    }

    function syncConsumer() {
      const consumer = readConsumer();
      let nextForm = formRef.current;
      let changed = false;

      if (consumer.load.trim() !== "" && nextForm.load !== consumer.load) {
        nextForm = { ...nextForm, load: consumer.load };
        changed = true;
      }

      if (
        isTariffKey(consumer.rateCategory) &&
        nextForm.category !== consumer.rateCategory
      ) {
        nextForm = {
          ...nextForm,
          category: consumer.rateCategory,
          subtype: getDefaultSubtype(consumer.rateCategory),
        };
        changed = true;
      }

      const consumerMf = parseAmount(consumer.mf);
      if (consumer.mf.trim() === "" && nextForm.mf !== "") {
        nextForm = { ...nextForm, mf: "" };
        changed = true;
      } else if (
        consumer.mf.trim() !== "" &&
        Number.isFinite(consumerMf) &&
        consumerMf > 0 &&
        nextForm.mf !== consumer.mf
      ) {
        nextForm = { ...nextForm, mf: consumer.mf };
        changed = true;
      }

      if (!changed) return;

      formRef.current = nextForm;
      setForm(nextForm);
      clearCalculatedState();
    }

    window.addEventListener(CONSUMER_UPDATED_EVENT, syncConsumer);

    return () => {
      window.removeEventListener(CONSUMER_UPDATED_EVENT, syncConsumer);
    };
  }, []);

  const config = TARIFFS[form.category];
  const unit = getConsumptionUnit(config);
  const loadUnit = getLoadUnit(config);
  const loadLabel = getLoadLabel(config);
  const subtypeOptions = getSubtypeOptions(form.category);
  const parsedMf = parseAmount(form.mf);
  const mf =
    form.mf.trim() !== "" && Number.isFinite(parsedMf) && parsedMf > 0
      ? parsedMf
      : 1;

  const liveDays = billingDays(form.from, form.to);
  const liveLoad = form.load.trim() === "" ? null : parseAmount(form.load);
  const visibleCalculatedLoad =
    liveLoad !== null && Number.isFinite(liveLoad) && liveLoad >= 0
      ? liveLoad * FIXED_LOAD_FACTOR
      : null;

  const liveRows = useMemo(
    () => form.rows.map((row) => computeReadingRow(row, mf)),
    [form.rows, mf],
  );

  const liveBest = useMemo(() => highestReadingRow(liveRows), [liveRows]);

  const liveAssessment = useMemo(
    () =>
      liveDays !== null && liveDays > 0
        ? assessDefectiveConsumption(form.rows, liveDays, mf)
        : null,
    [form.rows, liveDays, mf],
  );

  const activeSundryType: SundryType =
    controlledSundryType ?? form.sundryType;
  const liveBaseUnits = liveAssessment
    ? liveAssessment.assessedUnits
    : null;
  const liveBilledUnits = billedUnitsFor(
    liveBaseUnits,
    activeSundryType,
    form.enforcementPercent,
    form.revisionUnits,
    mf,
  );
  const liveUnits = liveBilledUnits;
  const invalidRows = liveRows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.state === "invalid");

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
    writeStoredResult(null);
  }

  function updateField(field: ScalarField, value: string) {
    setForm({ ...form, [field]: value });

    if (field === "mf") {
      const consumer = readConsumer();
      if (consumer.mf !== value) {
        writeConsumer({ ...consumer, mf: value });
      }
    }

    clearCalculatedState();
  }

  function updateRow(id: string, field: ReadingField, value: string) {
    setForm({
      ...form,
      rows: form.rows.map((row) =>
        row.id === id ? { ...row, [field]: value } : row,
      ),
    });
    clearCalculatedState();
  }

  function addRow() {
    if (form.rows.length >= MAX_READING_ROWS) return;

    setForm({
      ...form,
      rows: [...form.rows, emptyRow(`period-${nextRowId.current++}`)],
    });
    clearCalculatedState();
  }

  function removeRow(id: string) {
    if (form.rows.length <= 1) return;

    setForm({
      ...form,
      rows: form.rows.filter((row) => row.id !== id),
    });
    clearCalculatedState();
  }

  function handleCategoryChange(category: TariffKey) {
    setForm({
      ...form,
      category,
      subtype: getDefaultSubtype(category),
    });

    const consumer = readConsumer();
    if (consumer.rateCategory !== category) {
      writeConsumer({ ...consumer, rateCategory: category });
    }

    clearCalculatedState();
  }

  function handleSubtypeChange(subtype: TariffSubtype) {
    setForm({ ...form, subtype });
    clearCalculatedState();
  }

  function handleSundryTypeChange(sundryType: SundryType) {
    setForm({ ...form, sundryType });
    clearCalculatedState();
  }

  function handleReset() {
    nextRowId.current = 3;
    setForm(INITIAL_FORM);
    writeConsumer(EMPTY_CONSUMER);
    clearCalculatedState();

    try {
      window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Draft cleanup is best effort.
    }

    onResetCase?.();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FormErrors = {};
    const days = billingDays(form.from, form.to);
    const load = parseAmount(form.load);
    const fppcaPercent = parseAmount(form.fppcaPercent);
    const mfValue = form.mf.trim() === "" ? 1 : parseAmount(form.mf);

    if (!form.from || !form.to) {
      nextErrors.dates = "Select both the from and to dates.";
    } else if (days === null) {
      nextErrors.dates = "Enter valid billing dates.";
    } else if (days <= 0) {
      nextErrors.dates = "The to date must be after the from date.";
    }

    if (invalidRows.length > 0) {
      nextErrors.readings =
        "Fix the highlighted reading periods, or clear the rows that are not needed.";
    } else if (liveBest === null) {
      nextErrors.readings =
        "Enter at least one complete reading period: both dates and both meter readings.";
    }

    if (form.load.trim() === "" || !Number.isFinite(load) || load < 0) {
      nextErrors.load = "Enter the Contract Demand as zero or more.";
    }

    if (!Number.isFinite(fppcaPercent)) {
      nextErrors.fppcaPercent =
        "Enter a valid FPPCA percentage (negative values are allowed).";
    }

    if (
      form.mf.trim() !== "" &&
      (!Number.isFinite(mfValue) || mfValue <= 0)
    ) {
      nextErrors.mf = "Enter a multiplying factor greater than zero.";
    }

    const enforcementPercent = parseAmount(form.enforcementPercent);
    const revisionUnits = parseAmount(form.revisionUnits);

    if (
      activeSundryType === "enforcement" &&
      (form.enforcementPercent.trim() === "" ||
        !Number.isFinite(enforcementPercent) ||
        enforcementPercent < 0 ||
        enforcementPercent >= 100)
    ) {
      nextErrors.enforcementPercent =
        "Enter the meter-slow percentage from 0 to less than 100.";
    }

    if (
      activeSundryType === "revision" &&
      (form.revisionUnits.trim() === "" ||
        !Number.isFinite(revisionUnits) ||
        revisionUnits < 0)
    ) {
      nextErrors.revisionUnits = "Enter the revised units as zero or more.";
    }

    const billedUnits = liveAssessment
      ? billedUnitsFor(
          liveAssessment.assessedUnits,
          activeSundryType,
          form.enforcementPercent,
          form.revisionUnits,
          mfValue,
        )
      : null;

    if (
      Object.keys(nextErrors).length > 0 ||
      liveAssessment === null ||
      billedUnits === null ||
      days === null ||
      days <= 0
    ) {
      setErrors(nextErrors);
      setEstimate(null);
      setCopyState("idle");
      reportRef.current = "";
      setStatus({
        tone: "error",
        message: nextErrors.dates
          ? "Check the highlighted billing period and try again."
          : nextErrors.readings
            ? "Check the highlighted reading periods and try again."
            : "Check the highlighted fields and try again.",
      });
      return;
    }

    const billableDays = liveAssessment.defectiveDays;
    const billingTo = addDays(form.from, billableDays);

    const calculated = calculateBill(form.category, {
      from: form.from,
      to: billingTo,
      units: billedUnits,
      load,
      fppcaPercent,
      subtype: form.subtype,
    });

    const nextEstimate: Estimate = {
      ...calculated,
      units: billedUnits,
      load,
      assessment: liveAssessment,
    };

    const effectiveEdRate =
      billedUnits > 0 ? calculated.ed / billedUnits : 0;

    const saveStatus = saveCalculation({
      category: nextEstimate.category,
      subtype: nextEstimate.subtype,
      from: form.from,
      to: billingTo,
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
      defective: {
        rows: liveAssessment.rows.flatMap((result, index) => {
          const source = form.rows[index];

          if (
            result.state !== "valid" ||
            result.days === null ||
            result.units === null ||
            result.perDay === null ||
            !source
          ) {
            return [];
          }

          return [
            {
              label: readingPeriodLabel(index),
              from: source.from,
              to: source.to,
              fromReading: Number(source.fromReading),
              toReading: Number(source.toReading),
              days: result.days,
              units: result.units,
              perDay: result.perDay,
              selected: index === liveAssessment.selectedIndex,
            },
          ];
        }),
        perDayUnits: liveAssessment.perDayUnits,
        defectiveDays: liveAssessment.defectiveDays,
        assessedUnits: liveAssessment.assessedUnits,
        sundryType: activeSundryType,
        enforcementPercent:
          activeSundryType === "enforcement" ? enforcementPercent : undefined,
        billedUnits,
        mf: form.mf.trim() === "" ? undefined : mfValue,
      },
      note: `${activeSundryType === "normal" ? "Base period" : "Defective meter"} · ${sundryTypeLabel(
        activeSundryType,
        enforcementPercent,
      )}${
        form.mf.trim() === "" ? "" : ` · MF ${formatQuantity(mfValue)}`
      } · ${formatQuantity(liveAssessment.perDayUnits)} ${unit}/day`,
    });

    const nextStatus: StatusState = {
      tone: "success",
      message:
        saveStatus === "unavailable"
          ? `Billed ${formatQuantity(
              billedUnits,
            )} ${unit} at ${formatQuantity(
              liveAssessment.perDayUnits,
            )} ${unit}/day. The result could not be saved to browser history.`
          : saveStatus === "duplicate"
            ? `Billed ${formatQuantity(
                billedUnits,
              )} ${unit} at ${formatQuantity(
                liveAssessment.perDayUnits,
              )} ${unit}/day. This calculation is already in history.`
            : `Billed ${formatQuantity(
                billedUnits,
              )} ${unit} at ${formatQuantity(
                liveAssessment.perDayUnits,
              )} ${unit}/day and saved to history.`,
    };

    setEstimate(nextEstimate);
    setErrors({});
    setCopyState("idle");
    setHistoryStatus(saveStatus);
    setStatus(nextStatus);
    reportRef.current = buildReport(
      nextEstimate,
      {
        from: form.from,
        to: form.to,
        rows: form.rows,
        sundryType: activeSundryType,
        enforcementPercent: form.enforcementPercent,
        revisionUnits: form.revisionUnits,
        mf: form.mf,
      },
      fppcaPercent,
    );
    writeStoredResult({
      estimate: nextEstimate,
      report: reportRef.current,
      status: nextStatus,
      historyStatus: saveStatus,
      sundryType: activeSundryType,
    });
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
  const selectedRowId = assessment?.selectedRowId ?? null;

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

  function readingStatus(result: ReadingRowResult, selected: boolean): string {
    if (selected) return "Highest";
    if (result.state === "valid") return "Complete";
    if (result.state === "invalid") return "Incomplete";
    return "Not entered";
  }

  return (
    <div className="calc-grid">
      <form className="card form-card" onSubmit={handleSubmit} noValidate>
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">01</span>
            <div>
              <h2>
                {activeSundryType === "normal"
                  ? "Billing period & base-period consumption"
                  : "Defective period & per-day consumption"}
              </h2>
            </div>
          </div>
        </div>

        <div className="card-body">
          <fieldset className="form-section">
            <legend className="form-section-title">
              {activeSundryType === "normal"
                ? "Billing period"
                : "Defective period"}
            </legend>
            <p className="form-section-note">
              {activeSundryType === "normal"
                ? "Enter the billing period and the meter readings for the correctly metered base periods. The highest per-day consumption is applied to the billing period."
                : "Enter the period the meter was defective, stuck, stopped or burnt. The whole period is billed at the highest per-day rate."}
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
                <span className="field-label">Days</span>
                <div
                  className={`readout${liveDays === null ? " is-empty" : ""}`}
                >
                  <strong>
                    {liveDays !== null && liveDays > 0
                      ? formatQuantity(liveDays)
                      : "—"}
                  </strong>
                  <span className="readout-unit">days</span>
                </div>
              </div>
            </div>

            {errors.dates ? (
              <p className="field-error" id="defective-dates-error">
                <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
                {errors.dates}
              </p>
            ) : null}
          </fieldset>

          <fieldset className="form-section">
            <legend className="form-section-title">
              Per-day consumption from meter readings
            </legend>

            <div className="table-wrap">
              <table className="data-table reading-table assessment-table">
                <thead>
                  <tr>
                    <th scope="col">Base period</th>
                    <th scope="col">From date</th>
                    <th scope="col" className="num">
                      From reading
                    </th>
                    <th scope="col">To date</th>
                    <th scope="col" className="num">
                      To reading
                    </th>
                    <th scope="col" className="num">
                      Days
                    </th>
                    <th scope="col" className="num">
                      Units
                    </th>
                    <th scope="col" className="num">
                      Per day
                    </th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {form.rows.map((row, index) => {
                    const result = liveRows[index];
                    const selected = row.id === selectedRowId;

                    return (
                      <tr
                        key={row.id}
                        className={selected ? "is-selected" : undefined}
                      >
                        <td className="reading-base">
                          {readingPeriodLabel(index)}
                        </td>
                        <td>
                          <input
                            className="control"
                            type="date"
                            value={row.from}
                            onChange={(event) =>
                              updateRow(row.id, "from", event.target.value)
                            }
                            aria-label={`${readingPeriodLabel(index)} from date`}
                          />
                        </td>
                        <td className="num">
                          <input
                            className="control control-num"
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={row.fromReading}
                            onChange={(event) =>
                              updateRow(
                                row.id,
                                "fromReading",
                                event.target.value,
                              )
                            }
                            placeholder="0"
                            aria-label={`${readingPeriodLabel(index)} from reading`}
                          />
                        </td>
                        <td>
                          <input
                            className="control"
                            type="date"
                            value={row.to}
                            onChange={(event) =>
                              updateRow(row.id, "to", event.target.value)
                            }
                            aria-label={`${readingPeriodLabel(index)} to date`}
                          />
                        </td>
                        <td className="num">
                          <input
                            className="control control-num"
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={row.toReading}
                            onChange={(event) =>
                              updateRow(
                                row.id,
                                "toReading",
                                event.target.value,
                              )
                            }
                            placeholder="0"
                            aria-label={`${readingPeriodLabel(index)} to reading`}
                          />
                        </td>
                        <td className="num">
                          {result.days !== null
                            ? formatQuantity(result.days)
                            : "—"}
                        </td>
                        <td className="num">
                          {result.units !== null
                            ? formatQuantity(result.units)
                            : "—"}
                        </td>
                        <td className="num reading-per-day">
                          <strong>
                            {result.perDay !== null
                              ? formatQuantity(result.perDay)
                              : "—"}
                          </strong>
                        </td>
                        <td>
                          <button
                            className="reading-remove"
                            type="button"
                            onClick={() => removeRow(row.id)}
                            disabled={form.rows.length <= 1}
                            aria-label={`Remove ${readingPeriodLabel(index)}`}
                          >
                            <Trash2
                              size={14}
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="reading-table-actions">
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                onClick={addRow}
                disabled={form.rows.length >= MAX_READING_ROWS}
              >
                <Plus size={14} strokeWidth={1.8} aria-hidden="true" />
                Add period
              </button>
              <span className="reading-table-hint">
                {form.rows.length} of {MAX_READING_ROWS} periods · units in{" "}
                {unit}
              </span>
            </div>

            {invalidRows.map(({ row, index }) => (
              <p className="field-error" key={row.rowId}>
                <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
                {readingPeriodLabel(index)}: {row.message ?? "Check this period."}
              </p>
            ))}

            {errors.readings ? (
              <p className="field-error">
                <CircleAlert size={12} strokeWidth={2} aria-hidden="true" />
                {errors.readings}
              </p>
            ) : null}

            <div className="assessment-summary" aria-live="polite">
              <div className="assessment-summary-head">
                <div>
                  <span className="assessment-summary-kicker">
                    Highest per-day consumption
                  </span>
                  <strong>
                    {liveBest && liveBest.perDay !== null
                      ? `${formatQuantity(liveBest.perDay)} ${shownUnit}/day`
                      : "Waiting for meter readings"}
                  </strong>
                </div>
                {liveBest ? (
                  <span className="basis-badge">Selected</span>
                ) : (
                  <span className="basis-badge">—</span>
                )}
              </div>

              <p>
                {liveBest && liveAssessment
                  ? `${readingPeriodLabel(liveAssessment.selectedIndex)}${
                      liveBest.units !== null && liveBest.days !== null
                        ? ` · ${formatQuantity(
                            liveBest.units,
                          )} ${shownUnit} over ${formatQuantity(liveBest.days)} days`
                        : ""
                    }. This is the highest of ${liveRows.filter(
                      (row) => row.state === "valid",
                    ).length} complete period(s) and is applied to the ${
                      activeSundryType === "normal"
                        ? "billing period"
                        : "defective period"
                    }.`
                  : "Enter both dates and both meter readings for at least one correctly metered period."}
              </p>

              <div className="assessment-summary-meta">
                <div>
                  <span>
                    {activeSundryType === "normal"
                      ? "Billing days"
                      : "Defective days"}
                  </span>
                  <strong>
                    {liveDays !== null && liveDays > 0
                      ? formatQuantity(liveDays)
                      : "—"}
                  </strong>
                </div>
                <div>
                  <span>Complete periods</span>
                  <strong>
                    {liveRows.filter((row) => row.state === "valid").length}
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
          </fieldset>
        </div>

        <div className="card-body assessment-billing">
          <fieldset className="form-section">
            <legend className="form-section-title">Tariff</legend>
            <p className="form-section-note">
              The assessed units are billed with the tariff in force for each
              part of the{" "}
              {activeSundryType === "normal"
                ? "billing period"
                : "defective period"}
              , including electricity duty, MC and fixed charges.
            </p>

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
              {controlledSundryType === undefined ? (
                <div className="field">
                  <label
                    className="field-label"
                    htmlFor="defective-sundry-type"
                  >
                    Sundry type
                  </label>
                  <div className="select-wrap">
                    <select
                      id="defective-sundry-type"
                      className="control"
                      value={activeSundryType}
                      onChange={(event) =>
                        handleSundryTypeChange(
                          event.target.value as SundryType,
                        )
                      }
                    >
                      <option value="normal">Normal</option>
                      <option value="enforcement">Enforcement</option>
                      <option value="revision">Revision</option>
                    </select>
                    <ChevronDown
                      size={16}
                      strokeWidth={1.8}
                      aria-hidden="true"
                    />
                  </div>
                </div>
              ) : null}

              {activeSundryType === "enforcement" ? (
                <div className="field">
                  <label
                    className="field-label"
                    htmlFor="defective-enforcement-percent"
                  >
                    Enforcement percentage
                  </label>
                  <div className="input-group">
                    <input
                      id="defective-enforcement-percent"
                      className="control control-suffix"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={form.enforcementPercent}
                      onChange={(event) =>
                        updateField("enforcementPercent", event.target.value)
                      }
                      aria-invalid={
                        errors.enforcementPercent ? true : undefined
                      }
                      aria-describedby={
                        errors.enforcementPercent
                          ? "defective-enforcement-percent-error"
                          : undefined
                      }
                    />
                    <span className="affix affix-suffix">%</span>
                  </div>
                  {errors.enforcementPercent ? (
                    <p
                      className="field-error"
                      id="defective-enforcement-percent-error"
                    >
                      <CircleAlert
                        size={12}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      {errors.enforcementPercent}
                    </p>
                  ) : (
                    <p className="form-section-note">
                      Meter slow by this percentage. Units are billed as
                      assessed units ÷ (100 − percentage) × 100.
                    </p>
                  )}
                </div>
              ) : null}

              {activeSundryType === "revision" ? (
                <div className="field">
                  <label
                    className="field-label"
                    htmlFor="defective-revision-units"
                  >
                    Revised units
                  </label>
                  <div className="input-group">
                    <input
                      id="defective-revision-units"
                      className="control control-suffix"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={form.revisionUnits}
                      onChange={(event) =>
                        updateField("revisionUnits", event.target.value)
                      }
                      aria-invalid={errors.revisionUnits ? true : undefined}
                      aria-describedby={
                        errors.revisionUnits
                          ? "defective-revision-units-error"
                          : undefined
                      }
                    />
                    <span className="affix affix-suffix">{unit}</span>
                  </div>
                  {errors.revisionUnits ? (
                    <p
                      className="field-error"
                      id="defective-revision-units-error"
                    >
                      <CircleAlert
                        size={12}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      {errors.revisionUnits}
                    </p>
                  ) : (
                    <p className="form-section-note">
                      These units are billed instead of the assessed units.
                    </p>
                  )}
                </div>
              ) : null}
            </div>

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
                <label className="field-label" htmlFor="defective-mf">
                  Multiplying factor (MF)
                </label>
                <input
                  id="defective-mf"
                  className="control"
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={form.mf}
                  onChange={(event) => updateField("mf", event.target.value)}
                  placeholder="Optional"
                  onBlur={() => {
                    if (
                      form.mf.trim() !== "" &&
                      parseAmount(form.mf) <= 0
                    ) {
                      updateField("mf", "");
                    }
                  }}
                  aria-invalid={errors.mf ? true : undefined}
                  aria-describedby={errors.mf ? "defective-mf-error" : undefined}
                />
                {errors.mf ? (
                  <p className="field-error" id="defective-mf-error">
                    <CircleAlert
                      size={12}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    {errors.mf}
                  </p>
                ) : (
                  <p className="form-section-note">
                    Multiplies the meter readings. Default is 1.
                  </p>
                )}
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
                  {activeSundryType === "normal"
                    ? "Assessed consumption for this period"
                    : "Billed consumption for this period"}
                </span>
                <div
                  className={`readout${liveUnits === null ? " is-empty" : ""}`}
                >
                  <strong>
                    {liveUnits !== null ? formatQuantity(liveUnits) : "—"}
                  </strong>
                  <span className="readout-unit">{unit}</span>
                </div>
                {activeSundryType !== "normal" && liveBaseUnits !== null ? (
                  <p className="form-section-note">
                    Base assessment: {formatQuantity(liveBaseUnits)} {unit}
                  </p>
                ) : null}
              </div>
            </div>
          </fieldset>
        </div>

        <div className="form-actions">
          <button
            className="btn btn-ghost"
            type="button"
            onClick={handleReset}
            title="Clear credentials, readings and result for a new case"
          >
            <RotateCcw size={15} strokeWidth={1.8} aria-hidden="true" />
            Reset page
          </button>
          <button className="btn btn-primary" type="submit">
            <Calculator size={15} strokeWidth={1.8} aria-hidden="true" />
            Calculate assessed bill
          </button>
        </div>
      </form>

      <aside className="result-column" aria-label="Defective-meter estimate">
        <div className="print-only print-case">
          <span>CPDL sundry billing</span>
          <strong>
            Sundry type:{" "}
            {sundryTypeLabel(
              activeSundryType,
              parseAmount(form.enforcementPercent),
            )}
          </strong>
        </div>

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
                ? `${formatQuantity(estimate.units)} ${
                    estimate.unit
                  } billed${
                    activeSundryType === "normal"
                      ? ""
                      : ` · ${sundryTypeLabel(
                          activeSundryType,
                          parseAmount(form.enforcementPercent),
                        )}`
                  } at ${formatQuantity(
                    estimate.assessment.perDayUnits,
                  )} ${estimate.unit}/day over ${estimate.assessment.defectiveDays} days.`
                : "Enter the billing period and meter readings to generate the assessed bill."}
            </p>

            <div className="estimate-meta">
              <div>
                <span>Days</span>
                <strong>
                  {hasEstimate
                    ? formatQuantity(estimate.assessment.defectiveDays)
                    : liveDays ?? "—"}
                </strong>
              </div>
              <div>
                <span>Per day</span>
                <strong>
                  {hasEstimate
                    ? `${formatQuantity(
                        estimate.assessment.perDayUnits,
                      )} ${estimate.unit}`
                    : liveBest !== null
                      ? `${formatQuantity(liveBest.perDay ?? 0)} ${shownUnit}`
                      : "—"}
                </strong>
              </div>
              <div>
                <span>
                  {activeSundryType === "normal" ? "Assessed units" : "Billed units"}
                </span>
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
              <span>Applied per-day consumption</span>
              <strong>
                {assessment
                  ? `${formatQuantity(assessment.perDayUnits)} ${shownUnit}/day`
                  : "No assessment yet"}
              </strong>
              <p>
                {assessment
                  ? `${readingPeriodLabel(assessment.selectedIndex)} · ${formatQuantity(
                      assessment.defectiveDays,
                    )} days at the highest per-day rate.`
                  : "The highest per-day consumption from the reading periods is applied to the billing period."}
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
                  <span className="line-item-label">MC</span>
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
                <span>Per-day consumption</span>
                <strong>
                  {formatQuantity(estimate.assessment.perDayUnits)}{" "}
                  {estimate.unit}/day
                </strong>
              </div>
              <div>
                <span>
                  {activeSundryType === "normal"
                    ? "Billing period"
                    : "Defective period"}
                </span>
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
              <div>
                <span>Sundry type</span>
                <strong>
                  {sundryTypeLabel(
                    activeSundryType,
                    parseAmount(form.enforcementPercent),
                  )}
                </strong>
              </div>
              {form.mf.trim() !== "" ? (
                <div>
                  <span>Multiplying factor (MF)</span>
                  <strong>{formatQuantity(parseAmount(form.mf))}</strong>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      </aside>

      <BillBreakup estimate={estimate} />

      <section className="card assessment-card">
        <div className="card-head">
          <div className="card-heading">
            <span className="card-index">03</span>
            <div>
              <h2>Per-day assessment</h2>
              <p className="card-sub">
                How the highest per-day consumption was applied to the{" "}
                {activeSundryType === "normal"
                  ? "billing period"
                  : "defective period"}
                .
              </p>
            </div>
          </div>
        </div>

        {hasEstimate ? (
          <div className="assessment-card-body">
            <div className="table-wrap">
              <table className="data-table assessment-table">
                <thead>
                  <tr>
                    <th scope="col">Base period</th>
                    <th scope="col">Metered period</th>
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
                  {estimate.assessment.rows.map((row, index) => {
                    const selected =
                      index === estimate.assessment.selectedIndex;
                    const sourceRow = form.rows[index];

                    return (
                      <tr
                        key={row.rowId}
                        className={selected ? "is-selected" : undefined}
                      >
                        <td className="reading-base">
                          {readingPeriodLabel(index)}
                        </td>
                        <td>
                          {sourceRow && sourceRow.from && sourceRow.to
                            ? `${formatDate(sourceRow.from)} – ${formatDate(
                                sourceRow.to,
                              )}`
                            : "Not entered"}
                        </td>
                        <td className="num">
                          {row.days !== null ? formatQuantity(row.days) : "—"}
                        </td>
                        <td className="num">
                          {row.units !== null
                            ? formatQuantity(row.units)
                            : "—"}
                        </td>
                        <td className="num">
                          {row.perDay !== null
                            ? formatQuantity(row.perDay)
                            : "—"}
                        </td>
                        <td>
                          {selected ? (
                            <span className="basis-badge">Highest</span>
                          ) : (
                            readingStatus(row, false)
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
                <span>Selected per-day consumption</span>
                <strong>
                  {formatQuantity(estimate.assessment.perDayUnits)}{" "}
                  {estimate.unit}/day
                </strong>
              </div>
              <div>
                <span>Days</span>
                <strong>
                  {formatQuantity(estimate.assessment.defectiveDays)}
                </strong>
              </div>
              <div>
                <span>
                  {activeSundryType === "normal"
                    ? "Assessed units for the period"
                    : "Base assessed units"}
                </span>
                <strong>
                  {formatQuantity(estimate.assessment.assessedUnits)}{" "}
                  {estimate.unit}
                </strong>
              </div>
              {activeSundryType !== "normal" ? (
                <div>
                  <span>Billed units</span>
                  <strong>
                    {formatQuantity(estimate.units)} {estimate.unit}
                  </strong>
                </div>
              ) : null}
            </div>

            <p className="assessment-footnote">
              The highest per-day consumption is multiplied by every day of the{" "}
              {activeSundryType === "normal"
                ? "billing period"
                : "defective period"}
              .
            </p>
          </div>
        ) : (
          <div className="card-body">
            <p className="assessment-placeholder">
              Complete the calculation to see the per-day consumption of each
              reading period and which one was applied to the{" "}
              {activeSundryType === "normal"
                ? "billing period"
                : "defective period"}
              .
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
