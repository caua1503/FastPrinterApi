import type { StatusTone } from "../components/ui/StatusBadge";
import type {
  ForecastSource,
  PlannedAction,
  SupplyLevel,
  VisitResolvedReason,
} from "../types";

export const SUPPLY_LEVEL_LABELS: Record<SupplyLevel, string> = {
  ok: "OK",
  low: "Baixo",
  critical_running: "Crítico — ainda roda",
  empty: "Esgotado",
};

export const SUPPLY_LEVEL_TONES: Record<SupplyLevel, StatusTone> = {
  ok: "ok",
  low: "warn",
  critical_running: "danger",
  empty: "danger",
};

export const PLANNED_ACTION_LABELS: Record<PlannedAction, string> = {
  none: "Sem retorno",
  recheck: "Reverificar",
  refill: "Trocar toner / Recarga",
  maintenance: "Manutenção",
};

export const RESOLVED_REASON_LABELS: Record<VisitResolvedReason, string> = {
  manual: "Concluída manualmente",
  new_visit: "Nova visita",
  refill: "Recarga registrada",
  maintenance: "Manutenção registrada",
};

export const FORECAST_SOURCE_LABELS: Record<ForecastSource, string> = {
  visit: "Visita",
  system: "Sistema",
  manual: "Técnico",
};

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayIso(): string {
  return toIsoDate(new Date());
}

export function parseIsoDate(value: string): Date {
  const [year = 0, month = 1, day = 1] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatDateBr(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export function formatDayMonth(value: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[2]}/${match[1]}` : value;
}

export function addDaysSkippingWeekend(baseIso: string, days: number): string {
  const date = parseIsoDate(baseIso);
  date.setDate(date.getDate() + days);
  const weekday = date.getDay();
  if (weekday === 6) date.setDate(date.getDate() + 2);
  if (weekday === 0) date.setDate(date.getDate() + 1);
  return toIsoDate(date);
}

export function diffInDays(targetIso: string, baseIso: string = todayIso()): number {
  const msPerDay = 86_400_000;
  return Math.round((parseIsoDate(targetIso).getTime() - parseIsoDate(baseIso).getTime()) / msPerDay);
}

export function isVisitOverdue(nextActionDate: string | null | undefined): boolean {
  return !!nextActionDate && diffInDays(nextActionDate) < 0;
}

export function describePendingVisit(
  plannedAction: PlannedAction,
  nextActionDate: string
): { label: string; tone: StatusTone } {
  const days = diffInDays(nextActionDate);
  if (days < 0) return { label: "Atrasada", tone: "danger" };
  if (plannedAction === "refill" && days === 1) return { label: "Trocar amanhã", tone: "warn" };
  if (plannedAction === "refill" && days === 0) return { label: "Trocar hoje", tone: "warn" };
  const prefix = plannedAction === "refill" ? "Trocar" : PLANNED_ACTION_LABELS[plannedAction];
  return { label: `${prefix} ${formatDayMonth(nextActionDate)}`, tone: days === 0 ? "warn" : "info" };
}

