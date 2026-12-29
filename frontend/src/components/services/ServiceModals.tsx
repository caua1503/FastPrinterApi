import { useEffect, useMemo, useState, type FormEvent } from "react";
import { isPreviewMode } from "../../config/env";
import { initialPrintersApi, initialSupplies } from "../../data/mockData";
import { ApiError } from "../../services/api";
import {
  createMaintenanceHistory,
  createRefillHistory,
  createTrashHistory,
} from "../../services/history";
import { listPrinters } from "../../services/printers";
import { listSupplies } from "../../services/supplies";
import type { PrinterApi, PrinterVisit, Supply } from "../../types";
import { todayIso } from "../../lib/visits";
import { VisitFormModal } from "../visits/VisitFormModal";
import { Button } from "../ui/button";
import { Input, NativeSelect } from "../ui/input";
import { Modal } from "../ui/Modal";

export interface BaseServiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPrinterId?: number | null;
  onSuccess?: () => void;
  printers?: PrinterApi[];
}

export interface RefillServiceModalProps extends BaseServiceModalProps {
  supplies?: Supply[];
}

export interface VisitServiceModalProps extends BaseServiceModalProps {
  editingVisit?: PrinterVisit | null;
}

const REFILL_EVENT_TYPE_SUGGESTIONS = [
  "Recarga",
  "Troca de suprimento",
  "Substituição",
] as const;

export const MAINTENANCE_TYPE_SUGGESTIONS = [
  "Preventiva",
  "Corretiva",
  "Troca de peça",
] as const;

const FIELD_LABEL_CLASSES = "block text-xs font-medium text-[var(--text-secondary)]";
const TEXTAREA_CLASSES =
  "w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 min-h-20 resize-y text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.detail.trim()) {
    return err.detail;
  }
  return fallback;
}

function useAvailablePrinters(isOpen: boolean, provided?: PrinterApi[]) {
  const [loaded, setLoaded] = useState<PrinterApi[]>(() =>
    provided ?? (isPreviewMode ? initialPrintersApi : [])
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || provided || isPreviewMode) return;
    const controller = new AbortController();
    setLoading(true);
    listPrinters(undefined, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setLoaded(items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isOpen, provided]);

  return { printers: provided ?? loaded, loading };
}

function useAvailableSupplies(isOpen: boolean, provided?: Supply[]) {
  const [loaded, setLoaded] = useState<Supply[]>(() =>
    provided ?? (isPreviewMode ? initialSupplies : [])
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || provided || isPreviewMode) return;
    const controller = new AbortController();
    setLoading(true);
    listSupplies(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setLoaded(items);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [isOpen, provided]);

  return { supplies: provided ?? loaded, loading };
}

