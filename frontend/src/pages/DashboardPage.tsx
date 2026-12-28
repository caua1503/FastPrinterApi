import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { isPreviewMode } from "../config/env";
import { ApiError, fetchDashboardSummary } from "../services/api";
import type {
  Alerta,
  DashboardSummary,
  Printer,
  PrinterStatus,
  Recarga,
} from "../types";
import { cn } from "../lib/utils";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/card";
import { KpiCard } from "../components/ui/KpiCard";
import { EmptyState } from "../components/ui/EmptyState";
import { Button } from "../components/ui/button";
import type { StatusTone } from "../components/ui/StatusBadge";

interface DashboardPageProps {
  printers: Printer[];
  recargas: Recarga[];
  alertas: Alerta[];
}

interface KpiItem {
  key: string;
  label: string;
  value: number;
  tone: StatusTone;
}

interface RefillRow {
  id: number;
  name: string;
  date: string;
  supplyType: string;
  supplyName: string;
}

interface AlertRow {
  key: string;
  dotClass: string;
  text: string;
  date: string;
}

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
  bom: "bg-[var(--status-info)]",
  info: "bg-[var(--status-info)]",
  excelente: "bg-[var(--status-ok)]",
  ok: "bg-[var(--status-ok)]",
  success: "bg-[var(--status-ok)]",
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

function getAlertDotClass(alertType: string): string {
  return ALERT_DOT_CLASSES[normalizeKey(alertType)] ?? "bg-[var(--status-warn)]";
}

function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return value;
  const [, year, month, day] = match;
  return year && month && day ? `${day}/${month}/${year}` : value;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando dashboard">
      <div className="grid grid-cols-4 max-md:grid-cols-2 gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl p-5 space-y-3"
          >
            <div className="h-3 w-20 rounded bg-[var(--bg-subtle)] animate-pulse" />
            <div className="h-7 w-12 rounded bg-[var(--bg-subtle)] animate-pulse" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5">
        <Card>
          <CardHeader>
            <div className="h-4 w-32 rounded bg-[var(--bg-subtle)] animate-pulse" />
          </CardHeader>
          <CardContent className="space-y-3">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="h-4 w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="h-4 w-28 rounded bg-[var(--bg-subtle)] animate-pulse" />
          </CardHeader>
          <CardContent className="space-y-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="space-y-1.5">
                <div className="h-4 w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-3 w-20 rounded bg-[var(--bg-subtle)] animate-pulse" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function DashboardPage({ printers, recargas, alertas }: DashboardPageProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(!isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

    try {
      const data = await fetchDashboardSummary(controller.signal);
      if (!controller.signal.aborted) {
        setSummary(data);
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      const message =
        err instanceof ApiError && err.detail.trim()
          ? err.detail
          : "Não foi possível carregar os dados do dashboard.";
      setError(message);
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isPreviewMode) {
      void loadDashboard(true);
    }
    return () => {
      abortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, [loadDashboard]);

  const handleRefresh = () => {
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

    void loadDashboard(!summary);
  };

  const countPreviewStatus = (status: PrinterStatus) =>
    printers.filter((p) => p.status === status).length;

  const kpiItems: KpiItem[] = isPreviewMode
    ? [
        { key: "excelente", label: "Excelentes", value: countPreviewStatus("excelente"), tone: "ok" },
        { key: "bom", label: "Bom", value: countPreviewStatus("bom"), tone: "info" },
        { key: "ruim", label: "Ruim", value: countPreviewStatus("ruim"), tone: "warn" },
        { key: "critico", label: "Crítico", value: countPreviewStatus("critico"), tone: "danger" },
      ]
    : summary && summary.printers_by_status.length > 0
      ? summary.printers_by_status.map((item) => ({
          key: String(item.status_id),
          label: item.status,
          value: item.count,
          tone: getStatusTone(item.status),
        }))
      : summary
        ? [
            {
              key: "total",
              label: "Total de impressoras",
              value: summary.total_printers,
              tone: "neutral",
            },
          ]
        : [];

  const refillRows: RefillRow[] = isPreviewMode
    ? recargas.slice(0, 5).map((r) => ({
        id: r.id,
        name: r.nome,
        date: r.data,
        supplyType: r.tipo,
        supplyName: r.insumo,
      }))
    : (summary?.recent_refills ?? []).map((r) => ({
        id: r.id,
        name: r.printer_name,
        date: formatDate(r.date),
        supplyType: r.supply_type,
        supplyName: r.supply_name,
      }));

  const alertRows: AlertRow[] = isPreviewMode
    ? alertas.slice(0, 4).map((a, idx) => ({
        key: String(idx),
        dotClass: getAlertDotClass(a.tipo),
        text: a.texto,
        date: a.tempo,
      }))
    : (summary?.recent_alerts ?? []).map((a) => {
        const detail = a.description?.trim() ? a.description : a.alert_type;
        return {
          key: String(a.id),
          dotClass: getAlertDotClass(a.alert_type),
          text: `${a.printer_name}: ${detail}`,
          date: formatDate(a.date),
        };
      });

  const isInitialLoading = !isPreviewMode && loading && !summary;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={handleRefresh}
          disabled={refreshing || isInitialLoading}
        >
          <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin")} />
          <span>Atualizar</span>
        </Button>
      </div>

      {isInitialLoading ? (
        <DashboardSkeleton />
      ) : (
        <>
          {!isPreviewMode && error && (
            <Card>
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
              <div className="grid grid-cols-4 max-md:grid-cols-2 gap-4">
                {kpiItems.map((card) => (
                  <KpiCard
                    key={card.key}
                    label={card.label}
                    value={card.value}
                    tone={card.tone}
                  />
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5">
                <Card>
                  <CardHeader>
                    <CardTitle>Últimas recargas</CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    {refillRows.length === 0 ? (
                      <EmptyState message="Nenhuma recarga registrada ainda." />
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-[13px] border-collapse">
                          <thead>
                            <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                              <th className="text-left py-2.5 px-5 font-medium">ID</th>
                              <th className="text-left py-2.5 px-3 font-medium">Nome</th>
                              <th className="text-left py-2.5 px-3 font-medium">Data</th>
                              <th className="text-left py-2.5 px-3 font-medium">Tipo insumo</th>
                              <th className="text-left py-2.5 px-5 font-medium">Insumo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {refillRows.map((r) => (
                              <tr
                                key={r.id}
                                className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                              >
                                <td className="py-3 px-5 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                                  {r.id}
                                </td>
                                <td className="py-3 px-3 font-medium text-[var(--text-primary)]">
                                  {r.name}
                                </td>
                                <td className="py-3 px-3 tabular-nums text-[var(--text-secondary)]">
                                  {r.date}
                                </td>
                                <td className="py-3 px-3 text-[var(--text-secondary)]">
                                  {r.supplyType}
                                </td>
                                <td className="py-3 px-5 text-[var(--text-secondary)]">
                                  {r.supplyName}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Alertas recentes</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {alertRows.length === 0 ? (
                      <EmptyState message="Nenhum alerta recente no momento." />
                    ) : (
                      <div className="divide-y divide-[var(--border-subtle)]">
                        {alertRows.map((a) => (
                          <div
                            key={a.key}
                            className="flex gap-3 py-3 first:pt-0 last:pb-0 items-start"
                          >
                            <span
                              className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0", a.dotClass)}
                            />
                            <div className="min-w-0">
                              <div className="text-[13px] text-[var(--text-primary)] leading-snug">
                                {a.text}
                              </div>
                              <div className="text-xs text-[var(--text-muted)] tabular-nums mt-0.5">
                                {a.date}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
