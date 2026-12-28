import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Pencil, RefreshCw, Search, Trash2 } from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useAuth } from "../context/AuthContext";
import { initialAlertHistory, initialPrintersApi } from "../data/mockData";
import { cn } from "../lib/utils";
import { ApiError } from "../services/api";
import { deleteAlertHistory, listAlertHistory, updateAlertHistory } from "../services/history";
import { listPrinters } from "../services/printers";
import type { AlertHistory, AlertHistoryPayload, PrinterApi } from "../types";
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
import { Badge, type StatusTone } from "../components/ui/StatusBadge";

type PeriodPreset = 7 | 30 | 90;

const PERIOD_PRESETS: readonly { days: PeriodPreset; label: string }[] = [
  { days: 7, label: "7d" },
  { days: 30, label: "30d" },
  { days: 90, label: "90d" },
];

const ALERT_TYPE_SUGGESTIONS = ["limpeza_urgente", "critico", "alerta", "info"] as const;

const ALERT_TONES: Record<string, StatusTone> = {
  critico: "danger",
  critical: "danger",
  danger: "danger",
  erro: "danger",
  error: "danger",
  urgente: "danger",
  limpeza_urgente: "danger",
  ruim: "warn",
  warn: "warn",
  warning: "warn",
  alerta: "warn",
  atencao: "warn",
  bom: "info",
  info: "info",
  excelente: "ok",
  ok: "ok",
  success: "ok",
};

const ALERT_LABELS: Record<string, string> = {
  limpeza_urgente: "Limpeza urgente",
  critico: "Crítico",
  critical: "Crítico",
  alerta: "Alerta",
  atencao: "Atenção",
  info: "Informativo",
  urgente: "Urgente",
  erro: "Erro",
  error: "Erro",
};

const TEXTAREA_CLASSES =
  "w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none resize-y focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeAlertKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getAlertTone(alertType: string): StatusTone {
  return ALERT_TONES[normalizeAlertKey(alertType)] ?? "neutral";
}

function formatAlertLabel(alertType: string): string {
  const normalized = normalizeAlertKey(alertType);
  if (ALERT_LABELS[normalized]) {
    return ALERT_LABELS[normalized];
  }
  const readable = alertType.trim().replace(/_+/g, " ").replace(/\s+/g, " ");
  if (!readable) return "—";
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match?.[1] && match[2] && match[3]) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return value;
}

