import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ClipboardCheck,
  Droplets,
  Plus,
  Printer as PrinterIcon,
  RefreshCw,
  Trash2,
  Wrench,
} from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useAlertsCount } from "../context/AlertsCountContext";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import {
  initialAlertHistory,
  initialDepartments,
  initialMaintenanceHistory,
  initialMaintenanceInfo,
  initialPrintersApi,
  initialRefillHistory,
  initialSupplies,
  initialSupplyTypes,
  getPreviewDashboardVisitData,
} from "../data/mockData";
import { cn } from "../lib/utils";
import { ApiError, fetchDashboardSummary } from "../services/api";
import { listDepartments } from "../services/departments";
import {
  listMaintenanceHistory,
  listRefillHistory,
  resolvePrinterVisit,
} from "../services/history";
import {
  FORECAST_SOURCE_LABELS,
  PLANNED_ACTION_LABELS,
  SUPPLY_LEVEL_LABELS,
  SUPPLY_LEVEL_TONES,
  formatDateBr,
  isVisitOverdue,
} from "../lib/visits";
import { listPrinterMaintenanceInfo } from "../services/maintenance";
import { listPrinters } from "../services/printers";
import { listSupplies, listSupplyTypes } from "../services/supplies";
import type {
  Alerta,
  DashboardSummary,
  Department,
  MaintenanceHistory,
  Printer,
  PrinterApi,
  PrinterMaintenanceInfoItem,
  PrinterStatus,
  Recarga,
  Supply,
  SupplyType,
} from "../types";
import { Button } from "../components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { EmptyState } from "../components/ui/EmptyState";
import { KpiCard } from "../components/ui/KpiCard";
import { Badge, type StatusTone } from "../components/ui/StatusBadge";
import { UnderlineTabs, type TabItem } from "../components/ui/Tabs";
import {
  MaintenanceServiceModal,
  RefillServiceModal,
  TrashServiceModal,
  VisitServiceModal,
} from "../components/services/ServiceModals";

interface DashboardPageProps {
  printers?: Printer[];
  recargas?: Recarga[];
  alertas?: Alerta[];
}

type ActivityTab = "refills" | "maintenance";
type HealthTab = "departments" | "supplies";
type ForecastTab = "manual" | "forecasts";

interface ActivityRow {
  key: string;
  printerName: string;
  departmentName: string;
  date: string;
  badgeLabel: string;
  badgeTone: StatusTone;
}

interface AlertRow {
  id: number;
  printerName: string;
  description: string;
  dotClass: string;
  relativeTime: string;
}

interface ForecastRow {
  printerId: number;
  printerName: string;
  departmentName: string;
  deadlineLabel: string | null;
  deadlineTone: StatusTone;
  cleaningPct: number | null;
  urgencyScore: number;
}

const ACTIVITY_TABS: TabItem<ActivityTab>[] = [
  { value: "refills", label: "Últimas recargas" },
  { value: "maintenance", label: "Manutenções recentes" },
];

const HEALTH_TABS: TabItem<HealthTab>[] = [
  { value: "departments", label: "Saúde por departamento" },
  { value: "supplies", label: "Suprimentos" },
];

const FORECAST_BASE_TABS: TabItem<ForecastTab>[] = [
  { value: "manual", label: "Visitas técnicas" },
  { value: "forecasts", label: "Previsões" },
];

const STATUS_TONES: Record<string, StatusTone> = {
  excelente: "ok",
  excellent: "ok",
  bom: "info",
  good: "info",
  regular: "warn",
  ruim: "warn",
  poor: "warn",
  "em manutencao": "warn",
  "in maintenance": "warn",
  "parada s/ defeito": "warn",
  "stopped without defect": "warn",
  critico: "danger",
  critical: "danger",
  pessimo: "danger",
  terrible: "danger",
  "parada c/ defeito": "danger",
  "stopped with defect": "danger",
  "nao disponivel": "neutral",
  unavailable: "neutral",
};

const ALERT_DOT_CLASSES: Record<string, string> = {
  critico: "bg-[var(--status-danger)]",
  critical: "bg-[var(--status-danger)]",
  danger: "bg-[var(--status-danger)]",
  erro: "bg-[var(--status-danger)]",
  error: "bg-[var(--status-danger)]",
  urgente: "bg-[var(--status-danger)]",
  limpeza_urgente: "bg-[var(--status-danger)]",
  ruim: "bg-[var(--status-warn)]",
  warn: "bg-[var(--status-warn)]",
  warning: "bg-[var(--status-warn)]",
  alerta: "bg-[var(--status-warn)]",
  atencao: "bg-[var(--status-warn)]",
  troca_programada: "bg-[var(--status-warn)]",
  visita_pendente: "bg-[var(--status-warn)]",
  recarga_proxima: "bg-[var(--status-warn)]",
  solicitacao_recarga: "bg-[var(--status-warn)]",
  solicitacao_manutencao: "bg-[var(--status-warn)]",
  bom: "bg-[var(--status-info)]",
  info: "bg-[var(--status-info)]",
  excelente: "bg-[var(--status-ok)]",
  ok: "bg-[var(--status-ok)]",
  success: "bg-[var(--status-ok)]",
};

const ALERT_DEFAULT_LABELS: Record<string, string> = {
  limpeza_urgente: "Limpeza urgente necessária",
  critico: "Status crítico registrado",
  critical: "Status crítico registrado",
  alerta: "Alerta operacional",
  atencao: "Requer atenção",
  troca_programada: "Troca programada",
  visita_pendente: "Visita pendente",
  recarga_proxima: "Recarga próxima",
  solicitacao_recarga: "Solicitação de recarga",
  solicitacao_manutencao: "Solicitação de manutenção",
  info: "Registro informativo",
};

function normalizeKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getStatusTone(status: string): StatusTone {
  return STATUS_TONES[normalizeKey(status)] ?? "neutral";
}

function getStatusBucket(status: string): "ok" | "info" | "warn" | "danger" | "neutral" {
  const tone = getStatusTone(status);
  if (tone === "ok") return "ok";
  if (tone === "info") return "info";
  if (tone === "warn") return "warn";
  if (tone === "danger") return "danger";
  return "neutral";
}

function getAlertDotClass(alertType: string): string {
  return ALERT_DOT_CLASSES[normalizeKey(alertType)] ?? "bg-[var(--status-warn)]";
}

function getMaintenanceTone(eventType: string): StatusTone {
  const normalized = normalizeKey(eventType);
  if (normalized.includes("corretiv")) return "warn";
  if (normalized.includes("preventiv")) return "info";
  if (normalized.includes("emerg") || normalized.includes("crit")) return "danger";
  return "neutral";
}

