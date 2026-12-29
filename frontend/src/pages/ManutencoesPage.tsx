import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Check, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useAuth } from "../context/AuthContext";
import {
  initialMaintenanceHistory,
  initialPrintersApi,
  initialTrashHistory,
} from "../data/mockData";
import { cn } from "../lib/utils";
import { ApiError } from "../services/api";
import {
  createMaintenanceHistory,
  createTrashHistory,
  deleteMaintenanceHistory,
  deletePrinterVisit,
  deleteTrashHistory,
  listMaintenanceHistory,
  listPrinterVisits,
  listTrashHistory,
  resolvePrinterVisit,
  updateMaintenanceHistory,
  updateTrashHistory,
} from "../services/history";
import { listPrinters } from "../services/printers";
import type {
  MaintenanceHistory,
  MaintenanceHistoryPayload,
  PrinterApi,
  PrinterVisit,
  PrinterTrashHistory,
  PrinterTrashHistoryPayload,
} from "../types";
import { VisitFormModal } from "../components/visits/VisitFormModal";
import { EmptyState } from "../components/ui/EmptyState";
import { Badge } from "../components/ui/StatusBadge";
import {
  PLANNED_ACTION_LABELS,
  RESOLVED_REASON_LABELS,
  SUPPLY_LEVEL_LABELS,
  SUPPLY_LEVEL_TONES,
  formatDateBr,
  isVisitOverdue,
} from "../lib/visits";
import { UnderlineTabs } from "../components/ui/Tabs";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Input, NativeSelect } from "../components/ui/input";
import { Modal } from "../components/ui/Modal";

type TabKey = "maintenance" | "trash" | "visits";
type PeriodPresetKey = "7d" | "30d" | "90d";

const PERIOD_PRESETS: ReadonlyArray<{ key: PeriodPresetKey; label: string; days: number }> = [
  { key: "7d", label: "7d", days: 7 },
  { key: "30d", label: "30d", days: 30 },
  { key: "90d", label: "90d", days: 90 },
];

const MAINTENANCE_TYPE_SUGGESTIONS = [
  "Preventiva",
  "Corretiva",
  "Troca de peça",
] as const;

const TEXTAREA_CLASSES =
  "w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 min-h-20 resize-y text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toDateInputValue(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match?.[1] ?? "";
}

function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match?.[1] && match[2] && match[3]) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    const day = String(parsed.getDate()).padStart(2, "0");
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const year = parsed.getFullYear();
    return `${day}/${month}/${year}`;
  }
  return value;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.detail.trim()) {
    return err.detail;
  }
  return fallback;
}

interface VisitsPanelProps {
  printers: PrinterApi[];
  printerById: Map<number, PrinterApi>;
  canManage: boolean;
  printerFilterId?: number | null;
  onPrinterFilterChange?: (printerId: number | null) => void;
}