function AlertsSkeleton() {
  return (
    <Card aria-busy="true" aria-label="Carregando alertas">
      <CardContent className="p-0">
        <div className="divide-y divide-[var(--border-subtle)]">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-4 px-5 py-3.5">
              <div className="h-3.5 w-8 rounded bg-[var(--bg-subtle)] animate-pulse" />
              <div className="h-5 w-28 rounded-full bg-[var(--bg-subtle)] animate-pulse" />
              <div className="h-4 w-36 rounded bg-[var(--bg-subtle)] animate-pulse" />
              <div className="h-4 flex-1 max-w-md rounded bg-[var(--bg-subtle)] animate-pulse" />
              <div className="h-4 w-20 rounded bg-[var(--bg-subtle)] animate-pulse" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

interface EditAlertModalProps {
  alertItem: AlertHistory;
  printers: PrinterApi[];
  printerNameById: Map<number, string>;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: AlertHistoryPayload) => void;
}

function EditAlertModal({
  alertItem,
  printers,
  printerNameById,
  submitting,
  error,
  onClose,
  onSubmit,
}: EditAlertModalProps) {
  const [printerId, setPrinterId] = useState(String(alertItem.printer_id));
  const [date, setDate] = useState(alertItem.date.slice(0, 10));
  const [alertType, setAlertType] = useState(alertItem.alert_type);
  const [description, setDescription] = useState(alertItem.description ?? "");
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

  const hasCurrentPrinter = useMemo(
    () => printers.some((printer) => printer.id === alertItem.printer_id),
    [printers, alertItem.printer_id]
  );

  const activeError = validationError ?? error;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedPrinterId = Number(printerId);
    const trimmedType = alertType.trim();

    if (!Number.isInteger(parsedPrinterId) || parsedPrinterId <= 0) {
      setValidationError("Selecione uma impressora.");
      return;
    }
    if (!date) {
      setValidationError("Informe a data do alerta.");
      return;
    }
    if (!trimmedType) {
      setValidationError("Informe o tipo do alerta.");
      return;
    }

    setValidationError(null);
    const trimmedDescription = description.trim();
    onSubmit({
      printer_id: parsedPrinterId,
      date,
      alert_type: trimmedType,
      description: trimmedDescription || null,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-edit-title"
      onClick={(event) => {
        if (!submitting && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="flex-col items-start gap-1">
          <CardTitle id="alert-edit-title">Editar alerta</CardTitle>
          <CardDescription>
            Atualize os dados do alerta #{alertItem.id}.
          </CardDescription>
        </CardHeader>

        <CardContent>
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
                htmlFor="alert-printer"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Impressora
              </label>
              <NativeSelect
                id="alert-printer"
                disabled={submitting}
                value={printerId}
                onChange={(event) => {
                  setPrinterId(event.target.value);
                  if (validationError) setValidationError(null);
                }}
              >
                {!hasCurrentPrinter && (
                  <option value={alertItem.printer_id}>
                    {printerNameById.get(alertItem.printer_id) ??
                      `Impressora #${alertItem.printer_id}`}
                  </option>
                )}
                {printers.map((printer) => (
                  <option key={printer.id} value={printer.id}>
                    {printer.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="alert-date"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Data
                </label>
                <Input
                  id="alert-date"
                  type="date"
                  required
                  disabled={submitting}
                  value={date}
                  className="tabular-nums"
                  onChange={(event) => {
                    setDate(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="alert-type"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Tipo de alerta
                </label>
                <Input
                  id="alert-type"
                  type="text"
                  list="alert-type-suggestions"
                  required
                  disabled={submitting}
                  placeholder="Ex.: limpeza_urgente"
                  value={alertType}
                  onChange={(event) => {
                    setAlertType(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                />
                <datalist id="alert-type-suggestions">
                  {ALERT_TYPE_SUGGESTIONS.map((suggestion) => (
                    <option key={suggestion} value={suggestion} />
                  ))}
                </datalist>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="alert-description"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Descrição
              </label>
              <textarea
                id="alert-description"
                rows={3}
                disabled={submitting}
                placeholder="Detalhes ou observação opcional"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className={TEXTAREA_CLASSES}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? "Salvando..." : "Salvar alterações"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

interface DeleteAlertModalProps {
  alertItem: AlertHistory;
  printerName: string;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

function DeleteAlertModal({
  alertItem,
  printerName,
  deleting,
  error,
  onClose,
  onConfirm,
}: DeleteAlertModalProps) {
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
      aria-labelledby="alert-delete-title"
      onClick={(event) => {
        if (!deleting && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="flex-col items-start gap-1">
          <CardTitle id="alert-delete-title">Excluir alerta</CardTitle>
          <CardDescription>
            Tem certeza que deseja excluir o alerta{" "}
            <span className="font-medium text-[var(--text-primary)]">
              {formatAlertLabel(alertItem.alert_type)}
            </span>{" "}
            da impressora{" "}
            <span className="font-medium text-[var(--text-primary)]">{printerName}</span> (
            <span className="tabular-nums">{formatDate(alertItem.date)}</span>)? Esta ação não pode
            ser desfeita.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" disabled={deleting} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" disabled={deleting} onClick={onConfirm}>
              {deleting ? "Excluindo..." : "Excluir"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function AlertasPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole("member");

  const [alerts, setAlerts] = useState<AlertHistory[]>(() =>
    isPreviewMode ? initialAlertHistory : []
  );
  const [totalAlerts, setTotalAlerts] = useState(() =>
    isPreviewMode ? initialAlertHistory.length : 0
  );
  const [printers, setPrinters] = useState<PrinterApi[]>(() =>
    isPreviewMode ? initialPrintersApi : []
  );

  const [hasLoaded, setHasLoaded] = useState(isPreviewMode);
  const [loading, setLoading] = useState(!isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [printerFilter, setPrinterFilter] = useState("");
  const [timeStart, setTimeStart] = useState(() => daysAgoIso(30));
  const [timeEnd, setTimeEnd] = useState(() => daysAgoIso(0));

  const [editingAlert, setEditingAlert] = useState<AlertHistory | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingAlert, setDeletingAlert] = useState<AlertHistory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const alertsAbortRef = useRef<AbortController | null>(null);
  const printersAbortRef = useRef<AbortController | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasLoadedRef = useRef(isPreviewMode);

  const hasInvertedRange = Boolean(timeStart && timeEnd && timeStart > timeEnd);
  const hasMissingDates = !timeStart || !timeEnd;

  const activePreset = useMemo<PeriodPreset | null>(() => {
    const today = daysAgoIso(0);
    if (timeEnd !== today) return null;
    const match = PERIOD_PRESETS.find((preset) => timeStart === daysAgoIso(preset.days));
    return match?.days ?? null;
  }, [timeStart, timeEnd]);

  const loadPrintersList = useCallback(async () => {
    if (isPreviewMode) return;

    printersAbortRef.current?.abort();
    const controller = new AbortController();
    printersAbortRef.current = controller;

    try {
      const items = await listPrinters(undefined, controller.signal);
      if (!controller.signal.aborted) {
        setPrinters(items);
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setNotice(
        err instanceof ApiError && err.detail.trim()
          ? err.detail
          : "Não foi possível carregar a lista de impressoras."
      );
    }
  }, []);

  const loadAlerts = useCallback(
    async (isInitial: boolean) => {
      if (isPreviewMode) return;
      if (!timeStart || !timeEnd || timeStart > timeEnd) return;

      alertsAbortRef.current?.abort();
      const controller = new AbortController();
      alertsAbortRef.current = controller;

      if (isInitial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setLoadError(null);

      try {
        const parsedPrinterId = printerFilter ? Number(printerFilter) : undefined;
        const response = await listAlertHistory(
          {
            time_start: timeStart,
            time_end: timeEnd,
            printer_id:
              parsedPrinterId !== undefined && Number.isInteger(parsedPrinterId)
                ? parsedPrinterId
                : undefined,
            order_by: "desc",
          },
          controller.signal
        );
        if (!controller.signal.aborted) {
          setAlerts(response.historys);
          setTotalAlerts(response.total);
          hasLoadedRef.current = true;
          setHasLoaded(true);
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
            : "Não foi possível carregar os alertas.";
        setLoadError(message);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [timeStart, timeEnd, printerFilter]
  );

  useEffect(() => {
    if (!isPreviewMode) {
      void loadPrintersList();
    }
    return () => {
      printersAbortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, [loadPrintersList]);

  useEffect(() => {
    if (isPreviewMode) return;
    if (hasMissingDates || hasInvertedRange) {
      alertsAbortRef.current?.abort();
      setLoading(false);
      setRefreshing(false);
      return;
    }

    void loadAlerts(!hasLoadedRef.current);
    return () => {
      alertsAbortRef.current?.abort();
    };
  }, [loadAlerts, hasMissingDates, hasInvertedRange]);

  const printerNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const printer of printers) {
      map.set(printer.id, printer.name);
    }
    return map;
  }, [printers]);

  const previewPeriodFiltered = useMemo(() => {
    if (!isPreviewMode) return alerts;
    if (hasMissingDates || hasInvertedRange) return [];

    const selectedPrinterId = printerFilter ? Number(printerFilter) : null;
    return alerts
      .filter((item) => {
        if (item.date < timeStart || item.date > timeEnd) return false;
        if (selectedPrinterId !== null && item.printer_id !== selectedPrinterId) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  }, [alerts, hasMissingDates, hasInvertedRange, printerFilter, timeStart, timeEnd]);

  const baseAlerts = isPreviewMode ? previewPeriodFiltered : alerts;

  const filteredAlerts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return baseAlerts;

    return baseAlerts.filter((item) => {
      const printerName = (
        printerNameById.get(item.printer_id) ?? `Impressora #${item.printer_id}`
      ).toLowerCase();
      const rawType = item.alert_type.toLowerCase();
      const formattedType = formatAlertLabel(item.alert_type).toLowerCase();
      const description = item.description?.toLowerCase() ?? "";

      return (
        printerName.includes(term) ||
        rawType.includes(term) ||
        formattedType.includes(term) ||
        description.includes(term)
      );
    });
  }, [baseAlerts, printerNameById, searchTerm]);

  function handleSelectPreset(days: PeriodPreset) {
    setTimeStart(daysAgoIso(days));
    setTimeEnd(daysAgoIso(0));
  }

  function handleRefresh() {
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

    void loadPrintersList();
    if (!hasMissingDates && !hasInvertedRange) {
      void loadAlerts(!hasLoaded);
    }
  }

  function openEditModal(alertItem: AlertHistory) {
    setNotice(null);
    setEditingAlert(alertItem);
    setFormError(null);
  }

  function closeEditModal() {
    if (submitting) return;
    setEditingAlert(null);
    setFormError(null);
  }

  function openDeleteModal(alertItem: AlertHistory) {
    setNotice(null);
    setDeletingAlert(alertItem);
    setDeleteError(null);
  }

  function closeDeleteModal() {
    if (deleting) return;
    setDeletingAlert(null);
    setDeleteError(null);
  }

  function notifyIfOutsideActiveFilter(printerId: number, date: string) {
    const outOfPeriod =
      !hasMissingDates && !hasInvertedRange && (date < timeStart || date > timeEnd);
    const selectedPrinterId = printerFilter ? Number(printerFilter) : null;
    const outOfPrinter = selectedPrinterId !== null && printerId !== selectedPrinterId;
    if (outOfPeriod || outOfPrinter) {
      setNotice(
        "Alerta salvo fora dos filtros ativos; ajuste o período ou a impressora para visualizá-lo."
      );
    }
  }

  async function handleEditSubmit(payload: AlertHistoryPayload) {
    if (!editingAlert) return;
    setFormError(null);

    if (isPreviewMode) {
      setAlerts((prev) =>
        prev.map((item) => (item.id === editingAlert.id ? { ...item, ...payload } : item))
      );
      setEditingAlert(null);
      notifyIfOutsideActiveFilter(payload.printer_id, payload.date);
      return;
    }

    setSubmitting(true);
    try {
      await updateAlertHistory(editingAlert.id, payload);
      setEditingAlert(null);
      notifyIfOutsideActiveFilter(payload.printer_id, payload.date);
      if (!hasMissingDates && !hasInvertedRange) {
        void loadAlerts(false);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setEditingAlert(null);
          setNotice("Alerta não encontrado. A lista foi atualizada.");
          if (!hasMissingDates && !hasInvertedRange) {
            void loadAlerts(false);
          }
        } else {
          setFormError(err.detail.trim() || "Não foi possível salvar o alerta. Tente novamente.");
        }
      } else {
        setFormError("Não foi possível salvar o alerta. Tente novamente.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingAlert) return;
    setDeleteError(null);

    if (isPreviewMode) {
      setAlerts((prev) => prev.filter((item) => item.id !== deletingAlert.id));
      setDeletingAlert(null);
      return;
    }

    setDeleting(true);
    try {
      await deleteAlertHistory(deletingAlert.id);
      setDeletingAlert(null);
      if (!hasMissingDates && !hasInvertedRange) {
        void loadAlerts(false);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setDeletingAlert(null);
          setNotice("Registro não encontrado. A lista foi atualizada.");
          if (!hasMissingDates && !hasInvertedRange) {
            void loadAlerts(false);
          }
        } else {
          setDeleteError(
            err.detail.trim() || "Não foi possível excluir o alerta. Tente novamente."
          );
        }
      } else {
        setDeleteError("Não foi possível excluir o alerta. Tente novamente.");
      }
    } finally {
      setDeleting(false);
    }
  }

  const isInitialLoading = !isPreviewMode && loading && !hasLoaded;
  const hasFiltersActive = Boolean(searchTerm.trim() || printerFilter);
  const showTruncatedNote = !isPreviewMode && totalAlerts > alerts.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <Input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Buscar por impressora, tipo ou descrição..."
              aria-label="Buscar alertas"
              className="pl-9"
            />
          </div>

          <NativeSelect
            value={printerFilter}
            onChange={(event) => setPrinterFilter(event.target.value)}
            aria-label="Filtrar por impressora"
            className="w-full sm:w-52"
          >
            <option value="">Todas as impressoras</option>
            {printers.map((printer) => (
              <option key={printer.id} value={printer.id}>
                {printer.name}
              </option>
            ))}
          </NativeSelect>

          <div
            role="group"
            aria-label="Atalhos de período"
            className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-0.5"
          >
            {PERIOD_PRESETS.map((preset) => {
              const isActive = activePreset === preset.days;
              return (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => handleSelectPreset(preset.days)}
                  aria-pressed={isActive}
                  className={cn(
                    "t-press h-8 px-2.5 rounded-md text-xs font-medium tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                    isActive
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={timeStart}
              onChange={(event) => setTimeStart(event.target.value)}
              aria-label="Data inicial"
              className="w-36 tabular-nums"
            />
            <span className="text-xs text-[var(--text-muted)]" aria-hidden="true">
              até
            </span>
            <Input
              type="date"
              value={timeEnd}
              onChange={(event) => setTimeEnd(event.target.value)}
              aria-label="Data final"
              className="w-36 tabular-nums"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={handleRefresh}
            disabled={refreshing || isInitialLoading || hasMissingDates || hasInvertedRange}
          >
            <RefreshCw className={cn("w-4 h-4", refreshing && "animate-spin")} aria-hidden="true" />
            <span>Atualizar</span>
          </Button>
        </div>
      </div>

      {hasInvertedRange && (
        <div
          role="alert"
          className="t-text-swap rounded-xl border border-[var(--border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warn)]"
        >
          A data inicial não pode ser posterior à data final. Ajuste o período para consultar os
          alertas.
        </div>
      )}

      {!hasInvertedRange && hasMissingDates && (
        <div
          role="alert"
          className="t-text-swap rounded-xl border border-[var(--border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warn)]"
        >
          Informe as datas inicial e final para consultar os alertas.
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
        <AlertsSkeleton />
      ) : (
        <>
          {!isPreviewMode && loadError && (
            <Card>
              <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Não foi possível carregar os alertas
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{loadError}</p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={hasMissingDates || hasInvertedRange}
                  onClick={() => void loadAlerts(!hasLoaded)}
                >
                  Tentar novamente
                </Button>
              </CardContent>
            </Card>
          )}

          {(isPreviewMode || (hasLoaded && !loadError)) && !hasInvertedRange && !hasMissingDates && (
            <Card>
              <CardContent className="p-0">
                {filteredAlerts.length === 0 ? (
                  <EmptyState
                    message={
                      hasFiltersActive
                        ? "Nenhum alerta encontrado para os filtros aplicados."
                        : "Nenhum alerta registrado no período selecionado."
                    }
                    description={
                      hasFiltersActive
                        ? "Tente ajustar a busca, a impressora ou ampliar a janela de datas."
                        : "Amplie o período selecionado para consultar ocorrências mais antigas."
                    }
                  />
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[13px] border-collapse">
                        <thead>
                          <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                            <th className="text-left py-2.5 px-5 font-medium w-20">ID</th>
                            <th className="text-left py-2.5 px-3 font-medium">Tipo</th>
                            <th className="text-left py-2.5 px-3 font-medium">Impressora</th>
                            <th className="text-left py-2.5 px-3 font-medium">Descrição</th>
                            <th className="text-left py-2.5 px-3 font-medium w-32">Data</th>
                            {canManage && (
                              <th className="text-right py-2.5 px-5 font-medium w-28">Ações</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredAlerts.map((item) => {
                            const printerName =
                              printerNameById.get(item.printer_id) ??
                              `Impressora #${item.printer_id}`;
                            const formattedLabel = formatAlertLabel(item.alert_type);

                            return (
                              <tr
                                key={item.id}
                                className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                              >
                                <td className="py-3 px-5 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                                  {item.id}
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <Badge tone={getAlertTone(item.alert_type)} dot>
                                    {formattedLabel}
                                  </Badge>
                                </td>
                                <td className="py-3 px-3 font-medium text-[var(--text-primary)]">
                                  {printerName}
                                </td>
                                <td className="py-3 px-3 text-[var(--text-secondary)]">
                                  {item.description?.trim() || "—"}
                                </td>
                                <td className="py-3 px-3 text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                                  {formatDate(item.date)}
                                </td>
                                {canManage && (
                                  <td className="py-3 px-5">
                                    <div className="flex items-center justify-end gap-1">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Editar alerta ${item.id} de ${printerName}`}
                                        title="Editar"
                                        onClick={() => openEditModal(item)}
                                      >
                                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Excluir alerta ${item.id} de ${printerName}`}
                                        title="Excluir"
                                        className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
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

                    {showTruncatedNote && (
                      <div className="border-t border-[var(--border-subtle)] px-5 py-2.5 text-xs text-[var(--text-muted)] tabular-nums">
                        Exibindo {alerts.length} de {totalAlerts} alertas no período. Ajuste as
                        datas ou filtre por impressora para refinar a listagem.
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {editingAlert && (
        <EditAlertModal
          key={editingAlert.id}
          alertItem={editingAlert}
          printers={printers}
          printerNameById={printerNameById}
          submitting={submitting}
          error={formError}
          onClose={closeEditModal}
          onSubmit={(payload) => void handleEditSubmit(payload)}
        />
      )}

      {deletingAlert && (
        <DeleteAlertModal
          alertItem={deletingAlert}
          printerName={
            printerNameById.get(deletingAlert.printer_id) ??
            `Impressora #${deletingAlert.printer_id}`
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
