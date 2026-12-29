import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { apiBaseUrl, isPreviewMode } from "../config/env";
import {
  initialDepartments,
  initialMaintenanceHistory,
  initialPrintersApi,
  initialRefillHistory,
  initialSupplies,
  initialSupplyTypes,
} from "../data/mockData";
import { cn } from "../lib/utils";
import { getPrinterStatusTone, isAttentionStatus } from "../lib/status";
import { listDepartments } from "../services/departments";
import { listMaintenanceHistory, listRefillHistory } from "../services/history";
import { listPrinters } from "../services/printers";
import { listSupplies, listSupplyTypes } from "../services/supplies";
import type {
  Department,
  MaintenanceHistory,
  Manutencao,
  Printer,
  PrinterApi,
  Recarga,
  RefillHistory,
  Supply,
  SupplyType,
} from "../types";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { EmptyState } from "../components/ui/EmptyState";
import { KpiCard } from "../components/ui/KpiCard";
import { Badge, type StatusTone } from "../components/ui/StatusBadge";

type PeriodKey = "7d" | "30d" | "90d" | "all";

const PERIOD_OPTIONS: ReadonlyArray<{ key: PeriodKey; label: string; days?: number }> = [
  { key: "7d", label: "7d", days: 7 },
  { key: "30d", label: "30d", days: 30 },
  { key: "90d", label: "90d", days: 90 },
  { key: "all", label: "Tudo" },
];

export interface RelatoriosPageProps {
  printers?: Printer[];
  recargas?: Recarga[];
  manutencoes?: Manutencao[];
}

function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function todayIso(): string {
  return toIsoDate(new Date());
}

function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toIsoDate(date);
}

function toDateOnly(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? value;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function RelatoriosSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Carregando relatórios">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-9 w-full max-w-52 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        <div className="h-9 w-36 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="h-24 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <div className="h-56 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
        <div className="h-56 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
      </div>
      <div className="h-56 rounded-xl bg-[var(--bg-subtle)] animate-pulse" />
    </div>
  );
}

