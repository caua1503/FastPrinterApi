import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "../../services/api";
import { createPrinterVisit, updatePrinterVisit } from "../../services/history";
import {
  PLANNED_ACTION_LABELS,
  SUPPLY_LEVEL_LABELS,
  addDaysSkippingWeekend,
  formatDateBr,
  todayIso,
} from "../../lib/visits";
import { cn } from "../../lib/utils";
import type { PlannedAction, PrinterApi, PrinterVisit, SupplyLevel } from "../../types";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input, NativeSelect } from "../ui/input";

const SUPPLY_LEVELS = Object.keys(SUPPLY_LEVEL_LABELS) as SupplyLevel[];
const PLANNED_ACTIONS = Object.keys(PLANNED_ACTION_LABELS) as PlannedAction[];
const DATE_SHORTCUTS = [
  { label: "Amanhã", days: 1 },
  { label: "+3 dias", days: 3 },
  { label: "+7 dias", days: 7 },
] as const;

const LEVEL_ACTIVE_CLASSES: Record<SupplyLevel, string> = {
  ok: "border-[var(--status-ok)] bg-[var(--status-ok-bg)] text-[var(--status-ok)]",
  low: "border-[var(--status-warn)] bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
  critical_running: "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
  empty: "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
};

const TOGGLE_BASE_CLASSES =
  "t-press min-h-9 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:pointer-events-none disabled:opacity-50";
const TOGGLE_IDLE_CLASSES =
  "border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]";
const FIELD_LABEL_CLASSES = "block text-xs font-medium text-[var(--text-secondary)]";

interface VisitFormModalProps {
  printers: PrinterApi[];
  editingVisit?: PrinterVisit | null;
  defaultPrinterId?: number | null;
  onClose: () => void;
  onSaved: (visit: PrinterVisit) => void;
}

