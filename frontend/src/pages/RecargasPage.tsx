import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useAuth } from "../context/AuthContext";
import {
  initialPrintersApi,
  initialRefillHistory,
  initialSupplies,
  initialSupplyTypes,
} from "../data/mockData";
import { cn } from "../lib/utils";
import { ApiError } from "../services/api";
import {
  createRefillHistory,
  deleteRefillHistory,
  listRefillHistory,
  updateRefillHistory,
} from "../services/history";
import { listPrinters } from "../services/printers";
import { listSupplies, listSupplyTypes } from "../services/supplies";
import type {
  PrinterApi,
  RefillHistory,
  RefillHistoryPayload,
  Supply,
  SupplyType,
} from "../types";
import { Badge } from "../components/ui/StatusBadge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { EmptyState } from "../components/ui/EmptyState";
import { Input, NativeSelect } from "../components/ui/input";

const PERIOD_PRESETS = [
  { key: "7d", label: "7d", days: 7 },
  { key: "30d", label: "30d", days: 30 },
  { key: "90d", label: "90d", days: 90 },
] as const;

const EVENT_TYPE_SUGGESTIONS = ["Recarga", "Troca de suprimento", "Substituição"] as const;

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

function toDateInputValue(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match?.[1] ?? todayIso();
}