function VisitsPanel({
  printers,
  printerById,
  canManage,
  printerFilterId = null,
  onPrinterFilterChange,
}: VisitsPanelProps) {
  const [visits, setVisits] = useState<PrinterVisit[]>([]);
  const [total, setTotal] = useState(0);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [internalPrinterFilter, setInternalPrinterFilter] = useState("all");
  const printerFilter =
    onPrinterFilterChange !== undefined
      ? printerFilterId !== null
        ? String(printerFilterId)
        : "all"
      : internalPrinterFilter;
  const setPrinterFilter = useCallback(
    (nextValue: string) => {
      if (onPrinterFilterChange) {
        onPrinterFilterChange(nextValue === "all" ? null : Number(nextValue));
      } else {
        setInternalPrinterFilter(nextValue);
      }
    },
    [onPrinterFilterChange]
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingVisit, setEditingVisit] = useState<PrinterVisit | null>(null);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [deletingVisit, setDeletingVisit] = useState<PrinterVisit | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(false);

  const parsedPrinterFilter = printerFilter === "all" ? undefined : Number(printerFilter);

  const loadVisits = useCallback(async () => {
    if (!isPreviewMode && !canManage) {
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (hasLoadedRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const response = await listPrinterVisits(
        {
          ...(onlyOpen ? { only_open: true } : {}),
          ...(parsedPrinterFilter !== undefined ? { printer_id: parsedPrinterFilter } : {}),
        },
        controller.signal
      );
      if (!controller.signal.aborted) {
        setVisits(response.visits);
        setTotal(response.total);
        hasLoadedRef.current = true;
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setError(getErrorMessage(err, "Não foi possível carregar as visitas."));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [canManage, onlyOpen, parsedPrinterFilter]);

  useEffect(() => {
    void loadVisits();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadVisits]);

  const filteredVisits = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return visits;
    return visits.filter((visit) => {
      const printerName = printerById.get(visit.printer_id)?.name ?? "";
      return (
        printerName.toLowerCase().includes(term) ||
        (visit.notes ?? "").toLowerCase().includes(term)
      );
    });
  }, [visits, printerById, searchTerm]);

  const hasActiveFilters = Boolean(searchTerm.trim() || printerFilter !== "all" || onlyOpen);

  const handleClearFilters = () => {
    setSearchTerm("");
    setPrinterFilter("all");
    setOnlyOpen(false);
  };

  const openCreate = () => {
    setActionError(null);
    setEditingVisit(null);
    setFormOpen(true);
  };

  const openEdit = (visit: PrinterVisit) => {
    setActionError(null);
    setEditingVisit(visit);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingVisit(null);
  };

  const handleSaved = () => {
    closeForm();
    void loadVisits();
  };

  const handleResolve = async (visit: PrinterVisit) => {
    setActionError(null);
    setResolvingId(visit.id);
    try {
      await resolvePrinterVisit(visit.id);
      void loadVisits();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setActionError("Visita não encontrada no servidor; a lista foi atualizada.");
        void loadVisits();
        return;
      }
      setActionError(getErrorMessage(err, "Não foi possível concluir a visita."));
    } finally {
      setResolvingId(null);
    }
  };

  const closeDelete = () => {
    if (deleteSubmitting) return;
    setDeletingVisit(null);
    setDeleteError(null);
  };

  const handleConfirmDelete = async () => {
    if (!deletingVisit) return;
    setDeleteSubmitting(true);
    setDeleteError(null);
    try {
      await deletePrinterVisit(deletingVisit.id);
      setDeletingVisit(null);
      void loadVisits();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setDeletingVisit(null);
        setActionError("Visita não encontrada no servidor; a lista foi atualizada.");
        void loadVisits();
        return;
      }
      setDeleteError(getErrorMessage(err, "Não foi possível excluir a visita."));
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const renderRowActions = (visit: PrinterVisit, printerName: string) => (
    <div className="flex items-center justify-end gap-1">
      {visit.planned_action !== "none" && !visit.resolved_at && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={resolvingId === visit.id}
          aria-busy={resolvingId === visit.id}
          aria-label={`Concluir visita de ${printerName} em ${formatDateBr(visit.visit_date)}`}
          onClick={() => void handleResolve(visit)}
        >
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{resolvingId === visit.id ? "Concluindo..." : "Concluir"}</span>
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-9 md:size-8"
        aria-label={`Editar visita de ${printerName} em ${formatDateBr(visit.visit_date)}`}
        title="Editar"
        onClick={() => openEdit(visit)}
      >
        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="size-9 md:size-8 hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
        aria-label={`Excluir visita de ${printerName} em ${formatDateBr(visit.visit_date)}`}
        title="Excluir"
        onClick={() => {
          setActionError(null);
          setDeleteError(null);
          setDeletingVisit(visit);
        }}
      >
        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
      </Button>
    </div>
  );

  const renderReturn = (visit: PrinterVisit) => {
    if (!visit.next_action_date) return <span className="text-[var(--text-muted)]">—</span>;
    const overdue = !visit.resolved_at && isVisitOverdue(visit.next_action_date);
    return (
      <span
        className={cn(
          "tabular-nums",
          overdue ? "text-[var(--status-danger)] font-medium" : "text-[var(--text-secondary)]"
        )}
      >
        {formatDateBr(visit.next_action_date)}
      </span>
    );
  };

  const renderStatus = (visit: PrinterVisit) => {
    if (visit.resolved_at) {
      return (
        <div className="space-y-0.5">
          <Badge tone="neutral">Concluída</Badge>
          {visit.resolved_reason && (
            <div className="text-xs text-[var(--text-muted)]">
              {RESOLVED_REASON_LABELS[visit.resolved_reason]}
            </div>
          )}
        </div>
      );
    }
    if (visit.planned_action === "none") {
      return <Badge tone="neutral">Registrada</Badge>;
    }
    return <Badge tone="warn">Pendente</Badge>;
  };

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Carregando visitas">
        <div className="h-9 w-full max-w-md rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        <Card>
          <CardContent className="p-0">
            <div className="divide-y divide-[var(--border-subtle)]">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-4 px-4 sm:px-5 py-3">
                  <div className="h-4 flex-1 max-w-36 rounded bg-[var(--bg-subtle)] animate-pulse" />
                  <div className="h-5 w-20 rounded-full bg-[var(--bg-subtle)] animate-pulse" />
                  <div className="h-4 flex-1 max-w-xs rounded bg-[var(--bg-subtle)] animate-pulse hidden sm:block" />
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div
      id="panel-visits"
      role="tabpanel"
      aria-label="Visitas técnicas"
      className="space-y-3"
    >
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative min-w-0 w-full sm:w-auto sm:flex-1 sm:min-w-[180px] sm:max-w-[220px]">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <Input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Buscar visita..."
              aria-label="Buscar visita"
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-44">
            <NativeSelect
              value={printerFilter}
              onChange={(event) => setPrinterFilter(event.target.value)}
              aria-label="Filtrar por impressora"
            >
              <option value="all">Todas as impressoras</option>
              {printers.map((printer) => (
                <option key={printer.id} value={String(printer.id)}>
                  {printer.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <button
            type="button"
            aria-pressed={onlyOpen}
            onClick={() => setOnlyOpen((prev) => !prev)}
            className={cn(
              "t-press h-9 w-full sm:w-auto px-3 rounded-lg text-[13px] font-medium cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
              onlyOpen
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--accent)]"
                : "bg-[var(--bg-subtle)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-primary)]"
            )}
          >
            Somente pendentes
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 w-full xl:w-auto shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void loadVisits()}
            disabled={refreshing}
            aria-busy={refreshing}
          >
            <RefreshCw
              className={cn("w-3.5 h-3.5", refreshing && "animate-spin")}
              aria-hidden="true"
            />
            <span>Atualizar</span>
          </Button>
          {canManage && (
            <Button type="button" variant="primary" onClick={openCreate}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Nova visita técnica</span>
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
        >
          {error}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
        >
          {actionError}
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          {filteredVisits.length === 0 ? (
            <EmptyState
              message={
                hasActiveFilters
                  ? "Nenhuma visita encontrada para os filtros aplicados."
                  : "Nenhuma visita registrada."
              }
              description={
                hasActiveFilters
                  ? "Ajuste a busca, a impressora ou o filtro de pendentes."
                  : canManage
                    ? "Use o botão Nova visita para registrar a primeira visita."
                    : undefined
              }
              action={
                hasActiveFilters ? (
                  <Button type="button" variant="secondary" size="sm" onClick={handleClearFilters}>
                    Limpar filtros
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                {filteredVisits.map((visit) => {
                  const printer = printerById.get(visit.printer_id);
                  const printerName = printer?.name ?? `Impressora #${visit.printer_id}`;

                  return (
                    <div key={visit.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                            {printerName}
                          </div>
                          {printer?.department_id?.name && (
                            <div className="text-xs text-[var(--text-muted)] truncate">
                              {printer.department_id.name}
                            </div>
                          )}
                        </div>
                        <span className="text-xs text-[var(--text-secondary)] tabular-nums shrink-0">
                          {formatDateBr(visit.visit_date)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={SUPPLY_LEVEL_TONES[visit.supply_level]}>
                          {SUPPLY_LEVEL_LABELS[visit.supply_level]}
                        </Badge>
                        {renderStatus(visit)}
                      </div>

                      <div className="text-xs text-[var(--text-secondary)]">
                        {PLANNED_ACTION_LABELS[visit.planned_action]} · {renderReturn(visit)}
                      </div>

                      {visit.notes?.trim() && (
                        <p className="text-xs text-[var(--text-muted)] break-words">{visit.notes.trim()}</p>
                      )}

                      {canManage && (
                        <div className="pt-1">{renderRowActions(visit, printerName)}</div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-[13px] border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border)]">
                      <th className="text-left py-2.5 pl-5 pr-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                        Impressora
                      </th>
                      <th className="text-left py-2.5 px-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                        Data da visita
                      </th>
                      <th className="text-left py-2.5 px-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                        Nível observado
                      </th>
                      <th className="text-left py-2.5 px-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                        Ação planejada
                      </th>
                      <th className="text-left py-2.5 px-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                        Status
                      </th>
                      <th
                        className={cn(
                          "text-left py-2.5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap",
                          canManage ? "px-3" : "pl-3 pr-5"
                        )}
                      >
                        Observações
                      </th>
                      {canManage && (
                        <th className="text-right py-2.5 pl-3 pr-5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                          Ações
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVisits.map((visit) => {
                      const printer = printerById.get(visit.printer_id);
                      const printerName = printer?.name ?? `Impressora #${visit.printer_id}`;

                      return (
                        <tr
                          key={visit.id}
                          className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                        >
                          <td className="py-2.5 pl-5 pr-3 align-middle">
                            <div className="font-medium text-[var(--text-primary)]">{printerName}</div>
                            {printer?.department_id?.name && (
                              <div className="text-xs text-[var(--text-muted)]">
                                {printer.department_id.name}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-middle text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                            {formatDateBr(visit.visit_date)}
                          </td>
                          <td className="py-2.5 px-3 align-middle">
                            <Badge tone={SUPPLY_LEVEL_TONES[visit.supply_level]}>
                              {SUPPLY_LEVEL_LABELS[visit.supply_level]}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                            <div className="text-[var(--text-primary)]">
                              {PLANNED_ACTION_LABELS[visit.planned_action]}
                            </div>
                            <div className="text-xs">{renderReturn(visit)}</div>
                          </td>
                          <td className="py-2.5 px-3 align-middle">{renderStatus(visit)}</td>
                          <td
                            className={cn(
                              "py-2.5 align-middle max-w-xs text-[var(--text-secondary)]",
                              canManage ? "px-3" : "pl-3 pr-5"
                            )}
                          >
                            <div className="truncate" title={visit.notes?.trim() || undefined}>
                              {visit.notes?.trim() || "—"}
                            </div>
                          </td>
                          {canManage && (
                            <td className="py-2.5 pl-3 pr-5 align-middle">
                              {renderRowActions(visit, printerName)}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {total > visits.length && (
        <p className="text-xs text-[var(--text-muted)] tabular-nums">
          Exibindo {visits.length} de {total} visitas.
        </p>
      )}

      {canManage && formOpen && (
        <VisitFormModal
          printers={printers}
          editingVisit={editingVisit}
          defaultPrinterId={parsedPrinterFilter ?? null}
          onClose={closeForm}
          onSaved={handleSaved}
        />
      )}

      {canManage && deletingVisit && (
        <Modal
          size="sm"
          onClose={closeDelete}
          closeDisabled={deleteSubmitting}
          title="Excluir visita"
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={deleteSubmitting}
                onClick={closeDelete}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="w-full sm:w-auto"
                disabled={deleteSubmitting}
                aria-busy={deleteSubmitting}
                onClick={() => void handleConfirmDelete()}
              >
                {deleteSubmitting ? "Excluindo..." : "Excluir"}
              </Button>
            </>
          }
        >
          <p className="text-[13px] text-[var(--text-secondary)]">
            Tem certeza que deseja excluir a visita (
            <span className="font-medium text-[var(--text-primary)]">
              {printerById.get(deletingVisit.printer_id)?.name ??
                `Impressora #${deletingVisit.printer_id}`}
            </span>{" "}
            em{" "}
            <span className="font-medium text-[var(--text-primary)] tabular-nums">
              {formatDateBr(deletingVisit.visit_date)}
            </span>
            )? Esta ação não pode ser desfeita.
          </p>
          {deleteError && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
            >
              {deleteError}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function ManutencoesSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Carregando histórico de manutenções">
      <div className="h-10 w-full max-w-80 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="h-9 w-full sm:w-52 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-9 w-full sm:w-44 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-9 w-full sm:w-72 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-9 w-36 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        </div>
      </div>
      <Card>
        <CardContent className="p-0">
          <div className="divide-y divide-[var(--border-subtle)]">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 sm:gap-4 px-4 sm:px-5 py-3">
                <div className="h-4 flex-1 min-w-0 max-w-36 rounded bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-5 w-20 sm:w-24 rounded-full bg-[var(--bg-subtle)] animate-pulse shrink-0" />
                <div className="h-4 flex-1 max-w-xs rounded bg-[var(--bg-subtle)] animate-pulse hidden sm:block" />
                <div className="h-4 w-20 rounded bg-[var(--bg-subtle)] animate-pulse hidden md:block" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export interface ManutencoesPageProps {
  embedded?: boolean;
  forcedTab?: TabKey;
  printerFilterId?: number | null;
  onPrinterFilterChange?: (printerId: number | null) => void;
}

export function ManutencoesPage({
  embedded = false,
  forcedTab,
  printerFilterId = null,
  onPrinterFilterChange,
}: ManutencoesPageProps = {}) {
  const { hasRole } = useAuth();
  const canManage = hasRole("member");

  const [internalActiveTab, setInternalActiveTab] = useState<TabKey>("maintenance");
  const activeTab = forcedTab ?? internalActiveTab;
  const setActiveTab = setInternalActiveTab;
  const [printers, setPrinters] = useState<PrinterApi[]>(() =>
    isPreviewMode ? initialPrintersApi : []
  );
  const [maintenanceItems, setMaintenanceItems] = useState<MaintenanceHistory[]>(() =>
    isPreviewMode ? initialMaintenanceHistory : []
  );
  const [maintenanceTotal, setMaintenanceTotal] = useState<number>(() =>
    isPreviewMode ? initialMaintenanceHistory.length : 0
  );
  const [trashItems, setTrashItems] = useState<PrinterTrashHistory[]>(() =>
    isPreviewMode ? initialTrashHistory : []
  );
  const [trashTotal, setTrashTotal] = useState<number>(() =>
    isPreviewMode ? initialTrashHistory.length : 0
  );

  const [timeStart, setTimeStart] = useState(() => daysAgoIso(30));
  const [timeEnd, setTimeEnd] = useState(() => daysAgoIso(0));
  const [internalPrinterFilter, setInternalPrinterFilter] = useState("all");
  const printerFilter =
    onPrinterFilterChange !== undefined
      ? printerFilterId !== null
        ? String(printerFilterId)
        : "all"
      : internalPrinterFilter;
  const setPrinterFilter = useCallback(
    (nextValue: string) => {
      if (onPrinterFilterChange) {
        onPrinterFilterChange(nextValue === "all" ? null : Number(nextValue));
      } else {
        setInternalPrinterFilter(nextValue);
      }
    },
    [onPrinterFilterChange]
  );
  const [searchTerm, setSearchTerm] = useState("");

  const [loading, setLoading] = useState(!isPreviewMode);
  const [hasLoaded, setHasLoaded] = useState(isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [maintenanceModalOpen, setMaintenanceModalOpen] = useState(false);
  const [editingMaintenance, setEditingMaintenance] = useState<MaintenanceHistory | null>(null);
  const [maintenancePrinterId, setMaintenancePrinterId] = useState("");
  const [maintenanceDate, setMaintenanceDate] = useState(() => daysAgoIso(0));
  const [maintenanceEventType, setMaintenanceEventType] = useState("Preventiva");
  const [maintenanceDescription, setMaintenanceDescription] = useState("");
  const [maintenanceFormError, setMaintenanceFormError] = useState<string | null>(null);
  const [maintenanceSubmitting, setMaintenanceSubmitting] = useState(false);

  const [deletingMaintenance, setDeletingMaintenance] = useState<MaintenanceHistory | null>(null);
  const [deleteMaintenanceError, setDeleteMaintenanceError] = useState<string | null>(null);
  const [deleteMaintenanceSubmitting, setDeleteMaintenanceSubmitting] = useState(false);

  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [editingTrash, setEditingTrash] = useState<PrinterTrashHistory | null>(null);
  const [trashPrinterId, setTrashPrinterId] = useState("");
  const [trashDate, setTrashDate] = useState(() => daysAgoIso(0));
  const [trashDescription, setTrashDescription] = useState("");
  const [trashFormError, setTrashFormError] = useState<string | null>(null);
  const [trashSubmitting, setTrashSubmitting] = useState(false);

  const [deletingTrash, setDeletingTrash] = useState<PrinterTrashHistory | null>(null);
  const [deleteTrashError, setDeleteTrashError] = useState<string | null>(null);
  const [deleteTrashSubmitting, setDeleteTrashSubmitting] = useState(false);

  const printersAbortRef = useRef<AbortController | null>(null);
  const historiesAbortRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(isPreviewMode);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const parsedPrinterFilter = useMemo(() => {
    if (printerFilter === "all") return undefined;
    const parsed = Number(printerFilter);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  }, [printerFilter]);

  const isInvalidDateRange = Boolean(timeStart && timeEnd && timeStart > timeEnd);
  const isIncompleteDateRange = !timeStart || !timeEnd;

  const activePreset = useMemo<PeriodPresetKey | null>(() => {
    const today = daysAgoIso(0);
    if (timeEnd !== today) return null;
    for (const preset of PERIOD_PRESETS) {
      if (timeStart === daysAgoIso(preset.days)) {
        return preset.key;
      }
    }
    return null;
  }, [timeStart, timeEnd]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() || printerFilter !== "all" || activePreset !== "30d"
  );

  const loadPrinters = useCallback(async () => {
    if (isPreviewMode) return;

    printersAbortRef.current?.abort();
    const controller = new AbortController();
    printersAbortRef.current = controller;

    try {
      const loadedPrinters = await listPrinters(undefined, controller.signal);
      if (!controller.signal.aborted) {
        setPrinters(loadedPrinters);
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setNotice(getErrorMessage(err, "Não foi possível carregar a lista de impressoras."));
    }
  }, []);

  const loadHistories = useCallback(
    async (isInitial: boolean) => {
      if (isPreviewMode) return;
      if (!timeStart || !timeEnd || timeStart > timeEnd) {
        historiesAbortRef.current?.abort();
        setLoading(false);
        setRefreshing(false);
        return;
      }

      historiesAbortRef.current?.abort();
      const controller = new AbortController();
      historiesAbortRef.current = controller;

      if (isInitial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);

      try {
        const filters = {
          time_start: timeStart,
          time_end: timeEnd,
          ...(parsedPrinterFilter !== undefined ? { printer_id: parsedPrinterFilter } : {}),
        };
        const [loadedMaintenance, loadedTrash] = await Promise.all([
          listMaintenanceHistory(filters, controller.signal),
          listTrashHistory(filters, controller.signal),
        ]);
        if (!controller.signal.aborted) {
          setMaintenanceItems(loadedMaintenance.historys);
          setMaintenanceTotal(loadedMaintenance.total);
          setTrashItems(loadedTrash.historys);
          setTrashTotal(loadedTrash.total);
          setHasLoaded(true);
          hasLoadedRef.current = true;
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setError(getErrorMessage(err, "Não foi possível carregar o histórico de manutenções."));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [timeStart, timeEnd, parsedPrinterFilter]
  );

  useEffect(() => {
    if (!isPreviewMode) {
      void loadPrinters();
    }
    return () => {
      printersAbortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, [loadPrinters]);

  useEffect(() => {
    if (isPreviewMode) return;
    void loadHistories(!hasLoadedRef.current);
    return () => {
      historiesAbortRef.current?.abort();
    };
  }, [loadHistories]);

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
    void loadPrinters();
    if (!isInvalidDateRange && !isIncompleteDateRange) {
      void loadHistories(!hasLoaded);
    }
  };

  const handleRetry = () => {
    setNotice(null);
    void loadPrinters();
    if (!isInvalidDateRange && !isIncompleteDateRange) {
      void loadHistories(!hasLoaded);
    }
  };

  const handleSelectPreset = (days: number) => {
    setTimeStart(daysAgoIso(days));
    setTimeEnd(daysAgoIso(0));
  };

  const handleClearFilters = () => {
    setSearchTerm("");
    setPrinterFilter("all");
    setTimeStart(daysAgoIso(30));
    setTimeEnd(daysAgoIso(0));
  };

  const printerById = useMemo(() => {
    const map = new Map<number, PrinterApi>();
    for (const printer of printers) {
      map.set(printer.id, printer);
    }
    return map;
  }, [printers]);

  const periodMaintenanceItems = useMemo(() => {
    if (isInvalidDateRange || isIncompleteDateRange) return [];
    if (!isPreviewMode) return maintenanceItems;
    return maintenanceItems
      .filter((item) => {
        const itemDate = toDateInputValue(item.date);
        if (itemDate < timeStart || itemDate > timeEnd) return false;
        if (parsedPrinterFilter !== undefined && item.printer_id !== parsedPrinterFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }, [
    maintenanceItems,
    parsedPrinterFilter,
    timeStart,
    timeEnd,
    isInvalidDateRange,
    isIncompleteDateRange,
  ]);

  const periodTrashItems = useMemo(() => {
    if (isInvalidDateRange || isIncompleteDateRange) return [];
    if (!isPreviewMode) return trashItems;
    return trashItems
      .filter((item) => {
        const itemDate = toDateInputValue(item.date);
        if (itemDate < timeStart || itemDate > timeEnd) return false;
        if (parsedPrinterFilter !== undefined && item.printer_id !== parsedPrinterFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }, [
    trashItems,
    parsedPrinterFilter,
    timeStart,
    timeEnd,
    isInvalidDateRange,
    isIncompleteDateRange,
  ]);

  const filteredMaintenanceItems = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return periodMaintenanceItems;
    return periodMaintenanceItems.filter((item) => {
      const printer = printerById.get(item.printer_id);
      const printerName = printer?.name ?? "";
      const deptName = printer?.department_id?.name ?? "";
      return (
        printerName.toLowerCase().includes(term) ||
        deptName.toLowerCase().includes(term) ||
        item.event_type.toLowerCase().includes(term) ||
        formatDate(item.date).toLowerCase().includes(term) ||
        (item.description ?? "").toLowerCase().includes(term)
      );
    });
  }, [periodMaintenanceItems, printerById, searchTerm]);

  const filteredTrashItems = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return periodTrashItems;
    return periodTrashItems.filter((item) => {
      const printer = printerById.get(item.printer_id);
      const printerName = printer?.name ?? "";
      const deptName = printer?.department_id?.name ?? "";
      return (
        printerName.toLowerCase().includes(term) ||
        deptName.toLowerCase().includes(term) ||
        formatDate(item.date).toLowerCase().includes(term) ||
        (item.description ?? "").toLowerCase().includes(term)
      );
    });
  }, [periodTrashItems, printerById, searchTerm]);

  const maintenanceCount = isPreviewMode ? periodMaintenanceItems.length : maintenanceTotal;
  const trashCount = isPreviewMode ? periodTrashItems.length : trashTotal;

  const getDefaultPrinterId = () => {
    if (
      parsedPrinterFilter !== undefined &&
      printers.some((printer) => printer.id === parsedPrinterFilter)
    ) {
      return String(parsedPrinterFilter);
    }
    return printers[0] ? String(printers[0].id) : "";
  };

  const openCreateMaintenanceModal = () => {
    setNotice(null);
    setEditingMaintenance(null);
    setMaintenancePrinterId(getDefaultPrinterId());
    setMaintenanceDate(daysAgoIso(0));
    setMaintenanceEventType("Preventiva");
    setMaintenanceDescription("");
    setMaintenanceFormError(null);
    setMaintenanceModalOpen(true);
  };

  const openEditMaintenanceModal = (item: MaintenanceHistory) => {
    setNotice(null);
    setEditingMaintenance(item);
    setMaintenancePrinterId(String(item.printer_id));
    setMaintenanceDate(toDateInputValue(item.date) || daysAgoIso(0));
    setMaintenanceEventType(item.event_type);
    setMaintenanceDescription(item.description ?? "");
    setMaintenanceFormError(null);
    setMaintenanceModalOpen(true);
  };

  const closeMaintenanceModal = () => {
    if (maintenanceSubmitting) return;
    setMaintenanceModalOpen(false);
    setEditingMaintenance(null);
    setMaintenanceFormError(null);
  };

  const notifyIfOutsideActiveFilter = (printerId: number, date: string) => {
    const outOfPeriod =
      Boolean(timeStart && timeEnd && !isInvalidDateRange) &&
      (date < timeStart || date > timeEnd);
    const outOfPrinter =
      parsedPrinterFilter !== undefined && printerId !== parsedPrinterFilter;
    if (outOfPeriod || outOfPrinter) {
      setNotice(
        "Registro salvo fora dos filtros ativos; ajuste o período ou a impressora para visualizá-lo."
      );
    }
  };

  const handleMaintenanceSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMaintenanceFormError(null);

    if (!editingMaintenance && printers.length === 0) {
      setMaintenanceFormError("Cadastre uma impressora antes de registrar uma manutenção.");
      return;
    }

    const parsedPrinterId = Number(maintenancePrinterId);
    const trimmedDate = maintenanceDate.trim();
    const trimmedEventType = maintenanceEventType.trim();
    const trimmedDescription = maintenanceDescription.trim();

    if (!Number.isInteger(parsedPrinterId) || parsedPrinterId <= 0) {
      setMaintenanceFormError("Selecione uma impressora válida.");
      return;
    }
    if (!trimmedDate) {
      setMaintenanceFormError("Informe a data da manutenção.");
      return;
    }
    if (!trimmedEventType) {
      setMaintenanceFormError("Informe o tipo de evento da manutenção.");
      return;
    }

    const payload: MaintenanceHistoryPayload = {
      printer_id: parsedPrinterId,
      date: trimmedDate,
      event_type: trimmedEventType,
      description: trimmedDescription || null,
    };

    if (isPreviewMode) {
      if (editingMaintenance) {
        setMaintenanceItems((prev) =>
          prev.map((item) =>
            item.id === editingMaintenance.id ? { ...item, ...payload } : item
          )
        );
      } else {
        setMaintenanceItems((prev) => {
          const nextId = prev.reduce((max, item) => Math.max(max, item.id), 0) + 1;
          return [{ id: nextId, ...payload }, ...prev];
        });
      }
      setMaintenanceModalOpen(false);
      setEditingMaintenance(null);
      notifyIfOutsideActiveFilter(payload.printer_id, payload.date);
      return;
    }

    setMaintenanceSubmitting(true);
    try {
      if (editingMaintenance) {
        await updateMaintenanceHistory(editingMaintenance.id, payload);
      } else {
        await createMaintenanceHistory(payload);
      }
      setMaintenanceModalOpen(false);
      setEditingMaintenance(null);
      notifyIfOutsideActiveFilter(payload.printer_id, payload.date);
      if (!isInvalidDateRange && !isIncompleteDateRange) {
        void loadHistories(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setMaintenanceModalOpen(false);
        setEditingMaintenance(null);
        setNotice("Registro de manutenção não encontrado no servidor; a lista foi atualizada.");
        void loadHistories(false);
        return;
      }
      setMaintenanceFormError(
        getErrorMessage(err, "Não foi possível salvar o registro de manutenção.")
      );
    } finally {
      setMaintenanceSubmitting(false);
    }
  };

  const openDeleteMaintenanceModal = (item: MaintenanceHistory) => {
    setNotice(null);
    setDeletingMaintenance(item);
    setDeleteMaintenanceError(null);
  };

  const closeDeleteMaintenanceModal = () => {
    if (deleteMaintenanceSubmitting) return;
    setDeletingMaintenance(null);
    setDeleteMaintenanceError(null);
  };

  const handleConfirmDeleteMaintenance = async () => {
    if (!deletingMaintenance) return;

    if (isPreviewMode) {
      setMaintenanceItems((prev) =>
        prev.filter((item) => item.id !== deletingMaintenance.id)
      );
      setDeletingMaintenance(null);
      return;
    }

    setDeleteMaintenanceSubmitting(true);
    setDeleteMaintenanceError(null);
    try {
      await deleteMaintenanceHistory(deletingMaintenance.id);
      setDeletingMaintenance(null);
      if (!isInvalidDateRange && !isIncompleteDateRange) {
        void loadHistories(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setDeletingMaintenance(null);
        setNotice("Registro de manutenção não encontrado no servidor; a lista foi atualizada.");
        void loadHistories(false);
        return;
      }
      setDeleteMaintenanceError(
        getErrorMessage(err, "Não foi possível excluir o registro de manutenção.")
      );
    } finally {
      setDeleteMaintenanceSubmitting(false);
    }
  };

  const openCreateTrashModal = () => {
    setNotice(null);
    setEditingTrash(null);
    setTrashPrinterId(getDefaultPrinterId());
    setTrashDate(daysAgoIso(0));
    setTrashDescription("");
    setTrashFormError(null);
    setTrashModalOpen(true);
  };

  const openEditTrashModal = (item: PrinterTrashHistory) => {
    setNotice(null);
    setEditingTrash(item);
    setTrashPrinterId(String(item.printer_id));
    setTrashDate(toDateInputValue(item.date) || daysAgoIso(0));
    setTrashDescription(item.description ?? "");
    setTrashFormError(null);
    setTrashModalOpen(true);
  };

  const closeTrashModal = () => {
    if (trashSubmitting) return;
    setTrashModalOpen(false);
    setEditingTrash(null);
    setTrashFormError(null);
  };

  const handleTrashSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTrashFormError(null);

    if (!editingTrash && printers.length === 0) {
      setTrashFormError("Cadastre uma impressora antes de registrar uma limpeza.");
      return;
    }

    const parsedPrinterId = Number(trashPrinterId);
    const trimmedDate = trashDate.trim();
    const trimmedDescription = trashDescription.trim();

    if (!Number.isInteger(parsedPrinterId) || parsedPrinterId <= 0) {
      setTrashFormError("Selecione uma impressora válida.");
      return;
    }
    if (!trimmedDate) {
      setTrashFormError("Informe a data da limpeza.");
      return;
    }

    const payload: PrinterTrashHistoryPayload = {
      printer_id: parsedPrinterId,
      date: trimmedDate,
      description: trimmedDescription || null,
    };

    if (isPreviewMode) {
      if (editingTrash) {
        setTrashItems((prev) =>
          prev.map((item) => (item.id === editingTrash.id ? { ...item, ...payload } : item))
        );
      } else {
        setTrashItems((prev) => {
          const nextId = prev.reduce((max, item) => Math.max(max, item.id), 0) + 1;
          return [{ id: nextId, ...payload }, ...prev];
        });
      }
      setTrashModalOpen(false);
      setEditingTrash(null);
      notifyIfOutsideActiveFilter(payload.printer_id, payload.date);
      return;
    }

    setTrashSubmitting(true);
    try {
      if (editingTrash) {
        await updateTrashHistory(editingTrash.id, payload);
      } else {
        await createTrashHistory(payload);
      }
      setTrashModalOpen(false);
      setEditingTrash(null);
      notifyIfOutsideActiveFilter(payload.printer_id, payload.date);
      if (!isInvalidDateRange && !isIncompleteDateRange) {
        void loadHistories(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setTrashModalOpen(false);
        setEditingTrash(null);
        setNotice("Registro de limpeza não encontrado no servidor; a lista foi atualizada.");
        void loadHistories(false);
        return;
      }
      setTrashFormError(
        getErrorMessage(err, "Não foi possível salvar o registro de limpeza.")
      );
    } finally {
      setTrashSubmitting(false);
    }
  };

  const openDeleteTrashModal = (item: PrinterTrashHistory) => {
    setNotice(null);
    setDeletingTrash(item);
    setDeleteTrashError(null);
  };

  const closeDeleteTrashModal = () => {
    if (deleteTrashSubmitting) return;
    setDeletingTrash(null);
    setDeleteTrashError(null);
  };

  const handleConfirmDeleteTrash = async () => {
    if (!deletingTrash) return;

    if (isPreviewMode) {
      setTrashItems((prev) => prev.filter((item) => item.id !== deletingTrash.id));
      setDeletingTrash(null);
      return;
    }

    setDeleteTrashSubmitting(true);
    setDeleteTrashError(null);
    try {
      await deleteTrashHistory(deletingTrash.id);
      setDeletingTrash(null);
      if (!isInvalidDateRange && !isIncompleteDateRange) {
        void loadHistories(false);
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setDeletingTrash(null);
        setNotice("Registro de limpeza não encontrado no servidor; a lista foi atualizada.");
        void loadHistories(false);
        return;
      }
      setDeleteTrashError(
        getErrorMessage(err, "Não foi possível excluir o registro de limpeza.")
      );
    } finally {
      setDeleteTrashSubmitting(false);
    }
  };

  const isInitialLoading = !isPreviewMode && loading && !hasLoaded;

  if (isInitialLoading) {
    return <ManutencoesSkeleton />;
  }

  return (
    <div className="space-y-5">
      {!isPreviewMode && error && activeTab !== "visits" && (
        <Card>
          <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Não foi possível carregar o histórico de manutenções
              </p>
              <p className="text-xs text-[var(--text-secondary)]">{error}</p>
            </div>
            <Button type="button" variant="secondary" size="sm" onClick={handleRetry}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      )}

      {notice && (
        <div
          role="status"
          className="t-text-swap flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]"
        >
          <span>{notice}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setNotice(null)}>
            Dispensar
          </Button>
        </div>
      )}

      {(isPreviewMode || hasLoaded) && (
        <>
          {!embedded && (
            <UnderlineTabs
              ariaLabel="Seções de manutenção e limpeza de lixeira"
              value={activeTab}
              onChange={setActiveTab}
              items={[
                { value: "maintenance", label: "Manutenções", count: maintenanceCount },
                { value: "trash", label: "Limpeza de lixeira", count: trashCount },
                { value: "visits", label: "Visitas técnicas" },
              ]}
            />
          )}

          {activeTab === "visits" ? (
            <VisitsPanel
              printers={printers}
              printerById={printerById}
              canManage={canManage}
              printerFilterId={printerFilterId}
              onPrinterFilterChange={onPrinterFilterChange}
            />
          ) : (
            <>
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              <div className="relative min-w-0 w-full sm:w-auto sm:flex-1 sm:min-w-[180px] sm:max-w-[220px]">
                <Search
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                  aria-hidden="true"
                />
                <Input
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  placeholder={
                    activeTab === "maintenance"
                      ? "Buscar manutenção..."
                      : "Buscar limpeza..."
                  }
                  aria-label={
                    activeTab === "maintenance"
                      ? "Buscar manutenção"
                      : "Buscar limpeza de lixeira"
                  }
                  className="pl-9"
                />
              </div>

              <div className="w-full sm:w-44">
                <NativeSelect
                  value={printerFilter}
                  onChange={(event) => setPrinterFilter(event.target.value)}
                  aria-label="Filtrar por impressora"
                >
                  <option value="all">Todas as impressoras</option>
                  {printers.map((printer) => (
                    <option key={printer.id} value={String(printer.id)}>
                      {printer.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto max-w-full">
                <div
                  role="group"
                  aria-label="Período rápido"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] shrink-0"
                >
                  {PERIOD_PRESETS.map((preset) => {
                    const selected = activePreset === preset.key;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => handleSelectPreset(preset.days)}
                        className={cn(
                          "t-press h-9 sm:h-8 px-3 sm:px-2.5 rounded-md text-xs font-medium tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                          selected
                            ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent"
                        )}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 w-full sm:flex sm:w-auto min-w-0">
                  <Input
                    type="date"
                    value={timeStart}
                    onChange={(event) => setTimeStart(event.target.value)}
                    aria-label="Data inicial"
                    className="w-full sm:w-36 tabular-nums"
                  />
                  <span className="text-xs text-[var(--text-muted)]" aria-hidden="true">
                    até
                  </span>
                  <Input
                    type="date"
                    value={timeEnd}
                    onChange={(event) => setTimeEnd(event.target.value)}
                    aria-label="Data final"
                    className="w-full sm:w-36 tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 w-full xl:w-auto shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleRefresh}
                disabled={refreshing}
                aria-busy={refreshing}
              >
                <RefreshCw
                  className={cn("w-3.5 h-3.5", refreshing && "animate-spin")}
                  aria-hidden="true"
                />
                <span>Atualizar</span>
              </Button>
              {canManage && (
                <Button
                  type="button"
                  variant="primary"
                  onClick={
                    activeTab === "maintenance"
                      ? openCreateMaintenanceModal
                      : openCreateTrashModal
                  }
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {activeTab === "maintenance" ? "Nova manutenção" : "Nova limpeza de lixeira"}
                  </span>
                </Button>
              )}
            </div>
          </div>

          {isInvalidDateRange && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
            >
              A data inicial não pode ser maior que a data final. Ajuste o período para consultar o histórico.
            </div>
          )}

          {!isInvalidDateRange && isIncompleteDateRange && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
            >
              Informe a data inicial e a data final para consultar o histórico.
            </div>
          )}

          {!isInvalidDateRange &&
            !isIncompleteDateRange &&
            (isPreviewMode || !error) &&
            (activeTab === "maintenance" ? (
              <div
                id="panel-maintenance"
                role="tabpanel"
                aria-label="Manutenções"
                className="space-y-3"
              >
                <Card>
                  <CardContent className="p-0">
                    {filteredMaintenanceItems.length === 0 ? (
                      <EmptyState
                        message={
                          hasActiveFilters
                            ? "Nenhuma manutenção encontrada para os filtros aplicados."
                            : "Nenhuma manutenção registrada no período."
                        }
                        description={
                          hasActiveFilters
                            ? "Ajuste a busca, a impressora ou o período selecionado."
                            : canManage
                              ? "Use o botão Nova manutenção para registrar a primeira ocorrência."
                              : undefined
                        }
                        action={
                          hasActiveFilters ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={handleClearFilters}
                            >
                              Limpar filtros
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <>
                        <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                          {filteredMaintenanceItems.map((item) => {
                            const printer = printerById.get(item.printer_id);
                            const printerName = printer?.name ?? `Impressora #${item.printer_id}`;
                            const departmentName = printer?.department_id?.name;

                            return (
                              <div key={item.id} className="p-4 space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                      {printerName}
                                    </div>
                                    {departmentName && (
                                      <div className="text-xs text-[var(--text-muted)] truncate">
                                        {departmentName}
                                      </div>
                                    )}
                                  </div>
                                  <span className="text-xs text-[var(--text-secondary)] tabular-nums shrink-0">
                                    {formatDate(item.date)}
                                  </span>
                                </div>

                                <div className="min-w-0 space-y-0.5">
                                  <div className="text-xs font-medium text-[var(--text-primary)]">
                                    {item.event_type}
                                  </div>
                                  {item.description?.trim() && (
                                    <p className="text-xs text-[var(--text-muted)] break-words">
                                      {item.description.trim()}
                                    </p>
                                  )}
                                </div>

                                {canManage && (
                                  <div className="flex items-center justify-end gap-1 pt-1">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="size-9 sm:size-8"
                                      aria-label={`Editar manutenção de ${printerName} em ${formatDate(item.date)}`}
                                      title="Editar"
                                      onClick={() => openEditMaintenanceModal(item)}
                                    >
                                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="size-9 sm:size-8 hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                      aria-label={`Excluir manutenção de ${printerName} em ${formatDate(item.date)}`}
                                      title="Excluir"
                                      onClick={() => openDeleteMaintenanceModal(item)}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-[13px] border-collapse">
                            <thead>
                              <tr className="border-b border-[var(--border)]">
                                <th className="text-left py-2.5 pl-5 pr-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                                  Impressora
                                </th>
                                <th className="text-left py-2.5 px-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                                  Tipo / Observações
                                </th>
                                <th
                                  className={cn(
                                    "text-left py-2.5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap w-32",
                                    canManage ? "px-3" : "pl-3 pr-5"
                                  )}
                                >
                                  Data
                                </th>
                                {canManage && (
                                  <th className="text-right py-2.5 pl-3 pr-5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap w-24">
                                    Ações
                                  </th>
                                )}
                              </tr>
                            </thead>
                            <tbody>
                              {filteredMaintenanceItems.map((item) => {
                                const printer = printerById.get(item.printer_id);
                                const printerName = printer?.name ?? `Impressora #${item.printer_id}`;
                                const departmentName = printer?.department_id?.name;

                                return (
                                  <tr
                                    key={item.id}
                                    className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                                  >
                                    <td className="py-2.5 pl-5 pr-3 align-middle">
                                      <div className="font-medium text-[var(--text-primary)]">
                                        {printerName}
                                      </div>
                                      {departmentName && (
                                        <div className="text-xs text-[var(--text-muted)]">
                                          {departmentName}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 align-middle">
                                      <div className="font-medium text-[var(--text-primary)]">
                                        {item.event_type}
                                      </div>
                                      {item.description?.trim() && (
                                        <div className="text-xs text-[var(--text-muted)] mt-0.5">
                                          {item.description.trim()}
                                        </div>
                                      )}
                                    </td>
                                    <td
                                      className={cn(
                                        "py-2.5 align-middle text-[var(--text-secondary)] tabular-nums whitespace-nowrap",
                                        canManage ? "px-3" : "pl-3 pr-5"
                                      )}
                                    >
                                      {formatDate(item.date)}
                                    </td>
                                    {canManage && (
                                      <td className="py-2.5 pl-3 pr-5 align-middle">
                                        <div className="flex items-center justify-end gap-1">
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            className="size-8"
                                            aria-label={`Editar manutenção de ${printerName} em ${formatDate(item.date)}`}
                                            title="Editar"
                                            onClick={() => openEditMaintenanceModal(item)}
                                          >
                                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            className="size-8 hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                            aria-label={`Excluir manutenção de ${printerName} em ${formatDate(item.date)}`}
                                            title="Excluir"
                                            onClick={() => openDeleteMaintenanceModal(item)}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                          </Button>
                                        </div>
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>

                {!isPreviewMode && maintenanceTotal > maintenanceItems.length && (
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    Exibindo {maintenanceItems.length} de {maintenanceTotal} registros no período selecionado.
                  </p>
                )}
              </div>
            ) : (
              <div
                id="panel-trash"
                role="tabpanel"
                aria-label="Limpeza de Lixeira"
                className="space-y-3"
              >
                <Card>
                  <CardContent className="p-0">
                    {filteredTrashItems.length === 0 ? (
                      <EmptyState
                        message={
                          hasActiveFilters
                            ? "Nenhuma limpeza encontrada para os filtros aplicados."
                            : "Nenhuma limpeza de lixeira registrada no período."
                        }
                        description={
                          hasActiveFilters
                            ? "Ajuste a busca, a impressora ou o período selecionado."
                            : canManage
                              ? "Use o botão Nova limpeza para registrar a primeira ocorrência."
                              : undefined
                        }
                        action={
                          hasActiveFilters ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={handleClearFilters}
                            >
                              Limpar filtros
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <>
                        <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                          {filteredTrashItems.map((item) => {
                            const printer = printerById.get(item.printer_id);
                            const printerName = printer?.name ?? `Impressora #${item.printer_id}`;
                            const departmentName = printer?.department_id?.name;

                            return (
                              <div key={item.id} className="p-4 space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                      {printerName}
                                    </div>
                                    {departmentName && (
                                      <div className="text-xs text-[var(--text-muted)] truncate">
                                        {departmentName}
                                      </div>
                                    )}
                                  </div>
                                  <span className="text-xs text-[var(--text-secondary)] tabular-nums shrink-0">
                                    {formatDate(item.date)}
                                  </span>
                                </div>

                                <div className="min-w-0 space-y-0.5">
                                  <div className="text-xs font-medium text-[var(--text-primary)]">
                                    Limpeza de lixeira
                                  </div>
                                  {item.description?.trim() && (
                                    <p className="text-xs text-[var(--text-muted)] break-words">
                                      {item.description.trim()}
                                    </p>
                                  )}
                                </div>

                                {canManage && (
                                  <div className="flex items-center justify-end gap-1 pt-1">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="size-9 sm:size-8"
                                      aria-label={`Editar limpeza de ${printerName} em ${formatDate(item.date)}`}
                                      title="Editar"
                                      onClick={() => openEditTrashModal(item)}
                                    >
                                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="size-9 sm:size-8 hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                      aria-label={`Excluir limpeza de ${printerName} em ${formatDate(item.date)}`}
                                      title="Excluir"
                                      onClick={() => openDeleteTrashModal(item)}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full text-[13px] border-collapse">
                            <thead>
                              <tr className="border-b border-[var(--border)]">
                                <th className="text-left py-2.5 pl-5 pr-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                                  Impressora
                                </th>
                                <th className="text-left py-2.5 px-3 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap">
                                  Tipo / Observações
                                </th>
                                <th
                                  className={cn(
                                    "text-left py-2.5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap w-32",
                                    canManage ? "px-3" : "pl-3 pr-5"
                                  )}
                                >
                                  Data
                                </th>
                                {canManage && (
                                  <th className="text-right py-2.5 pl-3 pr-5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap w-24">
                                    Ações
                                  </th>
                                )}
                              </tr>
                            </thead>
                            <tbody>
                              {filteredTrashItems.map((item) => {
                                const printer = printerById.get(item.printer_id);
                                const printerName = printer?.name ?? `Impressora #${item.printer_id}`;
                                const departmentName = printer?.department_id?.name;

                                return (
                                  <tr
                                    key={item.id}
                                    className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                                  >
                                    <td className="py-2.5 pl-5 pr-3 align-middle">
                                      <div className="font-medium text-[var(--text-primary)]">
                                        {printerName}
                                      </div>
                                      {departmentName && (
                                        <div className="text-xs text-[var(--text-muted)]">
                                          {departmentName}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-3 align-middle">
                                      <div className="font-medium text-[var(--text-primary)]">
                                        Limpeza de lixeira
                                      </div>
                                      {item.description?.trim() && (
                                        <div className="text-xs text-[var(--text-muted)] mt-0.5">
                                          {item.description.trim()}
                                        </div>
                                      )}
                                    </td>
                                    <td
                                      className={cn(
                                        "py-2.5 align-middle text-[var(--text-secondary)] tabular-nums whitespace-nowrap",
                                        canManage ? "px-3" : "pl-3 pr-5"
                                      )}
                                    >
                                      {formatDate(item.date)}
                                    </td>
                                    {canManage && (
                                      <td className="py-2.5 pl-3 pr-5 align-middle">
                                        <div className="flex items-center justify-end gap-1">
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            className="size-8"
                                            aria-label={`Editar limpeza de ${printerName} em ${formatDate(item.date)}`}
                                            title="Editar"
                                            onClick={() => openEditTrashModal(item)}
                                          >
                                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            className="size-8 hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                            aria-label={`Excluir limpeza de ${printerName} em ${formatDate(item.date)}`}
                                            title="Excluir"
                                            onClick={() => openDeleteTrashModal(item)}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                          </Button>
                                        </div>
                                      </td>
                                    )}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>

                {!isPreviewMode && trashTotal > trashItems.length && (
                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                    Exibindo {trashItems.length} de {trashTotal} registros no período selecionado.
                  </p>
                )}
              </div>
            ))}
            </>
          )}
        </>
      )}

      {maintenanceModalOpen && (
        <Modal
          onClose={closeMaintenanceModal}
          closeDisabled={maintenanceSubmitting}
          title={editingMaintenance ? "Editar manutenção" : "Nova manutenção"}
          description="Registre a intervenção técnica realizada na impressora."
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={maintenanceSubmitting}
                onClick={closeMaintenanceModal}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="maintenance-form"
                variant="primary"
                className="w-full sm:w-auto"
                disabled={maintenanceSubmitting || (!editingMaintenance && printers.length === 0)}
                aria-busy={maintenanceSubmitting}
              >
                {maintenanceSubmitting ? "Salvando..." : "Salvar"}
              </Button>
            </>
          }
        >
          <form
            id="maintenance-form"
            onSubmit={handleMaintenanceSubmit}
            className="space-y-4"
            noValidate
          >
            {maintenanceFormError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {maintenanceFormError}
              </div>
            )}

            {!editingMaintenance && printers.length === 0 && (
              <div
                role="status"
                className="rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
              >
                Nenhuma impressora cadastrada. Cadastre uma impressora antes de continuar.
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="maintenance-printer"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Impressora
              </label>
              <NativeSelect
                id="maintenance-printer"
                required
                disabled={maintenanceSubmitting || (!editingMaintenance && printers.length === 0)}
                value={maintenancePrinterId}
                onChange={(event) => setMaintenancePrinterId(event.target.value)}
                className="text-base sm:text-[13px]"
              >
                {editingMaintenance &&
                  !printers.some((printer) => printer.id === editingMaintenance.printer_id) && (
                    <option value={String(editingMaintenance.printer_id)}>
                      Impressora #{editingMaintenance.printer_id}
                    </option>
                  )}
                {!editingMaintenance && printers.length === 0 ? (
                  <option value="">Nenhuma impressora cadastrada</option>
                ) : (
                  printers.map((printer) => (
                    <option key={printer.id} value={String(printer.id)}>
                      {printer.name}
                    </option>
                  ))
                )}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="maintenance-date"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Data
              </label>
              <Input
                id="maintenance-date"
                type="date"
                required
                disabled={maintenanceSubmitting}
                value={maintenanceDate}
                onChange={(event) => setMaintenanceDate(event.target.value)}
                className="tabular-nums text-base sm:text-[13px]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="maintenance-event-type"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Tipo de evento
              </label>
              <Input
                id="maintenance-event-type"
                type="text"
                list="maintenance-event-type-options"
                required
                disabled={maintenanceSubmitting}
                value={maintenanceEventType}
                onChange={(event) => setMaintenanceEventType(event.target.value)}
                placeholder="Ex.: Preventiva"
                className="text-base sm:text-[13px]"
              />
              <datalist id="maintenance-event-type-options">
                {MAINTENANCE_TYPE_SUGGESTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="maintenance-description"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Observações
              </label>
              <textarea
                id="maintenance-description"
                disabled={maintenanceSubmitting}
                value={maintenanceDescription}
                onChange={(event) => setMaintenanceDescription(event.target.value)}
                placeholder="Opcional: detalhes do serviço realizado"
                className={TEXTAREA_CLASSES}
              />
            </div>
          </form>
        </Modal>
      )}

      {deletingMaintenance && (
        <Modal
          size="sm"
          onClose={closeDeleteMaintenanceModal}
          closeDisabled={deleteMaintenanceSubmitting}
          title="Excluir manutenção"
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={deleteMaintenanceSubmitting}
                onClick={closeDeleteMaintenanceModal}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="w-full sm:w-auto"
                disabled={deleteMaintenanceSubmitting}
                aria-busy={deleteMaintenanceSubmitting}
                onClick={() => void handleConfirmDeleteMaintenance()}
              >
                {deleteMaintenanceSubmitting ? "Excluindo..." : "Excluir"}
              </Button>
            </>
          }
        >
          <p className="text-[13px] text-[var(--text-secondary)]">
            Tem certeza que deseja excluir o registro de manutenção (
            <span className="font-medium text-[var(--text-primary)]">
              {printerById.get(deletingMaintenance.printer_id)?.name ??
                `Impressora #${deletingMaintenance.printer_id}`}
            </span>{" "}
            em{" "}
            <span className="font-medium text-[var(--text-primary)] tabular-nums">
              {formatDate(deletingMaintenance.date)}
            </span>
            )? Esta ação não pode ser desfeita.
          </p>
          {deleteMaintenanceError && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
            >
              {deleteMaintenanceError}
            </div>
          )}
        </Modal>
      )}

      {trashModalOpen && (
        <Modal
          onClose={closeTrashModal}
          closeDisabled={trashSubmitting}
          title={editingTrash ? "Editar limpeza de lixeira" : "Nova limpeza de lixeira"}
          description="Informe a data e a impressora em que o reservatório de resíduos foi limpo."
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={trashSubmitting}
                onClick={closeTrashModal}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="trash-form"
                variant="primary"
                className="w-full sm:w-auto"
                disabled={trashSubmitting || (!editingTrash && printers.length === 0)}
                aria-busy={trashSubmitting}
              >
                {trashSubmitting ? "Salvando..." : "Salvar"}
              </Button>
            </>
          }
        >
          <form id="trash-form" onSubmit={handleTrashSubmit} className="space-y-4" noValidate>
            {trashFormError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {trashFormError}
              </div>
            )}

            {!editingTrash && printers.length === 0 && (
              <div
                role="status"
                className="rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
              >
                Nenhuma impressora cadastrada. Cadastre uma impressora antes de continuar.
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="trash-printer"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Impressora
              </label>
              <NativeSelect
                id="trash-printer"
                required
                disabled={trashSubmitting || (!editingTrash && printers.length === 0)}
                value={trashPrinterId}
                onChange={(event) => setTrashPrinterId(event.target.value)}
                className="text-base sm:text-[13px]"
              >
                {editingTrash &&
                  !printers.some((printer) => printer.id === editingTrash.printer_id) && (
                    <option value={String(editingTrash.printer_id)}>
                      Impressora #{editingTrash.printer_id}
                    </option>
                  )}
                {!editingTrash && printers.length === 0 ? (
                  <option value="">Nenhuma impressora cadastrada</option>
                ) : (
                  printers.map((printer) => (
                    <option key={printer.id} value={String(printer.id)}>
                      {printer.name}
                    </option>
                  ))
                )}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="trash-date"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Data
              </label>
              <Input
                id="trash-date"
                type="date"
                required
                disabled={trashSubmitting}
                value={trashDate}
                onChange={(event) => setTrashDate(event.target.value)}
                className="tabular-nums text-base sm:text-[13px]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="trash-description"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Observações
              </label>
              <textarea
                id="trash-description"
                disabled={trashSubmitting}
                value={trashDescription}
                onChange={(event) => setTrashDescription(event.target.value)}
                placeholder="Opcional: observações sobre a limpeza de lixeira"
                className={TEXTAREA_CLASSES}
              />
            </div>
          </form>
        </Modal>
      )}

      {deletingTrash && (
        <Modal
          size="sm"
          onClose={closeDeleteTrashModal}
          closeDisabled={deleteTrashSubmitting}
          title="Excluir registro de limpeza"
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={deleteTrashSubmitting}
                onClick={closeDeleteTrashModal}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="w-full sm:w-auto"
                disabled={deleteTrashSubmitting}
                aria-busy={deleteTrashSubmitting}
                onClick={() => void handleConfirmDeleteTrash()}
              >
                {deleteTrashSubmitting ? "Excluindo..." : "Excluir"}
              </Button>
            </>
          }
        >
          <p className="text-[13px] text-[var(--text-secondary)]">
            Tem certeza que deseja excluir o registro de limpeza (
            <span className="font-medium text-[var(--text-primary)]">
              {printerById.get(deletingTrash.printer_id)?.name ??
                `Impressora #${deletingTrash.printer_id}`}
            </span>{" "}
            em{" "}
            <span className="font-medium text-[var(--text-primary)] tabular-nums">
              {formatDate(deletingTrash.date)}
            </span>
            )? Esta ação não pode ser desfeita.
          </p>
          {deleteTrashError && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
            >
              {deleteTrashError}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