function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match?.[1] || !match[2] || !match[3]) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatTimeHHMM(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function getMonthStartIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}-01`;
}

function parseLocalDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match?.[1] && match[2] && match[3]) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function daysUntil(value: string): number | null {
  const target = parseLocalDate(value);
  if (!target) return null;
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetMidnight = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  return Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / 86_400_000);
}

function formatRelativeTime(value: string): string {
  const diffDays = daysUntil(value);
  if (diffDays === null) return value;
  const elapsed = -diffDays;
  if (elapsed <= 0) return "Hoje";
  if (elapsed === 1) return "Ontem";
  if (elapsed < 30) return `há ${elapsed} dias`;
  return formatDate(value);
}

function formatForecastDeadline(nextRefill: string | null): {
  label: string;
  tone: "danger" | "warn" | "neutral";
} | null {
  if (!nextRefill) return null;
  const days = daysUntil(nextRefill);
  if (days === null) return null;
  if (days < 0) return { label: "Atrasada", tone: "danger" };
  if (days === 0) return { label: "Recarga hoje", tone: "danger" };
  if (days === 1) return { label: "Recarga em 1 dia", tone: "danger" };
  if (days <= 7) return { label: `Recarga em ${days} dias`, tone: "warn" };
  return { label: `Recarga em ${days} dias`, tone: "neutral" };
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Carregando dashboard">
      <div className="flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="h-4 w-56 max-w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
        <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto sm:items-center">
          <div className="h-8 w-full sm:w-24 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-8 w-full sm:w-28 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl p-3.5 sm:px-[18px] sm:py-4 space-y-3 min-w-0"
          >
            <div className="h-3 w-24 rounded bg-[var(--bg-subtle)] animate-pulse" />
            <div className="h-7 w-16 rounded bg-[var(--bg-subtle)] animate-pulse" />
            <div className="h-3 w-28 max-w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-4">
        <Card className="min-w-0">
          <CardHeader>
            <div className="h-4 w-44 rounded bg-[var(--bg-subtle)] animate-pulse" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-4 w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
            ))}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <div className="h-4 w-28 rounded bg-[var(--bg-subtle)] animate-pulse" />
          </CardHeader>
          <CardContent className="space-y-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="h-4 w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-3 w-24 rounded bg-[var(--bg-subtle)] animate-pulse" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="min-w-0">
          <CardHeader>
            <div className="h-4 w-36 rounded bg-[var(--bg-subtle)] animate-pulse" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-8 w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
            ))}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <div className="h-4 w-40 rounded bg-[var(--bg-subtle)] animate-pulse" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="h-6 w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function DashboardPage({
  printers: fallbackPrinters = [],
  recargas: _fallbackRecargas = [],
  alertas: _fallbackAlertas = [],
}: DashboardPageProps) {
  const { hasRole } = useAuth();
  const { navigateToPage } = useRouter();
  const { pendingCount, acknowledgedIds, acknowledgeAlert, refreshAlertsCount } = useAlertsCount();

  const canRegister = hasRole("member");

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [maintenanceInfo, setMaintenanceInfo] = useState<PrinterMaintenanceInfoItem[]>(() =>
    isPreviewMode ? initialMaintenanceInfo : []
  );
  const [apiPrinters, setApiPrinters] = useState<PrinterApi[]>(() =>
    isPreviewMode ? initialPrintersApi : []
  );
  const [departments, setDepartments] = useState<Department[]>(() =>
    isPreviewMode ? initialDepartments : []
  );
  const [supplies, setSupplies] = useState<Supply[]>(() =>
    isPreviewMode ? initialSupplies : []
  );
  const [supplyTypes, setSupplyTypes] = useState<SupplyType[]>(() =>
    isPreviewMode ? initialSupplyTypes : []
  );
  const [maintenanceHistory, setMaintenanceHistory] = useState<MaintenanceHistory[]>(() =>
    isPreviewMode ? initialMaintenanceHistory : []
  );
  const [monthlyRefillsTotal, setMonthlyRefillsTotal] = useState<number | null>(() => {
    if (!isPreviewMode) return null;
    const monthPrefix = getMonthStartIso().slice(0, 7);
    const inMonth = initialRefillHistory.filter((item) => item.date.startsWith(monthPrefix)).length;
    return inMonth > 0 ? inMonth : initialRefillHistory.length;
  });

  const [loading, setLoading] = useState(!isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(() =>
    isPreviewMode ? new Date() : null
  );

  const [activityTab, setActivityTab] = useState<ActivityTab>("refills");
  const [healthTab, setHealthTab] = useState<HealthTab>("departments");
  const [forecastPulse, setForecastPulse] = useState(false);
  const [forecastTab, setForecastTab] = useState<ForecastTab>("manual");
  const [activeServiceModal, setActiveServiceModal] = useState<
    "refill" | "trash" | "maintenance" | "visit" | null
  >(null);
  const [resolvingVisitId, setResolvingVisitId] = useState<number | null>(null);
  const [visitActionError, setVisitActionError] = useState<string | null>(null);
  const [previewVisitData, setPreviewVisitData] = useState(() =>
    isPreviewMode ? getPreviewDashboardVisitData() : null
  );

  const [registerMenuOpen, setRegisterMenuOpen] = useState(false);
  const registerMenuRef = useRef<HTMLDivElement>(null);
  const registerTriggerRef = useRef<HTMLButtonElement>(null);

  const abortRef = useRef<AbortController | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadDashboard = useCallback(async (isInitial: boolean) => {
    if (isPreviewMode) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError(null);

    const monthStart = getMonthStartIso();
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const ninetyDaysAgo = new Date(today);
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
    const maintenanceStart = `${ninetyDaysAgo.getFullYear()}-${String(ninetyDaysAgo.getMonth() + 1).padStart(2, "0")}-${String(ninetyDaysAgo.getDate()).padStart(2, "0")}`;

    try {
      const summaryPromise = fetchDashboardSummary(controller.signal);

      if (!canRegister) {
        const summaryRes = await Promise.allSettled([summaryPromise]);
        if (controller.signal.aborted) return;
        const first = summaryRes[0];
        if (first.status === "fulfilled") {
          setSummary(first.value);
          setLastUpdated(new Date());
        } else {
          const reason = first.reason;
          if (reason instanceof DOMException && reason.name === "AbortError") {
            return;
          }
          const message =
            reason instanceof ApiError && reason.detail.trim()
              ? reason.detail
              : "Não foi possível carregar os dados do dashboard.";
          setError(message);
        }
        setMonthlyRefillsTotal(null);
        return;
      }

      const [
        summaryRes,
        maintenanceInfoRes,
        printersRes,
        departmentsRes,
        suppliesRes,
        supplyTypesRes,
        maintenanceHistoryRes,
        refillHistoryRes,
      ] = await Promise.allSettled([
        summaryPromise,
        listPrinterMaintenanceInfo(controller.signal),
        listPrinters(undefined, controller.signal),
        listDepartments(controller.signal),
        listSupplies(controller.signal),
        listSupplyTypes(controller.signal),
        listMaintenanceHistory(
          {
            time_start: maintenanceStart,
            time_end: todayIso,
            limit: 10,
            offset: 0,
            order_by: "desc",
          },
          controller.signal
        ),
        listRefillHistory(
          { time_start: monthStart, time_end: todayIso, limit: 100, offset: 0, order_by: "desc" },
          controller.signal
        ),
      ]);

      if (controller.signal.aborted) return;

      if (summaryRes.status === "fulfilled") {
        setSummary(summaryRes.value);
        setLastUpdated(new Date());
      } else {
        const reason = summaryRes.reason;
        if (reason instanceof DOMException && reason.name === "AbortError") {
          return;
        }
        const message =
          reason instanceof ApiError && reason.detail.trim()
            ? reason.detail
            : "Não foi possível carregar os dados do dashboard.";
        setError(message);
      }

      if (maintenanceInfoRes.status === "fulfilled") {
        setMaintenanceInfo(maintenanceInfoRes.value);
      }
      if (printersRes.status === "fulfilled") {
        setApiPrinters(printersRes.value);
      }
      if (departmentsRes.status === "fulfilled") {
        setDepartments(departmentsRes.value);
      }
      if (suppliesRes.status === "fulfilled") {
        setSupplies(suppliesRes.value);
      }
      if (supplyTypesRes.status === "fulfilled") {
        setSupplyTypes(supplyTypesRes.value);
      }
      if (maintenanceHistoryRes.status === "fulfilled") {
        setMaintenanceHistory(maintenanceHistoryRes.value.historys);
      }
      if (refillHistoryRes.status === "fulfilled") {
        setMonthlyRefillsTotal(refillHistoryRes.value.total);
      } else {
        setMonthlyRefillsTotal(null);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [canRegister]);

  useEffect(() => {
    if (!isPreviewMode) {
      void loadDashboard(true);
    }
    return () => {
      abortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
      if (pulseTimerRef.current) {
        clearTimeout(pulseTimerRef.current);
      }
    };
  }, [loadDashboard]);

  useEffect(() => {
    if (!registerMenuOpen) return;

    const firstItem = registerMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    firstItem?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setRegisterMenuOpen(false);
        registerTriggerRef.current?.focus();
      } else if (event.key === "Tab") {
        setRegisterMenuOpen(false);
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      if (
        registerMenuRef.current &&
        !registerMenuRef.current.contains(event.target as Node)
      ) {
        setRegisterMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [registerMenuOpen]);

  const handleRegisterMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | null = null;

    if (event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
    } else if (event.key === "ArrowUp") {
      nextIndex = currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex]?.focus();
    }
  };

  const refreshVisits = useCallback(() => {
    if (isPreviewMode) {
      setPreviewVisitData(getPreviewDashboardVisitData());
      return;
    }
    void loadDashboard(false);
    void refreshAlertsCount();
  }, [loadDashboard, refreshAlertsCount]);

  const handleServiceSaved = () => {
    setActiveServiceModal(null);
    refreshVisits();
  };

  const handleResolveVisit = async (visitId: number) => {
    setResolvingVisitId(visitId);
    setVisitActionError(null);
    try {
      await resolvePrinterVisit(visitId);
      refreshVisits();
    } catch (err) {
      setVisitActionError(
        err instanceof ApiError && err.detail.trim()
          ? err.detail
          : "Não foi possível concluir a visita."
      );
    } finally {
      setResolvingVisitId(null);
    }
  };

  const handleRefresh = () => {
    if (isPreviewMode) {
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
      setRefreshing(true);
      previewTimerRef.current = setTimeout(() => {
        setRefreshing(false);
        setLastUpdated(new Date());
      }, 300);
      return;
    }

    void loadDashboard(!summary);
    void refreshAlertsCount();
  };

  const printerById = useMemo(() => {
    const map = new Map<number, PrinterApi>();
    for (const printer of apiPrinters) {
      map.set(printer.id, printer);
    }
    return map;
  }, [apiPrinters]);

  const supplyById = useMemo(() => {
    const map = new Map<number, Supply>();
    for (const supply of supplies) {
      map.set(supply.id, supply);
    }
    return map;
  }, [supplies]);

  const supplyTypeNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const st of supplyTypes) {
      map.set(st.id, st.name);
    }
    return map;
  }, [supplyTypes]);

  const fleetStats = useMemo(() => {
    let excellentCount = 0;
    let infoCount = 0;
    let warnCount = 0;
    let dangerCount = 0;
    let neutralCount = 0;

    if (isPreviewMode) {
      for (const printer of apiPrinters) {
        const bucket = getStatusBucket(printer.status_id.name);
        if (bucket === "ok") excellentCount += 1;
        else if (bucket === "info") infoCount += 1;
        else if (bucket === "warn") warnCount += 1;
        else if (bucket === "danger") dangerCount += 1;
        else neutralCount += 1;
      }
      if (apiPrinters.length === 0 && fallbackPrinters.length > 0) {
        const countLegacy = (st: PrinterStatus) =>
          fallbackPrinters.filter((p) => p.status === st).length;
        excellentCount = countLegacy("excelente");
        infoCount = countLegacy("bom");
        warnCount = countLegacy("ruim");
        dangerCount = countLegacy("critico");
      }
    } else if (summary && summary.printers_by_status.length > 0) {
      for (const item of summary.printers_by_status) {
        const bucket = getStatusBucket(item.status);
        if (bucket === "ok") excellentCount += item.count;
        else if (bucket === "info") infoCount += item.count;
        else if (bucket === "warn") warnCount += item.count;
        else if (bucket === "danger") dangerCount += item.count;
        else neutralCount += item.count;
      }
    } else if (apiPrinters.length > 0) {
      for (const printer of apiPrinters) {
        const bucket = getStatusBucket(printer.status_id.name);
        if (bucket === "ok") excellentCount += 1;
        else if (bucket === "info") infoCount += 1;
        else if (bucket === "warn") warnCount += 1;
        else if (bucket === "danger") dangerCount += 1;
        else neutralCount += 1;
      }
    }

    const okCount = excellentCount + infoCount;
    const computedTotal = okCount + warnCount + dangerCount + neutralCount;
    const totalPrinters = isPreviewMode
      ? computedTotal
      : summary?.total_printers ?? computedTotal;
    const operationalPct = totalPrinters > 0 ? Math.round((okCount / totalPrinters) * 100) : 0;
    const okPct = totalPrinters > 0 ? (excellentCount / totalPrinters) * 100 : 0;
    const infoPct = totalPrinters > 0 ? (infoCount / totalPrinters) * 100 : 0;
    const warnPct = totalPrinters > 0 ? (warnCount / totalPrinters) * 100 : 0;
    const dangerPct = totalPrinters > 0 ? (dangerCount / totalPrinters) * 100 : 0;

    return {
      totalPrinters,
      okCount,
      excellentCount,
      infoCount,
      warnCount,
      dangerCount,
      attentionCount: warnCount + dangerCount,
      operationalPct,
      okPct,
      infoPct,
      warnPct,
      dangerPct,
    };
  }, [apiPrinters, fallbackPrinters, summary]);

  const departmentsCount = useMemo(() => {
    if (departments.length > 0) return departments.length;
    const ids = new Set<number>();
    for (const printer of apiPrinters) {
      ids.add(printer.department_id.id);
    }
    return ids.size;
  }, [departments.length, apiPrinters]);

  const forecastItems = useMemo<ForecastRow[]>(() => {
    return maintenanceInfo
      .map((item) => {
        const printer = printerById.get(item.printer_id);
        const printerName = printer?.name ?? `Impressora #${item.printer_id}`;
        const departmentName = item.department_id?.name ?? printer?.department_id.name ?? "—";
        const refillDeadline = formatForecastDeadline(item.next_refill);
        const refillDays = item.next_refill ? daysUntil(item.next_refill) : null;
        const hasCleaningData = item.next_cleaning !== null || (item.cleaning_percentage ?? 0) > 0;
        const cleaningPct = hasCleaningData ? Math.round(item.cleaning_percentage ?? 0) : null;

        let deadlineLabel: string | null = refillDeadline?.label ?? null;
        let deadlineTone: StatusTone = refillDeadline?.tone ?? "neutral";

        if (cleaningPct !== null && cleaningPct >= 85 && (refillDays === null || refillDays > 1)) {
          deadlineLabel = "Limpeza urgente";
          deadlineTone = "danger";
        } else if (!deadlineLabel && cleaningPct !== null) {
          deadlineLabel = `Lixeira em ${cleaningPct}%`;
          deadlineTone = cleaningPct >= 60 ? "warn" : "info";
        }

        let urgencyScore = 9999;
        if (refillDays !== null) {
          urgencyScore = Math.min(urgencyScore, refillDays);
        }
        if (cleaningPct !== null && cleaningPct >= 80) {
          urgencyScore = Math.min(urgencyScore, 100 - cleaningPct - 10);
        }
        if (item.refill_percentage >= 80) {
          urgencyScore = Math.min(urgencyScore, 100 - item.refill_percentage);
        }

        return {
          printerId: item.printer_id,
          printerName,
          departmentName,
          deadlineLabel,
          deadlineTone,
          cleaningPct,
          urgencyScore,
        };
      })
      .filter((row) => row.deadlineLabel !== null || row.cleaningPct !== null)
      .sort((a, b) => a.urgencyScore - b.urgencyScore)
      .slice(0, 5);
  }, [maintenanceInfo, printerById]);

  const dueForecastCount = useMemo(() => {
    return maintenanceInfo.filter((item) => {
      const days = item.next_refill ? daysUntil(item.next_refill) : null;
      const refillDueSoon = days !== null && days <= 7;
      const cleaningHigh = (item.cleaning_percentage ?? 0) >= 80;
      const refillPctHigh = (item.refill_percentage ?? 0) >= 80;
      return refillDueSoon || cleaningHigh || refillPctHigh;
    }).length;
  }, [maintenanceInfo]);

  const refillRows = useMemo<ActivityRow[]>(() => {
    if (isPreviewMode) {
      return initialRefillHistory.slice(0, 5).map((item) => {
        const printer = printerById.get(item.printer_id);
        const supply = supplyById.get(item.supply_id);
        const supplyTypeName = supply ? supplyTypeNameById.get(supply.supply_type_id) : undefined;
        const badgeLabel =
          supplyTypeName && supply
            ? `${supplyTypeName} · ${supply.name}`
            : supply?.name ?? item.event_type;

        return {
          key: `refill-${item.id}`,
          printerName: printer?.name ?? `Impressora #${item.printer_id}`,
          departmentName: printer?.department_id.name ?? "—",
          date: formatDate(item.date),
          badgeLabel,
          badgeTone: "neutral",
        };
      });
    }

    return (summary?.recent_refills ?? []).slice(0, 5).map((item) => {
      const printer = printerById.get(item.printer_id);
      const badgeLabel =
        item.supply_type && item.supply_name
          ? `${item.supply_type} · ${item.supply_name}`
          : item.supply_name || item.event_type;
      return {
        key: `refill-${item.id}`,
        printerName: item.printer_name,
        departmentName: printer?.department_id.name ?? "—",
        date: formatDate(item.date),
        badgeLabel,
        badgeTone: "neutral",
      };
    });
  }, [printerById, summary?.recent_refills, supplyById, supplyTypeNameById]);

  const maintenanceRows = useMemo<ActivityRow[]>(() => {
    return maintenanceHistory.slice(0, 5).map((item) => {
      const printer = printerById.get(item.printer_id);
      return {
        key: `maint-${item.id}`,
        printerName: printer?.name ?? `Impressora #${item.printer_id}`,
        departmentName: printer?.department_id.name ?? "—",
        date: formatDate(item.date),
        badgeLabel: item.event_type,
        badgeTone: getMaintenanceTone(item.event_type),
      };
    });
  }, [maintenanceHistory, printerById]);

  const alertRows = useMemo<AlertRow[]>(() => {
    if (isPreviewMode) {
      return initialAlertHistory.slice(0, 4).map((item) => {
        const printer = printerById.get(item.printer_id);
        const fallbackLabel = ALERT_DEFAULT_LABELS[normalizeKey(item.alert_type)] ?? item.alert_type;
        return {
          id: item.id,
          printerName: printer?.name ?? `Impressora #${item.printer_id}`,
          description: item.description?.trim() ? item.description : fallbackLabel,
          dotClass: getAlertDotClass(item.alert_type),
          relativeTime: formatRelativeTime(item.date),
        };
      });
    }

    return (summary?.recent_alerts ?? []).slice(0, 4).map((item) => {
      const fallbackLabel = ALERT_DEFAULT_LABELS[normalizeKey(item.alert_type)] ?? item.alert_type;
      return {
        id: item.id,
        printerName: item.printer_name,
        description: item.description?.trim() ? item.description : fallbackLabel,
        dotClass: getAlertDotClass(item.alert_type),
        relativeTime: formatRelativeTime(item.date),
      };
    });
  }, [printerById, summary?.recent_alerts]);

  const departmentHealthRows = useMemo(() => {
    const groups = new Map<
      number,
      { id: number; name: string; total: number; ok: number; info: number; warn: number; danger: number }
    >();

    for (const dept of departments) {
      groups.set(dept.id, {
        id: dept.id,
        name: dept.name,
        total: 0,
        ok: 0,
        info: 0,
        warn: 0,
        danger: 0,
      });
    }

    for (const printer of apiPrinters) {
      const existing = groups.get(printer.department_id.id) ?? {
        id: printer.department_id.id,
        name: printer.department_id.name,
        total: 0,
        ok: 0,
        info: 0,
        warn: 0,
        danger: 0,
      };
      existing.total += 1;
      const bucket = getStatusBucket(printer.status_id.name);
      if (bucket === "ok") existing.ok += 1;
      else if (bucket === "info") existing.info += 1;
      else if (bucket === "warn") existing.warn += 1;
      else if (bucket === "danger") existing.danger += 1;
      groups.set(existing.id, existing);
    }

    return Array.from(groups.values())
      .filter((g) => g.total > 0)
      .sort((a, b) => b.danger + b.warn - (a.danger + a.warn) || b.total - a.total)
      .slice(0, 6);
  }, [apiPrinters, departments]);

  const supplyUsageRows = useMemo(() => {
    const counts = new Map<
      number,
      { id: number; name: string; subtitle: string; count: number }
    >();

    for (const printer of apiPrinters) {
      const supply = supplyById.get(printer.supply_id.id);
      const typeName = supply ? supplyTypeNameById.get(supply.supply_type_id) : undefined;
      const subtitle = [typeName, supply?.brand].filter(Boolean).join(" · ");

      const existing = counts.get(printer.supply_id.id) ?? {
        id: printer.supply_id.id,
        name: printer.supply_id.name,
        subtitle,
        count: 0,
      };
      existing.count += 1;
      counts.set(existing.id, existing);
    }

    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 6);
  }, [apiPrinters, supplyById, supplyTypeNameById]);

  const monthlyRefillsValue = useMemo<number | string>(() => {
    if (monthlyRefillsTotal !== null) return monthlyRefillsTotal;
    return "—";
  }, [monthlyRefillsTotal]);

  const monthlyRefillsSubtext = useMemo(() => {
    if (monthlyRefillsTotal !== null) {
      return monthlyRefillsTotal === 1
        ? "1 recarga no mês atual"
        : `${monthlyRefillsTotal} recargas no mês atual`;
    }
    if (!canRegister) {
      return "Disponível para membros";
    }
    return "Indisponível no momento";
  }, [monthlyRefillsTotal, canRegister]);

  const visitData = isPreviewMode ? previewVisitData : summary;
  const upcomingVisits = visitData?.upcoming_visits ?? [];
  const overdueVisitsCount = visitData?.overdue_visits_count ?? 0;
  const refillWarnings =
    (isPreviewMode ? previewVisitData?.upcoming_refill_warnings : summary?.upcoming_refill_warnings) ??
    [];
  const forecastTabs = useMemo<TabItem<ForecastTab>[]>(
    () =>
      FORECAST_BASE_TABS.map((tab) =>
        tab.value === "manual" && overdueVisitsCount > 0
          ? { ...tab, count: overdueVisitsCount }
          : tab
      ),
    [overdueVisitsCount]
  );

  const isInitialLoading = !isPreviewMode && loading && !summary;
  const activeActivityRows = activityTab === "refills" ? refillRows : maintenanceRows;
  const maxSupplyCount = supplyUsageRows[0]?.count ?? 1;
  const unreadRecentAlertsCount = alertRows.filter((alert) => !acknowledgedIds.has(alert.id)).length;
  const unreadAlertsCount = Math.max(pendingCount, unreadRecentAlertsCount);

  function handleForecastKpiClick() {
    const target = document.getElementById("previsoes-widget");
    if (!target) {
      if (canRegister) {
        navigateToPage("impressoras");
      }
      return;
    }

    target.scrollIntoView({ behavior: "smooth", block: "center" });
    setForecastPulse(false);
    if (pulseTimerRef.current) {
      clearTimeout(pulseTimerRef.current);
    }
    requestAnimationFrame(() => {
      setForecastPulse(true);
      pulseTimerRef.current = setTimeout(() => {
        setForecastPulse(false);
        pulseTimerRef.current = null;
      }, 900);
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-xs leading-relaxed text-[var(--text-muted)] tabular-nums">
          {fleetStats.totalPrinters} impressora{fleetStats.totalPrinters === 1 ? "" : "s"} ·{" "}
          {departmentsCount} departamento{departmentsCount === 1 ? "" : "s"}
          {lastUpdated ? ` · Atualizado às ${formatTimeHHMM(lastUpdated)}` : ""}
        </p>

        <div
          className={cn(
            canRegister ? "grid grid-cols-2 gap-2 w-full" : "flex w-full",
            "sm:flex sm:w-auto sm:items-center shrink-0"
          )}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing || isInitialLoading}
            aria-busy={refreshing}
            className="w-full sm:w-auto"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin")} aria-hidden="true" />
            <span>Atualizar</span>
          </Button>

          {canRegister && (
            <div ref={registerMenuRef} className="relative w-full sm:w-auto">
              <Button
                ref={registerTriggerRef}
                type="button"
                variant="primary"
                size="sm"
                aria-haspopup="menu"
                aria-expanded={registerMenuOpen}
                onClick={() => setRegisterMenuOpen((prev) => !prev)}
                className="w-full sm:w-auto"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Registrar</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
              </Button>

              {registerMenuOpen && (
                <div
                  role="menu"
                  aria-label="Atalhos de registro"
                  onKeyDown={handleRegisterMenuKeyDown}
                  className="t-dropdown absolute right-0 mt-1.5 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] p-1.5 shadow-sm z-30"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRegisterMenuOpen(false);
                      setActiveServiceModal("refill");
                    }}
                    className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                  >
                    <Droplets className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Recarga / Troca de insumo</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRegisterMenuOpen(false);
                      setActiveServiceModal("trash");
                    }}
                    className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Limpeza de lixeira</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRegisterMenuOpen(false);
                      setActiveServiceModal("maintenance");
                    }}
                    className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                  >
                    <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Manutenção</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRegisterMenuOpen(false);
                      setActiveServiceModal("visit");
                    }}
                    className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Visita técnica</span>
                  </button>
                  <div className="my-1 border-t border-[var(--border-subtle)]" aria-hidden="true" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setRegisterMenuOpen(false);
                      navigateToPage("impressoras");
                    }}
                    className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                  >
                    <PrinterIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Nova impressora</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isInitialLoading ? (
        <DashboardSkeleton />
      ) : (
        <>
          {!isPreviewMode && error && (
            <Card role="alert">
              <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Não foi possível atualizar o dashboard
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{error}</p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadDashboard(!summary)}
                >
                  Tentar novamente
                </Button>
              </CardContent>
            </Card>
          )}

          {(isPreviewMode || summary) && (
            <>
              {refillWarnings.length > 0 && (
                <div
                  role="status"
                  className="rounded-xl border border-[var(--status-warn)]/30 bg-[var(--status-warn-bg)] px-4 py-3 space-y-2"
                >
                  <p className="text-[13px] font-medium text-[var(--status-warn)]">
                    {refillWarnings.length} impressora{refillWarnings.length === 1 ? "" : "s"}{" "}
                    provavelmente próxima{refillWarnings.length === 1 ? "" : "s"} do fim do suprimento — verifique
                  </p>
                  <ul className="space-y-1.5">
                    {refillWarnings.map((warning) => (
                      <li
                        key={warning.printer_id}
                        className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]"
                      >
                        <span className="min-w-0 truncate font-medium text-[var(--text-primary)]">
                          {warning.printer_name}
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="tabular-nums">{formatDateBr(warning.estimated_date)}</span>
                          <Badge tone="neutral">{FORECAST_SOURCE_LABELS[warning.forecast_source]}</Badge>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <KpiCard
                  label="Saúde da frota"
                  value={`${fleetStats.okCount}/${fleetStats.totalPrinters} OK`}
                  tone="ok"
                  subtext={`${fleetStats.operationalPct}% operacional`}
                  onClick={canRegister ? () => navigateToPage("impressoras") : undefined}
                  footer={
                    <div
                      className="h-1.5 rounded-full overflow-hidden flex gap-0.5 bg-[var(--bg-subtle)]"
                      aria-hidden="true"
                    >
                      {fleetStats.okPct > 0 && (
                        <div
                          className="h-full rounded-full bg-[var(--status-ok)]"
                          style={{ width: `${fleetStats.okPct}%` }}
                        />
                      )}
                      {fleetStats.infoPct > 0 && (
                        <div
                          className="h-full rounded-full bg-[var(--status-info)]"
                          style={{ width: `${fleetStats.infoPct}%` }}
                        />
                      )}
                      {fleetStats.warnPct > 0 && (
                        <div
                          className="h-full rounded-full bg-[var(--status-warn)]"
                          style={{ width: `${fleetStats.warnPct}%` }}
                        />
                      )}
                      {fleetStats.dangerPct > 0 && (
                        <div
                          className="h-full rounded-full bg-[var(--status-danger)]"
                          style={{ width: `${fleetStats.dangerPct}%` }}
                        />
                      )}
                    </div>
                  }
                />

                <KpiCard
                  label="Atenção / Crítico"
                  value={fleetStats.attentionCount}
                  tone={fleetStats.attentionCount > 0 ? "danger" : "ok"}
                  subtext={`${fleetStats.warnCount} ruim · ${fleetStats.dangerCount} crítico`}
                  onClick={
                    canRegister
                      ? () => navigateToPage("impressoras", { query: { atencao: "1" } })
                      : undefined
                  }
                />

                <KpiCard
                  label="Previsões (7 dias)"
                  value={dueForecastCount}
                  tone="warn"
                  subtext={
                    dueForecastCount === 0
                      ? "Nenhuma urgência nos próximos 7 dias"
                      : `${dueForecastCount} impressora${dueForecastCount === 1 ? "" : "s"} exige${dueForecastCount === 1 ? "" : "m"} atenção`
                  }
                  onClick={handleForecastKpiClick}
                />

                <KpiCard
                  label="Recargas no mês"
                  value={monthlyRefillsValue}
                  tone="info"
                  subtext={monthlyRefillsSubtext}
                  onClick={
                    canRegister
                      ? () => navigateToPage("servicos", { query: { tab: "recargas" } })
                      : undefined
                  }
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5 items-start">
                <Card className="min-w-0">
                  <CardHeader className="py-0 min-w-0">
                    <UnderlineTabs
                      items={ACTIVITY_TABS}
                      value={activityTab}
                      onChange={setActivityTab}
                      ariaLabel="Atividades recentes"
                      size="sm"
                      className="border-b-0 min-w-0 flex-1"
                    />
                    {canRegister && (
                      <CardAction>
                        <button
                          type="button"
                          onClick={() =>
                            navigateToPage("servicos", {
                              query: {
                                tab: activityTab === "refills" ? "recargas" : "manutencoes",
                              },
                            })
                          }
                          className="t-press inline-flex items-center min-h-8 sm:min-h-0 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] px-1.5 py-1 rounded-md cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                        >
                          Ver todas →
                        </button>
                      </CardAction>
                    )}
                  </CardHeader>
                  <CardContent className="p-0">
                    {activeActivityRows.length === 0 ? (
                      <EmptyState
                        message={
                          activityTab === "refills"
                            ? "Nenhuma recarga registrada ainda."
                            : "Nenhuma manutenção registrada ainda."
                        }
                      />
                    ) : (
                      <>
                        <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                          {activeActivityRows.map((row) => (
                            <div key={row.key} className="px-4 py-3 space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-[13px] font-medium leading-[1.3] text-[var(--text-primary)] truncate">
                                    {row.printerName}
                                  </div>
                                  <div className="text-xs leading-[1.3] text-[var(--text-muted)] mt-0.5 truncate">
                                    {row.departmentName}
                                  </div>
                                </div>
                                <span className="text-xs tabular-nums text-[var(--text-secondary)] shrink-0">
                                  {row.date}
                                </span>
                              </div>
                              <div>
                                <Badge tone={row.badgeTone} dot className="max-w-full">
                                  <span className="truncate">{row.badgeLabel}</span>
                                </Badge>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-[13px] border-collapse">
                            <thead>
                              <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                                <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                                  Impressora
                                </th>
                                <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                                  Data
                                </th>
                                <th className="text-right py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                                  {activityTab === "refills" ? "Suprimento" : "Tipo"}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {activeActivityRows.map((row) => (
                                <tr
                                  key={row.key}
                                  className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                                >
                                  <td className="py-2.5 px-3 first:pl-5 last:pr-5">
                                    <div className="font-medium leading-[1.3] text-[var(--text-primary)]">
                                      {row.printerName}
                                    </div>
                                    <div className="text-xs leading-[1.3] text-[var(--text-muted)] mt-0.5">
                                      {row.departmentName}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 first:pl-5 last:pr-5 tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                                    {row.date}
                                  </td>
                                  <td className="py-2.5 px-3 first:pl-5 last:pr-5 text-right">
                                    <Badge tone={row.badgeTone} dot>
                                      {row.badgeLabel}
                                    </Badge>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>

                <Card className="min-w-0">
                  <CardHeader className="py-3.5 px-4 sm:px-5">
                    <div className="flex items-center gap-2 min-w-0">
                      <CardTitle>Alertas recentes</CardTitle>
                      {unreadAlertsCount > 0 && (
                        <span className="font-mono tabular-nums text-[11px] font-medium px-1.5 py-[1px] rounded-md bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
                          {unreadAlertsCount}
                        </span>
                      )}
                    </div>
                    {canRegister && (
                      <CardAction>
                        <button
                          type="button"
                          onClick={() => navigateToPage("alertas")}
                          className="t-press inline-flex items-center min-h-8 sm:min-h-0 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] px-1.5 py-1 rounded-md cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                        >
                          Ver todos →
                        </button>
                      </CardAction>
                    )}
                  </CardHeader>
                  <CardContent className={alertRows.length === 0 ? "p-0" : "p-4 sm:p-5"}>
                    {alertRows.length === 0 ? (
                      <EmptyState message="Nenhum alerta recente no momento." />
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)]">
                        {alertRows.map((alert) => {
                          const isAcknowledged = acknowledgedIds.has(alert.id);
                          return (
                            <div
                              key={alert.id}
                              className={cn(
                                "flex items-start justify-between gap-2.5 py-3 first:pt-0 last:pb-0 transition-opacity",
                                isAcknowledged && "opacity-55"
                              )}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span
                                  className={cn(
                                    "w-2 h-2 rounded-full mt-1.5 shrink-0",
                                    alert.dotClass
                                  )}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 text-[13px] leading-snug text-[var(--text-secondary)]">
                                  <strong className="font-medium text-[var(--text-primary)]">
                                    {alert.printerName}
                                  </strong>{" "}
                                  — {alert.description}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                                  {alert.relativeTime}
                                </span>
                                {canRegister && !isAcknowledged && (
                                  <button
                                    type="button"
                                    onClick={() => acknowledgeAlert(alert.id)}
                                    aria-label={`Reconhecer alerta de ${alert.printerName}`}
                                    title="Marcar visto"
                                    className="t-press inline-flex items-center justify-center size-8 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                                  >
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                <Card id="previsoes-widget" className={cn("min-w-0", forecastPulse && "t-focus-pulse")}>
                  <CardHeader className="py-0 min-w-0">
                    <UnderlineTabs
                      items={forecastTabs}
                      value={forecastTab}
                      onChange={setForecastTab}
                      ariaLabel="Visitas técnicas ou previsões"
                      size="sm"
                      className="border-b-0 min-w-0 flex-1"
                    />
                    {canRegister && (
                      <CardAction>
                        <button
                          type="button"
                          onClick={() => navigateToPage("impressoras")}
                          className="t-press inline-flex items-center min-h-8 sm:min-h-0 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] px-1.5 py-1 rounded-md cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                        >
                          Ver frota →
                        </button>
                      </CardAction>
                    )}
                  </CardHeader>
                  <CardContent
                    className={
                      (forecastTab === "manual" ? upcomingVisits.length : forecastItems.length) === 0
                        ? "p-0"
                        : "p-4 sm:p-5"
                    }
                  >
                    {forecastTab === "manual" ? (
                      upcomingVisits.length === 0 ? (
                        <EmptyState message="Nenhuma visita pendente na agenda." />
                      ) : (
                        <div className="space-y-2">
                          {visitActionError && (
                            <p role="alert" className="text-xs text-[var(--status-danger)]">
                              {visitActionError}
                            </p>
                          )}
                          <div className="divide-y divide-[var(--border-subtle)]">
                            {upcomingVisits.map((visit) => {
                              const overdue = isVisitOverdue(visit.next_action_date);
                              return (
                                <div
                                  key={visit.id}
                                  className="flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 py-3 first:pt-0 last:pb-0"
                                >
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-medium leading-[1.3] text-[var(--text-primary)] truncate">
                                      {visit.printer_name}
                                    </div>
                                    <div className="text-xs leading-[1.3] text-[var(--text-muted)] mt-0.5 truncate">
                                      {visit.department_name} · {PLANNED_ACTION_LABELS[visit.planned_action]}
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center sm:justify-end gap-2 shrink-0">
                                    <Badge tone={SUPPLY_LEVEL_TONES[visit.supply_level]} dot>
                                      {SUPPLY_LEVEL_LABELS[visit.supply_level]}
                                    </Badge>
                                    {overdue && <Badge tone="danger">Atrasada</Badge>}
                                    <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                                      {formatDateBr(visit.next_action_date)}
                                    </span>
                                    {canRegister && (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        disabled={resolvingVisitId === visit.id}
                                        aria-busy={resolvingVisitId === visit.id}
                                        aria-label={`Concluir visita de ${visit.printer_name}`}
                                        onClick={() => void handleResolveVisit(visit.id)}
                                      >
                                        {resolvingVisitId === visit.id ? "Concluindo..." : "Concluir"}
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )
                    ) : forecastItems.length === 0 ? (
                      <EmptyState message="Nenhuma previsão de manutenção disponível." />
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)]">
                        {forecastItems.map((item) => {
                          const cleaningBarTone =
                            (item.cleaningPct ?? 0) >= 85
                              ? "bg-[var(--status-danger)]"
                              : (item.cleaningPct ?? 0) >= 60
                                ? "bg-[var(--status-warn)]"
                                : "bg-[var(--status-ok)]";

                          const forecastRowContent = (
                            <>
                              <div className="min-w-0">
                                <div className="text-[13px] font-medium leading-[1.3] text-[var(--text-primary)] truncate">
                                  {item.printerName}
                                </div>
                                <div className="text-xs leading-[1.3] text-[var(--text-muted)] mt-0.5 truncate">
                                  {item.departmentName}
                                </div>
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                {item.cleaningPct !== null && (
                                  <div className="w-24 sm:w-[92px] sm:text-right">
                                    <div className="text-[11px] text-[var(--text-muted)] tabular-nums mb-1">
                                      Lixeira {item.cleaningPct}%
                                    </div>
                                    <div
                                      className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--bg-subtle)]"
                                      aria-hidden="true"
                                    >
                                      <div
                                        className={cn("h-full rounded-full", cleaningBarTone)}
                                        style={{
                                          width: `${Math.min(100, Math.max(0, item.cleaningPct))}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                )}
                                {item.deadlineLabel && (
                                  <Badge tone={item.deadlineTone}>{item.deadlineLabel}</Badge>
                                )}
                              </div>
                            </>
                          );

                          if (!canRegister) {
                            return (
                              <div
                                key={item.printerId}
                                className="w-full flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 py-3 first:pt-0 last:pb-0 text-left"
                              >
                                {forecastRowContent}
                              </div>
                            );
                          }

                          return (
                            <button
                              key={item.printerId}
                              type="button"
                              onClick={() =>
                                navigateToPage("impressoras", {
                                  query: { impressora: String(item.printerId) },
                                })
                              }
                              className="t-press w-full flex flex-col items-stretch sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 py-3 first:pt-0 last:pb-0 text-left cursor-pointer hover:bg-[var(--bg-hover)]/60 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                            >
                              {forecastRowContent}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="min-w-0">
                  <CardHeader className="py-0 min-w-0">
                    <UnderlineTabs
                      items={HEALTH_TABS}
                      value={healthTab}
                      onChange={setHealthTab}
                      ariaLabel="Visão de saúde por departamento ou suprimento"
                      size="sm"
                      className="border-b-0 min-w-0 flex-1"
                    />
                  </CardHeader>
                  <CardContent
                    className={
                      (healthTab === "departments"
                        ? departmentHealthRows.length === 0
                        : supplyUsageRows.length === 0)
                        ? "p-0"
                        : "p-4 sm:p-5"
                    }
                  >
                    {healthTab === "departments" ? (
                      departmentHealthRows.length === 0 ? (
                        <EmptyState message="Nenhum departamento com impressoras vinculadas." />
                      ) : (
                        <div className="space-y-4">
                          {departmentHealthRows.map((dept) => {
                            const okPct = (dept.ok / dept.total) * 100;
                            const infoPct = (dept.info / dept.total) * 100;
                            const warnPct = (dept.warn / dept.total) * 100;
                            const dangerPct = (dept.danger / dept.total) * 100;
                            const summaryParts: string[] = [];
                            if (dept.danger > 0) summaryParts.push(`${dept.danger} crítico`);
                            if (dept.warn > 0) summaryParts.push(`${dept.warn} ruim`);
                            const statusSummary =
                              summaryParts.length > 0 ? summaryParts.join(" · ") : "OK";

                            const deptContent = (
                              <>
                                <div className="flex items-center justify-between gap-3 text-[13px] mb-1.5 min-w-0">
                                  <span className="font-medium text-[var(--text-primary)] truncate">
                                    {dept.name}{" "}
                                    <span className="font-normal text-[var(--text-muted)] tabular-nums">
                                      · {dept.total} imp.
                                    </span>
                                  </span>
                                  <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
                                    {statusSummary}
                                  </span>
                                </div>
                                <div
                                  className="h-1.5 w-full rounded-full overflow-hidden flex gap-0.5 bg-[var(--bg-subtle)]"
                                  aria-hidden="true"
                                >
                                  {okPct > 0 && (
                                    <div
                                      className="h-full rounded-full bg-[var(--status-ok)]"
                                      style={{ width: `${okPct}%` }}
                                    />
                                  )}
                                  {infoPct > 0 && (
                                    <div
                                      className="h-full rounded-full bg-[var(--status-info)]"
                                      style={{ width: `${infoPct}%` }}
                                    />
                                  )}
                                  {warnPct > 0 && (
                                    <div
                                      className="h-full rounded-full bg-[var(--status-warn)]"
                                      style={{ width: `${warnPct}%` }}
                                    />
                                  )}
                                  {dangerPct > 0 && (
                                    <div
                                      className="h-full rounded-full bg-[var(--status-danger)]"
                                      style={{ width: `${dangerPct}%` }}
                                    />
                                  )}
                                </div>
                              </>
                            );

                            if (!canRegister) {
                              return (
                                <div key={dept.id} className="w-full text-left p-2 -mx-2">
                                  {deptContent}
                                </div>
                              );
                            }

                            return (
                              <button
                                key={dept.id}
                                type="button"
                                onClick={() =>
                                  navigateToPage("impressoras", {
                                    query: { departamento: String(dept.id) },
                                  })
                                }
                                className="t-press w-full text-left hover:bg-[var(--bg-hover)] rounded-lg p-2 -mx-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                              >
                                {deptContent}
                              </button>
                            );
                          })}
                        </div>
                      )
                    ) : supplyUsageRows.length === 0 ? (
                      <EmptyState message="Nenhum suprimento vinculado às impressoras." />
                    ) : (
                      <div className="space-y-4">
                        {supplyUsageRows.map((supply) => {
                          const widthPct = Math.round((supply.count / maxSupplyCount) * 100);
                          return (
                            <div key={supply.id}>
                              <div className="flex items-center justify-between gap-3 text-[13px] mb-1.5 min-w-0">
                                <div className="min-w-0">
                                  <span className="font-medium text-[var(--text-primary)] truncate block">
                                    {supply.name}
                                  </span>
                                  {supply.subtitle && (
                                    <span className="text-xs text-[var(--text-muted)] truncate block">
                                      {supply.subtitle}
                                    </span>
                                  )}
                                </div>
                                <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
                                  {supply.count} impressora{supply.count === 1 ? "" : "s"}
                                </span>
                              </div>
                              <div
                                className="h-1.5 w-full rounded-full overflow-hidden bg-[var(--bg-subtle)]"
                                aria-hidden="true"
                              >
                                <div
                                  className="h-full rounded-full bg-[var(--status-info)]"
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </>
      )}

      {canRegister && (
        <>
          <RefillServiceModal
            isOpen={activeServiceModal === "refill"}
            onClose={() => setActiveServiceModal(null)}
            printers={apiPrinters}
            supplies={supplies}
            onSuccess={handleServiceSaved}
          />
          <TrashServiceModal
            isOpen={activeServiceModal === "trash"}
            onClose={() => setActiveServiceModal(null)}
            printers={apiPrinters}
            onSuccess={handleServiceSaved}
          />
          <MaintenanceServiceModal
            isOpen={activeServiceModal === "maintenance"}
            onClose={() => setActiveServiceModal(null)}
            printers={apiPrinters}
            onSuccess={handleServiceSaved}
          />
          <VisitServiceModal
            isOpen={activeServiceModal === "visit"}
            onClose={() => setActiveServiceModal(null)}
            printers={apiPrinters}
            onSuccess={handleServiceSaved}
          />
        </>
      )}
    </div>
  );
}