function formatDateBr(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function isAbortError(err: unknown, signal: AbortSignal): boolean {
  return signal.aborted || (err instanceof DOMException && err.name === "AbortError");
}

function RefillsSkeleton() {
  return (
    <Card aria-busy="true" aria-label="Carregando histórico de recargas">
      <CardContent className="p-0">
        <div className="divide-y divide-[var(--border-subtle)]">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3 sm:gap-4 px-4 py-3">
              <div className="h-4 flex-1 min-w-0 max-w-36 rounded bg-[var(--bg-subtle)] animate-pulse" />
              <div className="h-5 w-24 sm:w-32 rounded-full bg-[var(--bg-subtle)] animate-pulse shrink-0" />
              <div className="h-4 w-24 rounded bg-[var(--bg-subtle)] animate-pulse hidden sm:block" />
              <div className="h-4 w-20 rounded bg-[var(--bg-subtle)] animate-pulse hidden md:block" />
              <div className="h-4 flex-1 max-w-xs rounded bg-[var(--bg-subtle)] animate-pulse hidden md:block" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

interface RefillFormModalProps {
  refill: RefillHistory | null;
  printers: PrinterApi[];
  supplies: Supply[];
  defaultPrinterId: number | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: RefillHistoryPayload) => void;
}

function RefillFormModal({
  refill,
  printers,
  supplies,
  defaultPrinterId,
  submitting,
  error,
  onClose,
  onSubmit,
}: RefillFormModalProps) {
  const isEditing = refill !== null;

  const initialPrinter = useMemo(() => {
    if (isEditing) return undefined;
    if (defaultPrinterId !== null) {
      const matched = printers.find((item) => item.id === defaultPrinterId);
      if (matched) return matched;
    }
    return printers[0];
  }, [defaultPrinterId, isEditing, printers]);

  const initialSupplyId = useMemo(() => {
    if (isEditing) return String(refill.supply_id);
    const linkedSupplyId = initialPrinter?.supply_id?.id;
    if (linkedSupplyId !== undefined && supplies.some((item) => item.id === linkedSupplyId)) {
      return String(linkedSupplyId);
    }
    return supplies[0] ? String(supplies[0].id) : "";
  }, [initialPrinter, isEditing, refill, supplies]);

  const [printerId, setPrinterId] = useState<string>(() =>
    refill ? String(refill.printer_id) : initialPrinter ? String(initialPrinter.id) : ""
  );
  const [supplyId, setSupplyId] = useState<string>(initialSupplyId);
  const [supplyTouched, setSupplyTouched] = useState(false);
  const [date, setDate] = useState<string>(() =>
    refill ? toDateInputValue(refill.date) : todayIso()
  );
  const [eventType, setEventType] = useState<string>(refill?.event_type ?? "Recarga");
  const [description, setDescription] = useState<string>(refill?.description ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const hasCurrentPrinter = printers.some((item) => String(item.id) === printerId);
  const hasCurrentSupply = supplies.some((item) => String(item.id) === supplyId);
  const activeError = validationError ?? error;

  function handlePrinterChange(nextValue: string) {
    setPrinterId(nextValue);
    if (validationError) setValidationError(null);

    if (!isEditing && !supplyTouched) {
      const selectedPrinter = printers.find((item) => String(item.id) === nextValue);
      const linkedSupplyId = selectedPrinter?.supply_id?.id;
      if (linkedSupplyId !== undefined && supplies.some((item) => item.id === linkedSupplyId)) {
        setSupplyId(String(linkedSupplyId));
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!printerId) {
      setValidationError("Selecione uma impressora.");
      return;
    }
    if (!supplyId) {
      setValidationError("Selecione um suprimento.");
      return;
    }
    if (!date) {
      setValidationError("Informe a data da recarga.");
      return;
    }
    const trimmedEventType = eventType.trim();
    if (!trimmedEventType) {
      setValidationError("Informe o tipo de evento.");
      return;
    }

    setValidationError(null);
    const trimmedDescription = description.trim();
    onSubmit({
      printer_id: Number(printerId),
      date,
      event_type: trimmedEventType,
      supply_id: Number(supplyId),
      description: trimmedDescription || null,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="refill-form-title"
      onClick={(event) => {
        if (!submitting && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-lg max-h-[90dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="flex-col items-start gap-1 shrink-0">
          <CardTitle id="refill-form-title">
            {isEditing ? "Editar recarga" : "Nova recarga"}
          </CardTitle>
          <CardDescription>
            {isEditing
              ? "Atualize os dados do registro selecionado."
              : "Registre uma recarga ou troca de suprimento realizada."}
          </CardDescription>
        </CardHeader>

        <CardContent className="overflow-y-auto flex-1 min-h-0">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {activeError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {activeError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="refill-printer"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Impressora
              </label>
              <NativeSelect
                id="refill-printer"
                required
                disabled={submitting}
                value={printerId}
                onChange={(event) => handlePrinterChange(event.target.value)}
              >
                {printers.length === 0 && !isEditing && (
                  <option value="">Nenhuma impressora disponível</option>
                )}
                {isEditing && printerId && !hasCurrentPrinter && (
                  <option value={printerId}>{`Impressora #${printerId}`}</option>
                )}
                {printers.map((printer) => (
                  <option key={printer.id} value={String(printer.id)}>
                    {printer.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="refill-supply"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Suprimento
              </label>
              <NativeSelect
                id="refill-supply"
                required
                disabled={submitting}
                value={supplyId}
                onChange={(event) => {
                  setSupplyId(event.target.value);
                  setSupplyTouched(true);
                  if (validationError) setValidationError(null);
                }}
              >
                {supplies.length === 0 && !isEditing && (
                  <option value="">Nenhum suprimento disponível</option>
                )}
                {isEditing && supplyId && !hasCurrentSupply && (
                  <option value={supplyId}>{`Suprimento #${supplyId}`}</option>
                )}
                {supplies.map((supply) => (
                  <option key={supply.id} value={String(supply.id)}>
                    {supply.brand ? `${supply.name} (${supply.brand})` : supply.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="refill-date"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Data
                </label>
                <Input
                  id="refill-date"
                  type="date"
                  required
                  disabled={submitting}
                  className="tabular-nums"
                  value={date}
                  onChange={(event) => {
                    setDate(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="refill-event-type"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Tipo de evento
                </label>
                <Input
                  id="refill-event-type"
                  type="text"
                  list="refill-event-type-options"
                  required
                  disabled={submitting}
                  placeholder="Ex.: Recarga"
                  value={eventType}
                  onChange={(event) => {
                    setEventType(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                />
                <datalist id="refill-event-type-options">
                  {EVENT_TYPE_SUGGESTIONS.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="refill-description"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Observação
              </label>
              <textarea
                id="refill-description"
                rows={3}
                disabled={submitting}
                placeholder="Observação opcional sobre a recarga"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none resize-y focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                className="w-full sm:w-auto"
                disabled={submitting}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="primary" className="w-full sm:w-auto" disabled={submitting}>
                {submitting ? "Salvando..." : isEditing ? "Salvar alterações" : "Registrar recarga"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

interface DeleteRefillModalProps {
  refill: RefillHistory;
  printerName: string;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

function DeleteRefillModal({
  refill,
  printerName,
  deleting,
  error,
  onClose,
  onConfirm,
}: DeleteRefillModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, deleting]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="refill-delete-title"
      onClick={(event) => {
        if (!deleting && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-lg max-h-[90dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="flex-col items-start gap-1 shrink-0">
          <CardTitle id="refill-delete-title">Excluir registro de recarga</CardTitle>
          <CardDescription>
            Tem certeza que deseja excluir a recarga de{" "}
            <span className="font-medium text-[var(--text-primary)]">{printerName}</span> em{" "}
            <span className="font-medium text-[var(--text-primary)] tabular-nums">
              {formatDateBr(refill.date)}
            </span>
            ? Esta ação não pode ser desfeita.
          </CardDescription>
        </CardHeader>

        <CardContent className="overflow-y-auto flex-1 min-h-0 space-y-4">
          {error && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="w-full sm:w-auto"
              disabled={deleting}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="w-full sm:w-auto"
              disabled={deleting}
              onClick={onConfirm}
            >
              {deleting ? "Excluindo..." : "Excluir"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function RecargasPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole("member");

  const [historyItems, setHistoryItems] = useState<RefillHistory[]>(() =>
    isPreviewMode ? initialRefillHistory : []
  );
  const [totalRecords, setTotalRecords] = useState<number>(() =>
    isPreviewMode ? initialRefillHistory.length : 0
  );
  const [printers, setPrinters] = useState<PrinterApi[]>(() =>
    isPreviewMode ? initialPrintersApi : []
  );
  const [supplies, setSupplies] = useState<Supply[]>(() =>
    isPreviewMode ? initialSupplies : []
  );
  const [supplyTypes, setSupplyTypes] = useState<SupplyType[]>(() =>
    isPreviewMode ? initialSupplyTypes : []
  );

  const [hasLoaded, setHasLoaded] = useState(isPreviewMode);
  const [loading, setLoading] = useState(!isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [printerFilter, setPrinterFilter] = useState("all");
  const [supplyFilter, setSupplyFilter] = useState("all");
  const [timeStart, setTimeStart] = useState(() => daysAgoIso(30));
  const [timeEnd, setTimeEnd] = useState(() => todayIso());

  const [formOpen, setFormOpen] = useState(false);
  const [editingRefill, setEditingRefill] = useState<RefillHistory | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingRefill, setDeletingRefill] = useState<RefillHistory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const historyAbortRef = useRef<AbortController | null>(null);
  const refsAbortRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(isPreviewMode);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const invalidPeriod = Boolean(timeStart && timeEnd && timeStart > timeEnd);
  const incompletePeriod = !timeStart || !timeEnd;

  const activePreset = useMemo(() => {
    const today = todayIso();
    if (timeEnd !== today) return null;
    return PERIOD_PRESETS.find((preset) => timeStart === daysAgoIso(preset.days))?.key ?? null;
  }, [timeStart, timeEnd]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      printerFilter !== "all" ||
      supplyFilter !== "all" ||
      activePreset !== "30d"
  );

  const loadReferences = useCallback(async () => {
    if (isPreviewMode) return;

    refsAbortRef.current?.abort();
    const controller = new AbortController();
    refsAbortRef.current = controller;

    try {
      const [printerRes, supplyRes, typeRes] = await Promise.allSettled([
        listPrinters(undefined, controller.signal),
        listSupplies(controller.signal),
        listSupplyTypes(controller.signal),
      ]);
      if (controller.signal.aborted) return;

      if (printerRes.status === "fulfilled") {
        setPrinters(printerRes.value);
      }
      if (supplyRes.status === "fulfilled") {
        setSupplies(supplyRes.value);
      }
      if (typeRes.status === "fulfilled") {
        setSupplyTypes(typeRes.value);
      }

      if (printerRes.status === "rejected" || supplyRes.status === "rejected") {
        setNotice("Não foi possível carregar todas as referências de impressoras e insumos.");
      }
    } catch (err) {
      if (isAbortError(err, controller.signal)) return;
      const message =
        err instanceof ApiError && err.detail.trim()
          ? err.detail
          : "Não foi possível carregar impressoras e suprimentos para os filtros.";
      setNotice(message);
    }
  }, []);

  const loadHistory = useCallback(
    async (isInitial: boolean) => {
      if (isPreviewMode) return;
      if (!timeStart || !timeEnd || timeStart > timeEnd) {
        historyAbortRef.current?.abort();
        setLoading(false);
        setRefreshing(false);
        return;
      }

      historyAbortRef.current?.abort();
      const controller = new AbortController();
      historyAbortRef.current = controller;

      if (isInitial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setLoadError(null);

      try {
        const response = await listRefillHistory(
          {
            time_start: timeStart,
            time_end: timeEnd,
            printer_id: printerFilter === "all" ? undefined : Number(printerFilter),
          },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setHistoryItems(response.historys);
          setTotalRecords(response.total);
          hasLoadedRef.current = true;
          setHasLoaded(true);
        }
      } catch (err) {
        if (isAbortError(err, controller.signal)) return;
        const message =
          err instanceof ApiError && err.detail.trim()
            ? err.detail
            : "Não foi possível carregar o histórico de recargas.";
        setLoadError(message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [printerFilter, timeEnd, timeStart]
  );

  useEffect(() => {
    if (!isPreviewMode) {
      void loadReferences();
    }
    return () => {
      refsAbortRef.current?.abort();
      historyAbortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, [loadReferences]);

  useEffect(() => {
    if (!isPreviewMode) {
      void loadHistory(!hasLoadedRef.current);
    }
  }, [loadHistory]);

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

    void loadReferences();
    void loadHistory(!hasLoadedRef.current);
  };

  const handleRetry = () => {
    setNotice(null);
    void loadReferences();
    void loadHistory(!hasLoadedRef.current);
  };

  const handleClearFilters = () => {
    setSearchTerm("");
    setPrinterFilter("all");
    setSupplyFilter("all");
    setTimeStart(daysAgoIso(30));
    setTimeEnd(todayIso());
  };

  const printerById = useMemo(
    () => new Map(printers.map((printer) => [printer.id, printer])),
    [printers]
  );

  const supplyById = useMemo(
    () => new Map(supplies.map((supply) => [supply.id, supply])),
    [supplies]
  );

  const supplyTypeById = useMemo(
    () => new Map(supplyTypes.map((st) => [st.id, st.name])),
    [supplyTypes]
  );

  const scopedItems = useMemo(() => {
    if (invalidPeriod || incompletePeriod) return [];

    return historyItems
      .filter((item) => {
        if (isPreviewMode) {
          const itemDate = toDateInputValue(item.date);
          if (itemDate < timeStart || itemDate > timeEnd) return false;
          if (printerFilter !== "all" && item.printer_id !== Number(printerFilter)) return false;
        }
        if (supplyFilter !== "all" && item.supply_id !== Number(supplyFilter)) return false;
        return true;
      })
      .sort((a, b) =>
        isPreviewMode ? b.date.localeCompare(a.date) || b.id - a.id : 0
      );
  }, [
    historyItems,
    incompletePeriod,
    invalidPeriod,
    printerFilter,
    supplyFilter,
    timeEnd,
    timeStart,
  ]);

  const filteredItems = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return scopedItems;

    return scopedItems.filter((item) => {
      const printer = printerById.get(item.printer_id);
      const printerName = (printer?.name ?? "").toLowerCase();
      const deptName = (printer?.department_id?.name ?? "").toLowerCase();
      const supply = supplyById.get(item.supply_id);
      const supplyName = (supply?.name ?? "").toLowerCase();
      const supplyTypeName = supply
        ? (supplyTypeById.get(supply.supply_type_id) ?? "").toLowerCase()
        : "";
      return (
        printerName.includes(term) ||
        deptName.includes(term) ||
        supplyName.includes(term) ||
        supplyTypeName.includes(term) ||
        item.event_type.toLowerCase().includes(term) ||
        (item.description?.toLowerCase().includes(term) ?? false)
      );
    });
  }, [printerById, scopedItems, searchTerm, supplyById, supplyTypeById]);

  const effectiveTotal = isPreviewMode ? scopedItems.length : totalRecords;
  const visibleCount = scopedItems.length;

  function applyPreset(days: number) {
    setTimeStart(daysAgoIso(days));
    setTimeEnd(todayIso());
  }

  function openCreateModal() {
    setNotice(null);
    setEditingRefill(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(refill: RefillHistory) {
    setNotice(null);
    setEditingRefill(refill);
    setFormError(null);
    setFormOpen(true);
  }

  function closeFormModal() {
    if (submitting) return;
    setFormOpen(false);
    setEditingRefill(null);
    setFormError(null);
  }

  function openDeleteModal(refill: RefillHistory) {
    setNotice(null);
    setDeletingRefill(refill);
    setDeleteError(null);
  }

  function closeDeleteModal() {
    if (deleting) return;
    setDeletingRefill(null);
    setDeleteError(null);
  }

  function notifyIfOutsideActiveFilter(payload: RefillHistoryPayload) {
    const outOfPeriod =
      !invalidPeriod && !incompletePeriod && (payload.date < timeStart || payload.date > timeEnd);
    const selectedPrinterId = printerFilter !== "all" ? Number(printerFilter) : null;
    const outOfPrinter = selectedPrinterId !== null && payload.printer_id !== selectedPrinterId;
    const selectedSupplyId = supplyFilter !== "all" ? Number(supplyFilter) : null;
    const outOfSupply = selectedSupplyId !== null && payload.supply_id !== selectedSupplyId;
    if (outOfPeriod || outOfPrinter || outOfSupply) {
      setNotice(
        "Recarga salva fora dos filtros ativos; ajuste o período, a impressora ou o insumo para visualizá-la."
      );
    }
  }

  async function handleFormSubmit(payload: RefillHistoryPayload) {
    setFormError(null);

    if (isPreviewMode) {
      if (editingRefill) {
        setHistoryItems((prev) =>
          prev.map((item) => (item.id === editingRefill.id ? { ...item, ...payload } : item))
        );
      } else {
        const nextId = historyItems.reduce((max, item) => Math.max(max, item.id), 0) + 1;
        setHistoryItems((prev) => [{ id: nextId, ...payload }, ...prev]);
      }
      setFormOpen(false);
      setEditingRefill(null);
      notifyIfOutsideActiveFilter(payload);
      return;
    }

    setSubmitting(true);
    try {
      if (editingRefill) {
        await updateRefillHistory(editingRefill.id, payload);
      } else {
        await createRefillHistory(payload);
      }
      setFormOpen(false);
      setEditingRefill(null);
      notifyIfOutsideActiveFilter(payload);
      void loadHistory(false);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setFormOpen(false);
          setEditingRefill(null);
          setNotice("Registro de recarga não encontrado. A lista foi atualizada.");
          void loadHistory(false);
        } else {
          setFormError(
            err.detail.trim() || "Não foi possível salvar o registro de recarga. Tente novamente."
          );
        }
      } else {
        setFormError("Não foi possível salvar o registro de recarga. Tente novamente.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingRefill) return;
    setDeleteError(null);

    if (isPreviewMode) {
      setHistoryItems((prev) => prev.filter((item) => item.id !== deletingRefill.id));
      setDeletingRefill(null);
      return;
    }

    setDeleting(true);
    try {
      await deleteRefillHistory(deletingRefill.id);
      setDeletingRefill(null);
      void loadHistory(false);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setDeletingRefill(null);
          setNotice("Registro não encontrado. A lista foi atualizada.");
          void loadHistory(false);
        } else {
          setDeleteError(
            err.detail.trim() || "Não foi possível excluir o registro de recarga. Tente novamente."
          );
        }
      } else {
        setDeleteError("Não foi possível excluir o registro de recarga. Tente novamente.");
      }
    } finally {
      setDeleting(false);
    }
  }

  const isInitialLoading = !isPreviewMode && loading && !hasLoaded;

  const emptyMessage = useMemo(() => {
    if (searchTerm.trim()) {
      return `Nenhuma recarga encontrada para "${searchTerm.trim()}".`;
    }
    if (hasActiveFilters) {
      return "Nenhuma recarga encontrada para os filtros aplicados.";
    }
    return "Nenhuma recarga registrada no período.";
  }, [hasActiveFilters, searchTerm]);

  return (
    <div className="space-y-5">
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
              placeholder="Buscar por impressora ou insumo..."
              aria-label="Buscar recarga"
              className="pl-9"
            />
          </div>

          <div className="w-full sm:w-44">
            <NativeSelect
              aria-label="Filtrar por impressora"
              value={printerFilter}
              onChange={(event) => setPrinterFilter(event.target.value)}
            >
              <option value="all">Todas as impressoras</option>
              {printers.map((printer) => (
                <option key={printer.id} value={String(printer.id)}>
                  {printer.name}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="w-full sm:w-44">
            <NativeSelect
              aria-label="Filtrar por insumo"
              value={supplyFilter}
              onChange={(event) => setSupplyFilter(event.target.value)}
            >
              <option value="all">Todos os insumos</option>
              {supplies.map((supply) => {
                const typeName = supplyTypeById.get(supply.supply_type_id);
                return (
                  <option key={supply.id} value={String(supply.id)}>
                    {typeName ? `${typeName} · ${supply.name}` : supply.name}
                  </option>
                );
              })}
            </NativeSelect>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto max-w-full">
            <div
              role="group"
              aria-label="Atalhos de período"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] shrink-0"
            >
              {PERIOD_PRESETS.map((preset) => {
                const isActive = activePreset === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => applyPreset(preset.days)}
                    className={cn(
                      "t-press h-8 px-2.5 rounded-md text-xs font-medium tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                      isActive
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent"
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <Input
                type="date"
                aria-label="Data inicial"
                value={timeStart}
                onChange={(event) => setTimeStart(event.target.value)}
                className="w-36 tabular-nums"
              />
              <span className="text-xs text-[var(--text-muted)]" aria-hidden="true">
                até
              </span>
              <Input
                type="date"
                aria-label="Data final"
                value={timeEnd}
                onChange={(event) => setTimeEnd(event.target.value)}
                className="w-36 tabular-nums"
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
            disabled={refreshing || isInitialLoading}
          >
            <RefreshCw
              className={cn("w-3.5 h-3.5", refreshing && "animate-spin")}
              aria-hidden="true"
            />
            <span>Atualizar</span>
          </Button>

          {canManage && (
            <Button type="button" variant="primary" onClick={openCreateModal}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Nova recarga</span>
            </Button>
          )}
        </div>
      </div>

      {invalidPeriod && (
        <div
          role="alert"
          className="t-text-swap rounded-xl border border-[var(--border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warn)]"
        >
          Período inválido: a data inicial não pode ser maior que a data final.
        </div>
      )}

      {!invalidPeriod && incompletePeriod && (
        <div
          role="status"
          className="t-text-swap rounded-xl border border-[var(--border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warn)]"
        >
          Informe a data inicial e a data final para consultar o período.
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="t-text-swap flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warn)]"
        >
          <span>{notice}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setNotice(null)}>
            Dispensar
          </Button>
        </div>
      )}

      {isInitialLoading ? (
        <RefillsSkeleton />
      ) : (
        <>
          {!isPreviewMode && loadError && (
            <Card>
              <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Não foi possível carregar o histórico de recargas
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{loadError}</p>
                </div>
                <Button type="button" variant="secondary" size="sm" onClick={handleRetry}>
                  Tentar novamente
                </Button>
              </CardContent>
            </Card>
          )}

          {(isPreviewMode || (hasLoaded && !loadError)) && !invalidPeriod && !incompletePeriod && (
            <div className="space-y-2">
              <Card>
                <CardContent className="p-0">
                  {filteredItems.length === 0 ? (
                    <EmptyState
                      message={emptyMessage}
                      description={
                        hasActiveFilters
                          ? "Ajuste a busca, os filtros selecionados ou amplie o período."
                          : canManage
                            ? "Use o botão Nova recarga para registrar a primeira movimentação."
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
                        {filteredItems.map((item) => {
                          const printer = printerById.get(item.printer_id);
                          const printerName = printer?.name ?? `Impressora #${item.printer_id}`;
                          const departmentName = printer?.department_id?.name;
                          const supply = supplyById.get(item.supply_id);
                          const supplyName = supply?.name ?? `Suprimento #${item.supply_id}`;
                          const supplyTypeName = supply
                            ? supplyTypeById.get(supply.supply_type_id)
                            : undefined;
                          const supplyLabel = supplyTypeName
                            ? `${supplyTypeName} · ${supplyName}`
                            : supplyName;
                          const isColoredSupply = /color|ciano|cyan|magenta|amarelo|yellow/i.test(
                            supplyLabel
                          );
                          const observation = item.description?.trim();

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
                                  {formatDateBr(item.date)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone="neutral" className="max-w-full">
                                  <span
                                    className={cn(
                                      "w-1.5 h-1.5 rounded-full shrink-0",
                                      isColoredSupply
                                        ? "bg-[var(--status-info)]"
                                        : "bg-[var(--text-muted)]"
                                    )}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">{supplyLabel}</span>
                                </Badge>
                                <span className="text-xs text-[var(--text-secondary)]">
                                  {item.event_type}
                                </span>
                              </div>

                              <p
                                className={cn(
                                  "text-xs break-words",
                                  observation
                                    ? "text-[var(--text-secondary)]"
                                    : "text-[var(--text-muted)]"
                                )}
                              >
                                {observation || "—"}
                              </p>

                              {canManage && (
                                <div className="flex items-center justify-end gap-1 pt-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    className="size-8"
                                    aria-label={`Editar recarga de ${printerName} em ${formatDateBr(item.date)}`}
                                    title="Editar"
                                    onClick={() => openEditModal(item)}
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    className="size-8 hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                    aria-label={`Excluir recarga de ${printerName} em ${formatDateBr(item.date)}`}
                                    title="Excluir"
                                    onClick={() => openDeleteModal(item)}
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
                            <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                              <th className="text-left py-2.5 pl-5 pr-3 font-medium whitespace-nowrap">
                                Impressora
                              </th>
                              <th className="text-left py-2.5 px-3 font-medium whitespace-nowrap">
                                Insumo
                              </th>
                              <th className="text-left py-2.5 px-3 font-medium whitespace-nowrap">
                                Tipo de evento
                              </th>
                              <th className="text-left py-2.5 px-3 font-medium whitespace-nowrap w-32">
                                Data
                              </th>
                              <th
                                className={cn(
                                  "text-left py-2.5 font-medium whitespace-nowrap",
                                  canManage ? "px-3" : "pl-3 pr-5"
                                )}
                              >
                                Observação
                              </th>
                              {canManage && (
                                <th className="text-right py-2.5 pl-3 pr-5 font-medium whitespace-nowrap w-24">
                                  Ações
                                </th>
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {filteredItems.map((item) => {
                              const printer = printerById.get(item.printer_id);
                              const printerName = printer?.name ?? `Impressora #${item.printer_id}`;
                              const departmentName = printer?.department_id?.name;
                              const supply = supplyById.get(item.supply_id);
                              const supplyName = supply?.name ?? `Suprimento #${item.supply_id}`;
                              const supplyTypeName = supply
                                ? supplyTypeById.get(supply.supply_type_id)
                                : undefined;
                              const supplyLabel = supplyTypeName
                                ? `${supplyTypeName} · ${supplyName}`
                                : supplyName;
                              const isColoredSupply = /color|ciano|cyan|magenta|amarelo|yellow/i.test(
                                supplyLabel
                              );
                              const observation = item.description?.trim();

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
                                  <td className="py-2.5 px-3 align-middle whitespace-nowrap">
                                    <Badge tone="neutral">
                                      <span
                                        className={cn(
                                          "w-1.5 h-1.5 rounded-full shrink-0",
                                          isColoredSupply
                                            ? "bg-[var(--status-info)]"
                                            : "bg-[var(--text-muted)]"
                                        )}
                                        aria-hidden="true"
                                      />
                                      {supplyLabel}
                                    </Badge>
                                  </td>
                                  <td className="py-2.5 px-3 align-middle text-xs text-[var(--text-secondary)] whitespace-nowrap">
                                    {item.event_type}
                                  </td>
                                  <td className="py-2.5 px-3 align-middle text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                                    {formatDateBr(item.date)}
                                  </td>
                                  <td
                                    className={cn(
                                      "py-2.5 align-middle",
                                      canManage ? "px-3" : "pl-3 pr-5",
                                      observation
                                        ? "text-[var(--text-secondary)]"
                                        : "text-[var(--text-muted)]"
                                    )}
                                  >
                                    {observation || "—"}
                                  </td>
                                  {canManage && (
                                    <td className="py-2.5 pl-3 pr-5 align-middle">
                                      <div className="flex items-center justify-end gap-1">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          className="size-8"
                                          aria-label={`Editar recarga de ${printerName} em ${formatDateBr(item.date)}`}
                                          title="Editar"
                                          onClick={() => openEditModal(item)}
                                        >
                                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          className="size-8 hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                          aria-label={`Excluir recarga de ${printerName} em ${formatDateBr(item.date)}`}
                                          title="Excluir"
                                          onClick={() => openDeleteModal(item)}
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

              {!isPreviewMode && totalRecords > historyItems.length && (
                <p className="px-1 text-xs text-[var(--text-muted)] tabular-nums">
                  {`Exibindo ${historyItems.length} de ${totalRecords} registros carregados no período`}
                </p>
              )}
            </div>
          )}
        </>
      )}

      {formOpen && (
        <RefillFormModal
          key={editingRefill?.id ?? "new"}
          refill={editingRefill}
          printers={printers}
          supplies={supplies}
          defaultPrinterId={printerFilter === "all" ? null : Number(printerFilter)}
          submitting={submitting}
          error={formError}
          onClose={closeFormModal}
          onSubmit={(payload) => void handleFormSubmit(payload)}
        />
      )}

      {deletingRefill && (
        <DeleteRefillModal
          refill={deletingRefill}
          printerName={
            printerById.get(deletingRefill.printer_id)?.name ??
            `Impressora #${deletingRefill.printer_id}`
          }
          deleting={deleting}
          error={deleteError}
          onClose={closeDeleteModal}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