export function RelatoriosPage(_props: RelatoriosPageProps) {
  const [period, setPeriod] = useState<PeriodKey>("30d");

  const [printers, setPrinters] = useState<PrinterApi[]>(() =>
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
  const [refills, setRefills] = useState<RefillHistory[]>(() =>
    isPreviewMode ? initialRefillHistory : []
  );
  const [refillsTotal, setRefillsTotal] = useState<number>(() =>
    isPreviewMode ? initialRefillHistory.length : 0
  );
  const [maintenances, setMaintenances] = useState<MaintenanceHistory[]>(() =>
    isPreviewMode ? initialMaintenanceHistory : []
  );
  const [maintenancesTotal, setMaintenancesTotal] = useState<number>(() =>
    isPreviewMode ? initialMaintenanceHistory.length : 0
  );

  const [loading, setLoading] = useState(!isPreviewMode);
  const [hasLoaded, setHasLoaded] = useState(isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(isPreviewMode);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dateRange = useMemo(() => {
    const option = PERIOD_OPTIONS.find((item) => item.key === period);
    const end = todayIso();
    const start = option?.days ? daysAgoIso(option.days) : "2000-01-01";
    return { start, end };
  }, [period]);

  const loadReports = useCallback(
    async (isInitial: boolean) => {
      if (isPreviewMode) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (isInitial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setNotice(null);

      const historyFilters = {
        time_start: dateRange.start,
        time_end: dateRange.end,
        limit: 100,
        order_by: "desc" as const,
      };

      const results = await Promise.allSettled([
        listPrinters(undefined, controller.signal),
        listDepartments(controller.signal),
        listSupplies(controller.signal),
        listSupplyTypes(controller.signal),
        listRefillHistory(historyFilters, controller.signal),
        listMaintenanceHistory(historyFilters, controller.signal),
      ]);

      if (controller.signal.aborted) return;

      const [
        printersRes,
        departmentsRes,
        suppliesRes,
        supplyTypesRes,
        refillsRes,
        maintenancesRes,
      ] = results;

      let failureCount = 0;

      if (printersRes.status === "fulfilled") {
        setPrinters(printersRes.value);
      } else {
        failureCount += 1;
      }

      if (departmentsRes.status === "fulfilled") {
        setDepartments(departmentsRes.value);
      } else {
        failureCount += 1;
      }

      if (suppliesRes.status === "fulfilled") {
        setSupplies(suppliesRes.value);
      } else {
        failureCount += 1;
      }

      if (supplyTypesRes.status === "fulfilled") {
        setSupplyTypes(supplyTypesRes.value);
      } else {
        failureCount += 1;
      }

      if (refillsRes.status === "fulfilled") {
        setRefills(refillsRes.value.historys);
        setRefillsTotal(refillsRes.value.total);
      } else {
        failureCount += 1;
      }

      if (maintenancesRes.status === "fulfilled") {
        setMaintenances(maintenancesRes.value.historys);
        setMaintenancesTotal(maintenancesRes.value.total);
      } else {
        failureCount += 1;
      }

      if (failureCount > 0) {
        setNotice(
          failureCount === results.length
            ? "Não foi possível carregar os dados do relatório."
            : "Alguns indicadores não puderam ser atualizados neste carregamento."
        );
      }

      hasLoadedRef.current = true;
      setHasLoaded(true);
      setLoading(false);
      setRefreshing(false);
    },
    [dateRange.end, dateRange.start]
  );

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isPreviewMode) return;
    void loadReports(!hasLoadedRef.current);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadReports]);

  const handleRefresh = () => {
    setNotice(null);
    if (isPreviewMode) {
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
      setRefreshing(true);
      previewTimerRef.current = setTimeout(() => {
        setRefreshing(false);
      }, 300);
      return;
    }
    void loadReports(!hasLoadedRef.current);
  };

  const filteredRefills = useMemo(() => {
    if (!isPreviewMode || period === "all") return refills;
    return refills.filter((item) => {
      const d = toDateOnly(item.date);
      return d >= dateRange.start && d <= dateRange.end;
    });
  }, [dateRange.end, dateRange.start, period, refills]);

  const filteredMaintenances = useMemo(() => {
    if (!isPreviewMode || period === "all") return maintenances;
    return maintenances.filter((item) => {
      const d = toDateOnly(item.date);
      return d >= dateRange.start && d <= dateRange.end;
    });
  }, [dateRange.end, dateRange.start, maintenances, period]);

  const printerById = useMemo(
    () => new Map(printers.map((printer) => [printer.id, printer])),
    [printers]
  );

  const departmentById = useMemo(
    () => new Map(departments.map((dept) => [dept.id, dept.name])),
    [departments]
  );

  const supplyById = useMemo(
    () => new Map(supplies.map((supply) => [supply.id, supply])),
    [supplies]
  );

  const supplyTypeById = useMemo(
    () => new Map(supplyTypes.map((st) => [st.id, st.name])),
    [supplyTypes]
  );

  const attentionCount = useMemo(
    () => printers.filter((printer) => isAttentionStatus(printer.status_id.name)).length,
    [printers]
  );

  const supplyConsumption = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of filteredRefills) {
      counts.set(item.supply_id, (counts.get(item.supply_id) ?? 0) + 1);
    }

    const rows = Array.from(counts.entries()).map(([supplyId, count]) => {
      const supply = supplyById.get(supplyId);
      const typeName = supply ? supplyTypeById.get(supply.supply_type_id) : undefined;
      const name = supply?.name ?? `Suprimento #${supplyId}`;
      const label = typeName ? `${typeName} · ${name}` : name;
      return { supplyId, label, count };
    });

    rows.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    const max = rows.reduce((acc, row) => Math.max(acc, row.count), 0);
    return { rows, max };
  }, [filteredRefills, supplyById, supplyTypeById]);

  const departmentVolume = useMemo(() => {
    const map = new Map<string, { name: string; refills: number; maintenances: number }>();

    const ensureDept = (printerId: number) => {
      const printer = printerById.get(printerId);
      const deptId = printer?.department_id?.id;
      const deptName =
        (deptId !== undefined ? departmentById.get(deptId) : undefined) ??
        printer?.department_id?.name ??
        "Sem departamento";
      const key = deptId !== undefined ? String(deptId) : deptName;
      let entry = map.get(key);
      if (!entry) {
        entry = { name: deptName, refills: 0, maintenances: 0 };
        map.set(key, entry);
      }
      return entry;
    };

    for (const item of filteredRefills) {
      ensureDept(item.printer_id).refills += 1;
    }
    for (const item of filteredMaintenances) {
      ensureDept(item.printer_id).maintenances += 1;
    }

    const rows = Array.from(map.values()).map((entry) => ({
      ...entry,
      total: entry.refills + entry.maintenances,
    }));

    rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    const max = rows.reduce((acc, row) => Math.max(acc, row.total), 0);
    return { rows, max };
  }, [departmentById, filteredMaintenances, filteredRefills, printerById]);

  const printerIncidence = useMemo(() => {
    const counts = new Map<number, { refills: number; maintenances: number }>();

    for (const item of filteredRefills) {
      const cur = counts.get(item.printer_id) ?? { refills: 0, maintenances: 0 };
      cur.refills += 1;
      counts.set(item.printer_id, cur);
    }
    for (const item of filteredMaintenances) {
      const cur = counts.get(item.printer_id) ?? { refills: 0, maintenances: 0 };
      cur.maintenances += 1;
      counts.set(item.printer_id, cur);
    }

    return Array.from(counts.entries())
      .map(([printerId, stats]) => {
        const printer = printerById.get(printerId);
        const name = printer?.name ?? `Impressora #${printerId}`;
        const department =
          (printer?.department_id?.id !== undefined
            ? departmentById.get(printer.department_id.id)
            : undefined) ??
          printer?.department_id?.name ??
          "—";
        const statusName = printer?.status_id?.name ?? "—";
        const total = stats.refills + stats.maintenances;
        return {
          printerId,
          name,
          department,
          statusName,
          refills: stats.refills,
          maintenances: stats.maintenances,
          total,
        };
      })
      .sort(
        (a, b) =>
          b.total - a.total ||
          b.maintenances - a.maintenances ||
          a.name.localeCompare(b.name)
      );
  }, [departmentById, filteredMaintenances, filteredRefills, printerById]);

  const handleExportCsv = () => {
    const countsByPrinter = new Map<number, { refills: number; maintenances: number }>();
    for (const row of printerIncidence) {
      countsByPrinter.set(row.printerId, {
        refills: row.refills,
        maintenances: row.maintenances,
      });
    }

    const exportRows = printers.map((printer) => {
      const stats = countsByPrinter.get(printer.id) ?? { refills: 0, maintenances: 0 };
      const deptName =
        departmentById.get(printer.department_id.id) ?? printer.department_id.name ?? "—";
      return {
        name: printer.name,
        department: deptName,
        status: printer.status_id.name,
        refills: stats.refills,
        maintenances: stats.maintenances,
        total: stats.refills + stats.maintenances,
      };
    });

    exportRows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

    const header = [
      "Impressora",
      "Departamento",
      "Status",
      "Recargas no período",
      "Manutenções no período",
      "Total de ocorrências",
    ];
    const lines = [
      header.map(escapeCsvCell).join(","),
      ...exportRows.map((row) =>
        [
          row.name,
          row.department,
          row.status,
          row.refills,
          row.maintenances,
          row.total,
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    const csvContent = `\uFEFF${lines.join("\r\n")}`;
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `relatorio-impressoras-${period}-${todayIso()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const isInitialLoading = !isPreviewMode && loading && !hasLoaded;

  if (isInitialLoading) {
    return <RelatoriosSkeleton />;
  }

  const displayedRefillsTotal = isPreviewMode ? filteredRefills.length : refillsTotal;
  const displayedMaintenancesTotal = isPreviewMode
    ? filteredMaintenances.length
    : maintenancesTotal;
  const isTruncated =
    !isPreviewMode &&
    (refillsTotal > refills.length || maintenancesTotal > maintenances.length);

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Período do relatório"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] max-w-full overflow-x-auto no-scrollbar"
        >
          {PERIOD_OPTIONS.map((option) => {
            const active = period === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={active}
                onClick={() => setPeriod(option.key)}
                className={cn(
                  "t-press h-8 px-3 rounded-md text-xs font-medium tabular-nums whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent"
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-busy={refreshing}
            className="h-9 sm:h-8 flex-1 sm:flex-initial"
          >
            <RefreshCw
              className={cn("w-3.5 h-3.5", refreshing && "animate-spin")}
              aria-hidden="true"
            />
            <span>Atualizar</span>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
            disabled={printers.length === 0}
            className="h-9 sm:h-8 flex-1 sm:flex-initial"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Exportar CSV</span>
          </Button>
        </div>
      </div>

      {isTruncated && (
        <div
          role="status"
          className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)] tabular-nums"
        >
          Gráficos, tabela de incidência e CSV consideram os últimos 100 registros retornados por
          categoria (total no período: {refillsTotal} recargas e {maintenancesTotal} manutenções).
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="t-text-swap flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warn)]"
        >
          <span className="min-w-0">{notice}</span>
          <Button type="button" variant="ghost" size="sm" onClick={handleRefresh}>
            Tentar novamente
          </Button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard label="Total de impressoras" value={printers.length} />
        <KpiCard label="Recargas no período" value={displayedRefillsTotal} tone="info" />
        <KpiCard label="Manutenções no período" value={displayedMaintenancesTotal} tone="warn" />
        <KpiCard
          label="Em atenção / crítico"
          value={attentionCount}
          tone={attentionCount > 0 ? "danger" : "ok"}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 items-start">
        <Card>
          <CardHeader className="flex-col items-start gap-0.5">
            <CardTitle>Consumo por tipo de suprimento</CardTitle>
            <CardDescription>Quantidade de recargas por tipo e suprimento</CardDescription>
          </CardHeader>
          <CardContent>
            {supplyConsumption.rows.length === 0 ? (
              <EmptyState
                message="Sem consumo registrado no período."
                className="py-6"
              />
            ) : (
              <div className="space-y-3.5">
                {supplyConsumption.rows.map((row) => {
                  const pct =
                    supplyConsumption.max > 0
                      ? Math.max(4, Math.round((row.count / supplyConsumption.max) * 100))
                      : 0;
                  return (
                    <div key={row.supplyId} className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-medium text-[var(--text-primary)] truncate min-w-0">
                          {row.label}
                        </span>
                        <span className="font-mono tabular-nums text-[var(--text-secondary)] shrink-0">
                          {row.count}
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full bg-[var(--status-info)] transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-col items-start gap-0.5">
            <CardTitle>Atividade por departamento</CardTitle>
            <CardDescription>Recargas e manutenções somadas no período</CardDescription>
          </CardHeader>
          <CardContent>
            {departmentVolume.rows.length === 0 ? (
              <EmptyState
                message="Sem movimentações por departamento no período."
                className="py-6"
              />
            ) : (
              <div className="space-y-3.5">
                {departmentVolume.rows.map((row) => {
                  const refillPct =
                    departmentVolume.max > 0
                      ? Math.round((row.refills / departmentVolume.max) * 100)
                      : 0;
                  const maintPct =
                    departmentVolume.max > 0
                      ? Math.round((row.maintenances / departmentVolume.max) * 100)
                      : 0;

                  return (
                    <div key={row.name} className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-medium text-[var(--text-primary)] truncate min-w-0">
                          {row.name}
                        </span>
                        <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                          {row.refills} rec. · {row.maintenances} man. ·{" "}
                          <span className="font-mono font-medium text-[var(--text-primary)]">
                            {row.total}
                          </span>
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden flex gap-0.5"
                      >
                        {refillPct > 0 && (
                          <div
                            className="h-full rounded-full bg-[var(--status-info)] transition-all"
                            style={{ width: `${refillPct}%` }}
                          />
                        )}
                        {maintPct > 0 && (
                          <div
                            className="h-full rounded-full bg-[var(--status-warn)] transition-all"
                            style={{ width: `${maintPct}%` }}
                          />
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

      <Card>
        <CardHeader className="flex-col items-start gap-0.5">
          <CardTitle>Impressoras com maior incidência</CardTitle>
          <CardDescription>
            Ordenadas pelo total de recargas e manutenções registradas
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {printerIncidence.length === 0 ? (
            <EmptyState message="Nenhuma ocorrência de recarga ou manutenção no período selecionado." />
          ) : (
            <>
              <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                {printerIncidence.map((row) => (
                  <div key={row.printerId} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {row.name}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] truncate">
                          {row.department}
                        </div>
                      </div>
                      <Badge tone={getPrinterStatusTone(row.statusName)} dot className="shrink-0">
                        {row.statusName}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                      <div>
                        <span className="text-[var(--text-muted)] block">Recargas</span>
                        <span className="font-medium tabular-nums text-[var(--text-secondary)]">
                          {row.refills}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)] block">Manutenções</span>
                        <span className="font-medium tabular-nums text-[var(--text-secondary)]">
                          {row.maintenances}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--text-muted)] block">Total</span>
                        <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                          {row.total}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-[13px] border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs font-medium text-[var(--text-muted)]">
                      <th className="text-left py-2.5 pl-5 pr-3 font-medium whitespace-nowrap">
                        Impressora
                      </th>
                      <th className="text-left py-2.5 px-3 font-medium whitespace-nowrap">
                        Status
                      </th>
                      <th className="text-right py-2.5 px-3 font-medium whitespace-nowrap">
                        Recargas
                      </th>
                      <th className="text-right py-2.5 px-3 font-medium whitespace-nowrap">
                        Manutenções
                      </th>
                      <th className="text-right py-2.5 pl-3 pr-5 font-medium whitespace-nowrap">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {printerIncidence.map((row) => (
                      <tr
                        key={row.printerId}
                        className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <td className="py-2.5 pl-5 pr-3">
                          <div className="font-medium text-[var(--text-primary)]">{row.name}</div>
                          <div className="text-xs text-[var(--text-muted)]">{row.department}</div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <Badge tone={getPrinterStatusTone(row.statusName)} dot>
                            {row.statusName}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                          {row.refills}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                          {row.maintenances}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right tabular-nums font-medium text-[var(--text-primary)]">
                          {row.total}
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
    </div>
  );
}