function RefillServiceModalContent({
  printers,
  supplies,
  defaultPrinterId = null,
  onClose,
  onSuccess,
}: {
  printers: PrinterApi[];
  supplies: Supply[];
  defaultPrinterId?: number | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const initialPrinter = useMemo(() => {
    if (defaultPrinterId !== null) {
      const matched = printers.find((item) => item.id === defaultPrinterId);
      if (matched) return matched;
    }
    return printers[0];
  }, [defaultPrinterId, printers]);

  const initialSupplyId = useMemo(() => {
    const linked = initialPrinter?.supply_id?.id;
    if (linked !== undefined && supplies.some((item) => item.id === linked)) {
      return String(linked);
    }
    return supplies[0] ? String(supplies[0].id) : "";
  }, [initialPrinter, supplies]);

  const [printerId, setPrinterId] = useState<string>(
    initialPrinter ? String(initialPrinter.id) : ""
  );
  const [supplyId, setSupplyId] = useState<string>(initialSupplyId);
  const [supplyTouched, setSupplyTouched] = useState(false);
  const [date, setDate] = useState<string>(() => todayIso());
  const [eventType, setEventType] = useState<string>("Recarga");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!printerId && printers[0]) {
      const matched =
        defaultPrinterId !== null
          ? printers.find((item) => item.id === defaultPrinterId)
          : undefined;
      setPrinterId(String((matched ?? printers[0]).id));
    }
  }, [defaultPrinterId, printerId, printers]);

  useEffect(() => {
    if (!supplyId && supplies[0]) {
      const selected = printers.find((item) => String(item.id) === printerId) ?? printers[0];
      const linked = selected?.supply_id?.id;
      if (linked !== undefined && supplies.some((item) => item.id === linked)) {
        setSupplyId(String(linked));
      } else {
        setSupplyId(String(supplies[0].id));
      }
    }
  }, [printerId, printers, supplies, supplyId]);

  function handlePrinterChange(nextValue: string) {
    setPrinterId(nextValue);
    if (error) setError(null);
    if (!supplyTouched) {
      const selected = printers.find((item) => String(item.id) === nextValue);
      const linked = selected?.supply_id?.id;
      if (linked !== undefined && supplies.some((item) => item.id === linked)) {
        setSupplyId(String(linked));
      }
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!printerId) {
      setError("Selecione uma impressora.");
      return;
    }
    if (!supplyId) {
      setError("Selecione um suprimento.");
      return;
    }
    if (!date) {
      setError("Informe a data.");
      return;
    }
    const trimmedType = eventType.trim();
    if (!trimmedType) {
      setError("Informe o tipo de evento.");
      return;
    }

    if (isPreviewMode) {
      onSuccess?.();
      onClose();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createRefillHistory({
        printer_id: Number(printerId),
        supply_id: Number(supplyId),
        date,
        event_type: trimmedType,
        description: notes.trim() || null,
      });
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Não foi possível registrar a recarga / troca."));
      setSubmitting(false);
    }
  }

  return (
    <Modal
      onClose={onClose}
      closeDisabled={submitting}
      title="Nova recarga / troca"
      description="Registre uma recarga ou troca de suprimento realizada."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            disabled={submitting}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="shared-refill-form"
            variant="primary"
            className="w-full sm:w-auto"
            disabled={submitting || printers.length === 0 || supplies.length === 0}
            aria-busy={submitting}
          >
            {submitting ? "Salvando..." : "Registrar"}
          </Button>
        </>
      }
    >
      <form id="shared-refill-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="shared-refill-printer" className={FIELD_LABEL_CLASSES}>
            Impressora
          </label>
          <NativeSelect
            id="shared-refill-printer"
            required
            disabled={submitting || printers.length === 0}
            value={printerId}
            onChange={(event) => handlePrinterChange(event.target.value)}
            className="text-base sm:text-[13px]"
          >
            {printers.length === 0 && <option value="">Nenhuma impressora disponível</option>}
            {printers.map((printer) => (
              <option key={printer.id} value={String(printer.id)}>
                {printer.name}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shared-refill-supply" className={FIELD_LABEL_CLASSES}>
            Suprimento
          </label>
          <NativeSelect
            id="shared-refill-supply"
            required
            disabled={submitting || supplies.length === 0}
            value={supplyId}
            onChange={(event) => {
              setSupplyId(event.target.value);
              setSupplyTouched(true);
              if (error) setError(null);
            }}
            className="text-base sm:text-[13px]"
          >
            {supplies.length === 0 && <option value="">Nenhum suprimento disponível</option>}
            {supplies.map((supply) => (
              <option key={supply.id} value={String(supply.id)}>
                {supply.brand ? `${supply.name} (${supply.brand})` : supply.name}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="shared-refill-date" className={FIELD_LABEL_CLASSES}>
              Data
            </label>
            <Input
              id="shared-refill-date"
              type="date"
              required
              disabled={submitting}
              className="tabular-nums text-base sm:text-[13px]"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                if (error) setError(null);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="shared-refill-event-type" className={FIELD_LABEL_CLASSES}>
              Tipo de evento
            </label>
            <Input
              id="shared-refill-event-type"
              type="text"
              list="shared-refill-event-type-options"
              required
              disabled={submitting}
              placeholder="Ex.: Recarga"
              value={eventType}
              onChange={(event) => {
                setEventType(event.target.value);
                if (error) setError(null);
              }}
              className="text-base sm:text-[13px]"
            />
            <datalist id="shared-refill-event-type-options">
              {REFILL_EVENT_TYPE_SUGGESTIONS.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shared-refill-notes" className={FIELD_LABEL_CLASSES}>
            Observações
          </label>
          <textarea
            id="shared-refill-notes"
            rows={3}
            disabled={submitting}
            placeholder="Opcional: detalhes sobre a recarga / troca"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={TEXTAREA_CLASSES}
          />
        </div>
      </form>
    </Modal>
  );
}

export function RefillServiceModal({
  isOpen,
  onClose,
  defaultPrinterId = null,
  onSuccess,
  printers: providedPrinters,
  supplies: providedSupplies,
}: RefillServiceModalProps) {
  const { printers } = useAvailablePrinters(isOpen, providedPrinters);
  const { supplies } = useAvailableSupplies(isOpen, providedSupplies);

  if (!isOpen) return null;

  return (
    <RefillServiceModalContent
      printers={printers}
      supplies={supplies}
      defaultPrinterId={defaultPrinterId}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function TrashServiceModalContent({
  printers,
  defaultPrinterId = null,
  onClose,
  onSuccess,
}: {
  printers: PrinterApi[];
  defaultPrinterId?: number | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const initialPrinter = useMemo(() => {
    if (defaultPrinterId !== null) {
      const matched = printers.find((item) => item.id === defaultPrinterId);
      if (matched) return matched;
    }
    return printers[0];
  }, [defaultPrinterId, printers]);

  const [printerId, setPrinterId] = useState<string>(
    initialPrinter ? String(initialPrinter.id) : ""
  );
  const [date, setDate] = useState<string>(() => todayIso());
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!printerId && printers[0]) {
      const matched =
        defaultPrinterId !== null
          ? printers.find((item) => item.id === defaultPrinterId)
          : undefined;
      setPrinterId(String((matched ?? printers[0]).id));
    }
  }, [defaultPrinterId, printerId, printers]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!printerId) {
      setError("Selecione uma impressora.");
      return;
    }
    if (!date) {
      setError("Informe a data da limpeza de lixeira.");
      return;
    }

    if (isPreviewMode) {
      onSuccess?.();
      onClose();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createTrashHistory({
        printer_id: Number(printerId),
        date,
        description: notes.trim() || null,
      });
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Não foi possível registrar a limpeza de lixeira."));
      setSubmitting(false);
    }
  }

  return (
    <Modal
      onClose={onClose}
      closeDisabled={submitting}
      title="Nova limpeza de lixeira"
      description="Informe a data e a impressora em que o reservatório de resíduos foi limpo."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            disabled={submitting}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="shared-trash-form"
            variant="primary"
            className="w-full sm:w-auto"
            disabled={submitting || printers.length === 0}
            aria-busy={submitting}
          >
            {submitting ? "Salvando..." : "Registrar"}
          </Button>
        </>
      }
    >
      <form id="shared-trash-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="shared-trash-printer" className={FIELD_LABEL_CLASSES}>
            Impressora
          </label>
          <NativeSelect
            id="shared-trash-printer"
            required
            disabled={submitting || printers.length === 0}
            value={printerId}
            onChange={(event) => {
              setPrinterId(event.target.value);
              if (error) setError(null);
            }}
            className="text-base sm:text-[13px]"
          >
            {printers.length === 0 && <option value="">Nenhuma impressora disponível</option>}
            {printers.map((printer) => (
              <option key={printer.id} value={String(printer.id)}>
                {printer.name}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shared-trash-date" className={FIELD_LABEL_CLASSES}>
            Data
          </label>
          <Input
            id="shared-trash-date"
            type="date"
            required
            disabled={submitting}
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              if (error) setError(null);
            }}
            className="tabular-nums text-base sm:text-[13px]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shared-trash-notes" className={FIELD_LABEL_CLASSES}>
            Observações
          </label>
          <textarea
            id="shared-trash-notes"
            rows={3}
            disabled={submitting}
            placeholder="Opcional: observações sobre a limpeza de lixeira"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={TEXTAREA_CLASSES}
          />
        </div>
      </form>
    </Modal>
  );
}

export function TrashServiceModal({
  isOpen,
  onClose,
  defaultPrinterId = null,
  onSuccess,
  printers: providedPrinters,
}: BaseServiceModalProps) {
  const { printers } = useAvailablePrinters(isOpen, providedPrinters);

  if (!isOpen) return null;

  return (
    <TrashServiceModalContent
      printers={printers}
      defaultPrinterId={defaultPrinterId}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function MaintenanceServiceModalContent({
  printers,
  defaultPrinterId = null,
  onClose,
  onSuccess,
}: {
  printers: PrinterApi[];
  defaultPrinterId?: number | null;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const initialPrinter = useMemo(() => {
    if (defaultPrinterId !== null) {
      const matched = printers.find((item) => item.id === defaultPrinterId);
      if (matched) return matched;
    }
    return printers[0];
  }, [defaultPrinterId, printers]);

  const [printerId, setPrinterId] = useState<string>(
    initialPrinter ? String(initialPrinter.id) : ""
  );
  const [date, setDate] = useState<string>(() => todayIso());
  const [eventType, setEventType] = useState<string>("Preventiva");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!printerId && printers[0]) {
      const matched =
        defaultPrinterId !== null
          ? printers.find((item) => item.id === defaultPrinterId)
          : undefined;
      setPrinterId(String((matched ?? printers[0]).id));
    }
  }, [defaultPrinterId, printerId, printers]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!printerId) {
      setError("Selecione uma impressora.");
      return;
    }
    if (!date) {
      setError("Informe a data da manutenção.");
      return;
    }
    const trimmedType = eventType.trim();
    if (!trimmedType) {
      setError("Informe o tipo de evento.");
      return;
    }

    if (isPreviewMode) {
      onSuccess?.();
      onClose();
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await createMaintenanceHistory({
        printer_id: Number(printerId),
        date,
        event_type: trimmedType,
        description: notes.trim() || null,
      });
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Não foi possível registrar a manutenção."));
      setSubmitting(false);
    }
  }

  return (
    <Modal
      onClose={onClose}
      closeDisabled={submitting}
      title="Nova manutenção"
      description="Registre a intervenção técnica realizada na impressora."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            className="w-full sm:w-auto"
            disabled={submitting}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form="shared-maintenance-form"
            variant="primary"
            className="w-full sm:w-auto"
            disabled={submitting || printers.length === 0}
            aria-busy={submitting}
          >
            {submitting ? "Salvando..." : "Registrar"}
          </Button>
        </>
      }
    >
      <form
        id="shared-maintenance-form"
        onSubmit={handleSubmit}
        className="space-y-4"
        noValidate
      >
        {error && (
          <div
            role="alert"
            className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="shared-maintenance-printer" className={FIELD_LABEL_CLASSES}>
            Impressora
          </label>
          <NativeSelect
            id="shared-maintenance-printer"
            required
            disabled={submitting || printers.length === 0}
            value={printerId}
            onChange={(event) => {
              setPrinterId(event.target.value);
              if (error) setError(null);
            }}
            className="text-base sm:text-[13px]"
          >
            {printers.length === 0 && <option value="">Nenhuma impressora disponível</option>}
            {printers.map((printer) => (
              <option key={printer.id} value={String(printer.id)}>
                {printer.name}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shared-maintenance-date" className={FIELD_LABEL_CLASSES}>
            Data
          </label>
          <Input
            id="shared-maintenance-date"
            type="date"
            required
            disabled={submitting}
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
              if (error) setError(null);
            }}
            className="tabular-nums text-base sm:text-[13px]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shared-maintenance-event-type" className={FIELD_LABEL_CLASSES}>
            Tipo de evento
          </label>
          <Input
            id="shared-maintenance-event-type"
            type="text"
            list="shared-maintenance-event-type-options"
            required
            disabled={submitting}
            value={eventType}
            onChange={(event) => {
              setEventType(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Ex.: Preventiva"
            className="text-base sm:text-[13px]"
          />
          <datalist id="shared-maintenance-event-type-options">
            {MAINTENANCE_TYPE_SUGGESTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="shared-maintenance-notes" className={FIELD_LABEL_CLASSES}>
            Observações
          </label>
          <textarea
            id="shared-maintenance-notes"
            rows={3}
            disabled={submitting}
            placeholder="Opcional: detalhes do serviço realizado"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            className={TEXTAREA_CLASSES}
          />
        </div>
      </form>
    </Modal>
  );
}

export function MaintenanceServiceModal({
  isOpen,
  onClose,
  defaultPrinterId = null,
  onSuccess,
  printers: providedPrinters,
}: BaseServiceModalProps) {
  const { printers } = useAvailablePrinters(isOpen, providedPrinters);

  if (!isOpen) return null;

  return (
    <MaintenanceServiceModalContent
      printers={printers}
      defaultPrinterId={defaultPrinterId}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

export function VisitServiceModal({
  isOpen,
  onClose,
  defaultPrinterId = null,
  onSuccess,
  printers: providedPrinters,
  editingVisit = null,
}: VisitServiceModalProps) {
  const { printers } = useAvailablePrinters(isOpen, providedPrinters);

  if (!isOpen) return null;

  return (
    <VisitFormModal
      printers={printers}
      editingVisit={editingVisit}
      defaultPrinterId={defaultPrinterId}
      onClose={onClose}
      onSaved={() => {
        onSuccess?.();
        onClose();
      }}
    />
  );
}