export function VisitFormModal({
  printers,
  editingVisit = null,
  defaultPrinterId = null,
  onClose,
  onSaved,
}: VisitFormModalProps) {
  const isEditing = editingVisit !== null;

  const [printerId, setPrinterId] = useState<string>(() => {
    if (editingVisit) return String(editingVisit.printer_id);
    const preselected = printers.find((item) => item.id === defaultPrinterId) ?? printers[0];
    return preselected ? String(preselected.id) : "";
  });
  const [visitDate, setVisitDate] = useState<string>(editingVisit?.visit_date ?? todayIso());
  const [supplyLevel, setSupplyLevel] = useState<SupplyLevel>(editingVisit?.supply_level ?? "ok");
  const [plannedAction, setPlannedAction] = useState<PlannedAction>(
    editingVisit?.planned_action ?? "none"
  );
  const [nextActionDate, setNextActionDate] = useState<string>(editingVisit?.next_action_date ?? "");
  const [estimatedRefillDate, setEstimatedRefillDate] = useState("");
  const [notes, setNotes] = useState(editingVisit?.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const hasCurrentPrinter = printers.some((item) => String(item.id) === printerId);

  function clearError() {
    if (error) setError(null);
  }

  function handlePlannedActionChange(next: PlannedAction) {
    setPlannedAction(next);
    if (next !== "none" && !nextActionDate && visitDate) {
      setNextActionDate(addDaysSkippingWeekend(visitDate, 1));
    }
    clearError();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!printerId) {
      setError("Selecione uma impressora.");
      return;
    }
    if (!visitDate) {
      setError("Informe a data da visita.");
      return;
    }
    if (plannedAction !== "none") {
      if (!nextActionDate) {
        setError("Informe a data do retorno.");
        return;
      }
      if (nextActionDate < visitDate) {
        setError("A data do retorno não pode ser anterior à data da visita.");
        return;
      }
    }

    const common = {
      visit_date: visitDate,
      supply_level: supplyLevel,
      planned_action: plannedAction,
      next_action_date: plannedAction === "none" ? null : nextActionDate,
      notes: notes.trim() || null,
    };

    setSubmitting(true);
    setError(null);
    try {
      const saved = editingVisit
        ? await updatePrinterVisit(editingVisit.id, common)
        : await createPrinterVisit({
            printer_id: Number(printerId),
            ...common,
            ...(estimatedRefillDate ? { estimated_refill_date: estimatedRefillDate } : {}),
          });
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Não foi possível salvar a visita.");
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="visit-form-title"
      onClick={(event) => {
        if (!submitting && event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-lg max-h-[90dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="flex-col items-start gap-1 shrink-0">
          <CardTitle id="visit-form-title">{isEditing ? "Editar visita" : "Registrar visita"}</CardTitle>
          <CardDescription>
            {isEditing
              ? "Atualize os dados da visita selecionada."
              : "Registre o estado do insumo e, se necessário, agende o retorno."}
          </CardDescription>
        </CardHeader>

        <CardContent className="overflow-y-auto flex-1 min-h-0">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="visit-printer" className={FIELD_LABEL_CLASSES}>
                Impressora
              </label>
              <NativeSelect
                id="visit-printer"
                required
                disabled={submitting || isEditing}
                value={printerId}
                onChange={(event) => {
                  setPrinterId(event.target.value);
                  clearError();
                }}
              >
                {printers.length === 0 && <option value="">Nenhuma impressora disponível</option>}
                {isEditing && !hasCurrentPrinter && (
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
              <label htmlFor="visit-date" className={FIELD_LABEL_CLASSES}>
                Data da visita
              </label>
              <Input
                id="visit-date"
                type="date"
                required
                disabled={submitting}
                className="tabular-nums"
                value={visitDate}
                onChange={(event) => {
                  setVisitDate(event.target.value);
                  clearError();
                }}
              />
            </div>

            <div className="space-y-1.5">
              <span id="visit-level-label" className={FIELD_LABEL_CLASSES}>
                Estado do insumo
              </span>
              <div
                role="group"
                aria-labelledby="visit-level-label"
                className="grid grid-cols-2 sm:grid-cols-4 gap-2"
              >
                {SUPPLY_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={supplyLevel === level}
                    disabled={submitting}
                    onClick={() => setSupplyLevel(level)}
                    className={cn(
                      TOGGLE_BASE_CLASSES,
                      supplyLevel === level ? LEVEL_ACTIVE_CLASSES[level] : TOGGLE_IDLE_CLASSES
                    )}
                  >
                    {SUPPLY_LEVEL_LABELS[level]}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span id="visit-action-label" className={FIELD_LABEL_CLASSES}>
                Ação planejada
              </span>
              <div
                role="group"
                aria-labelledby="visit-action-label"
                className="grid grid-cols-2 gap-2"
              >
                {PLANNED_ACTIONS.map((action) => (
                  <button
                    key={action}
                    type="button"
                    aria-pressed={plannedAction === action}
                    disabled={submitting}
                    onClick={() => handlePlannedActionChange(action)}
                    className={cn(
                      TOGGLE_BASE_CLASSES,
                      plannedAction === action
                        ? "border-[var(--accent)] bg-[var(--bg-active)] text-[var(--text-primary)]"
                        : TOGGLE_IDLE_CLASSES
                    )}
                  >
                    {PLANNED_ACTION_LABELS[action]}
                  </button>
                ))}
              </div>
            </div>

            {plannedAction !== "none" && (
              <div className="t-panel-reveal space-y-1.5">
                <label htmlFor="visit-next-date" className={FIELD_LABEL_CLASSES}>
                  Data do retorno
                </label>
                <div className="flex flex-wrap gap-2">
                  {DATE_SHORTCUTS.map((shortcut) => {
                    const target = addDaysSkippingWeekend(visitDate || todayIso(), shortcut.days);
                    return (
                      <button
                        key={shortcut.label}
                        type="button"
                        title={formatDateBr(target)}
                        disabled={submitting}
                        onClick={() => {
                          setNextActionDate(target);
                          clearError();
                        }}
                        className={cn(
                          TOGGLE_BASE_CLASSES,
                          "min-h-8 py-1",
                          nextActionDate === target
                            ? "border-[var(--accent)] bg-[var(--bg-active)] text-[var(--text-primary)]"
                            : TOGGLE_IDLE_CLASSES
                        )}
                      >
                        {shortcut.label}
                      </button>
                    );
                  })}
                </div>
                <Input
                  id="visit-next-date"
                  type="date"
                  required
                  min={visitDate || undefined}
                  disabled={submitting}
                  className="tabular-nums"
                  value={nextActionDate}
                  onChange={(event) => {
                    setNextActionDate(event.target.value);
                    clearError();
                  }}
                />
              </div>
            )}

            {!isEditing && (
              <div className="space-y-1.5">
                <label htmlFor="visit-estimated-refill" className={FIELD_LABEL_CLASSES}>
                  Estimativa de próxima recarga (opcional)
                </label>
                <Input
                  id="visit-estimated-refill"
                  type="date"
                  disabled={submitting}
                  className="tabular-nums"
                  value={estimatedRefillDate}
                  onChange={(event) => setEstimatedRefillDate(event.target.value)}
                />
                <p className="text-[11px] text-[var(--text-muted)]">
                  Usada apenas enquanto o sistema não tiver histórico suficiente de recargas.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="visit-notes" className={FIELD_LABEL_CLASSES}>
                Observações
              </label>
              <textarea
                id="visit-notes"
                rows={3}
                disabled={submitting}
                placeholder="Observação opcional sobre a visita"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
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
                {submitting ? "Salvando..." : isEditing ? "Salvar alterações" : "Registrar visita"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

