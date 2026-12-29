import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  ArrowRightLeft,
  ChevronDown,
  ClipboardCheck,
  Droplets,
  History,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Usb,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import {
  initialDepartments,
  initialMaintenanceInfo,
  initialPrintersApi,
  initialStatuses,
  initialSupplies,
  upsertPreviewPrinter,
} from "../data/mockData";
import { normalizeSearchText } from "../lib/autocomplete";
import { describePendingVisit, formatDayMonth } from "../lib/visits";
import { cn } from "../lib/utils";
import { ApiError } from "../services/api";
import { listDepartments } from "../services/departments";
import { listPrinterMaintenanceInfo } from "../services/maintenance";
import {
  createPrinter,
  deletePrinter,
  getPrinterSuggestions,
  listPrinters,
  updatePrinter,
} from "../services/printers";
import { listStatuses } from "../services/status";
import { listSupplies } from "../services/supplies";
import type {
  Department,
  PrinterApi,
  PrinterConnectionType,
  PrinterCreatePayload,
  PrinterMaintenanceInfoItem,
  PrinterMutationResponse,
  PrinterSuggestionsResponse,
  StatusItem,
  Supply,
} from "../types";
import { AutocompleteInput, type AutocompleteOption } from "../components/ui/AutocompleteInput";
import { CopyableIp, CopyableText } from "../components/ui/CopyableText";
import { EmptyState } from "../components/ui/EmptyState";
import { acquireBodyScrollLock, Modal } from "../components/ui/Modal";
import { Badge, type StatusTone } from "../components/ui/StatusBadge";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Input, NativeSelect } from "../components/ui/input";
import {
  MaintenanceServiceModal,
  RefillServiceModal,
  TrashServiceModal,
  VisitServiceModal,
} from "../components/services/ServiceModals";
import { QrLabelModal } from "../components/qr/QrLabelModal";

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

const TEXTAREA_CLASSES =
  "w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none resize-y focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

const EMPTY_SUGGESTIONS: PrinterSuggestionsResponse = {
  brands: [],
  models: [],
  names: [],
};

function deriveSuggestionsFromPrinters(list: PrinterApi[]): PrinterSuggestionsResponse {
  const brandCounts = new Map<string, number>();
  const modelCounts = new Map<string, { value: string; brand: string; count: number }>();

  for (const printer of list) {
    const brand = printer.brand.trim();
    const model = printer.model.trim();
    if (brand) {
      brandCounts.set(brand, (brandCounts.get(brand) ?? 0) + 1);
    }
    if (brand && model) {
      const key = `${brand}\u0000${model}`;
      const existing = modelCounts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        modelCounts.set(key, { value: model, brand, count: 1 });
      }
    }
  }

  const brands = Array.from(brandCounts.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.toLowerCase().localeCompare(b.value.toLowerCase()));

  const models = Array.from(modelCounts.values()).sort(
    (a, b) =>
      b.count - a.count ||
      a.value.toLowerCase().localeCompare(b.value.toLowerCase()) ||
      a.brand.toLowerCase().localeCompare(b.brand.toLowerCase())
  );

  const names = [...list]
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id - b.id)
    .map((printer) => ({
      value: printer.name,
      brand: printer.brand,
      model: printer.model,
    }));

  return { brands, models, names };
}

type SuggestionMutation =
  | { type: "create"; next: PrinterApi }
  | { type: "update"; prev: PrinterApi; next: PrinterApi }
  | { type: "delete"; prev: PrinterApi };

function applyOptimisticSuggestionMutation(
  current: PrinterSuggestionsResponse,
  mutation: SuggestionMutation
): PrinterSuggestionsResponse {
  const brandCounts = new Map<string, number>();
  for (const item of current.brands) {
    brandCounts.set(item.value, item.count);
  }

  const modelCounts = new Map<string, { value: string; brand: string; count: number }>();
  for (const item of current.models) {
    modelCounts.set(`${item.brand}\u0000${item.value}`, { ...item });
  }

  const names = [...current.names];

  const adjust = (printer: PrinterApi, delta: 1 | -1) => {
    const brand = printer.brand.trim();
    const model = printer.model.trim();
    if (brand) {
      const nextCount = (brandCounts.get(brand) ?? 0) + delta;
      if (nextCount > 0) {
        brandCounts.set(brand, nextCount);
      } else {
        brandCounts.delete(brand);
      }
    }
    if (brand && model) {
      const key = `${brand}\u0000${model}`;
      const existing = modelCounts.get(key);
      const nextCount = (existing?.count ?? 0) + delta;
      if (nextCount > 0) {
        modelCounts.set(key, { value: model, brand, count: nextCount });
      } else {
        modelCounts.delete(key);
      }
    }
  };

  if (mutation.type === "update" || mutation.type === "delete") {
    adjust(mutation.prev, -1);
    const idx = names.findIndex(
      (item) =>
        item.value === mutation.prev.name &&
        item.brand === mutation.prev.brand &&
        item.model === mutation.prev.model
    );
    if (idx !== -1) {
      names.splice(idx, 1);
    }
  }

  if (mutation.type === "create" || mutation.type === "update") {
    adjust(mutation.next, 1);
    names.push({
      value: mutation.next.name,
      brand: mutation.next.brand,
      model: mutation.next.model,
    });
  }

  const brands = Array.from(brandCounts.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.toLowerCase().localeCompare(b.value.toLowerCase()));

  const models = Array.from(modelCounts.values()).sort(
    (a, b) =>
      b.count - a.count ||
      a.value.toLowerCase().localeCompare(b.value.toLowerCase()) ||
      a.brand.toLowerCase().localeCompare(b.brand.toLowerCase())
  );

  names.sort((a, b) => a.value.toLowerCase().localeCompare(b.value.toLowerCase()));

  return { brands, models, names };
}

function getStatusTone(statusName: string): StatusTone {
  return STATUS_TONES[normalizeSearchText(statusName)] ?? "neutral";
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

function PrintersSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Carregando impressoras">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 flex-1 min-w-0">
          <div className="h-9 w-full sm:w-64 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
            <div className="h-9 w-full sm:w-36 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
            <div className="h-9 w-full sm:w-32 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
            <div className="h-9 w-full col-span-2 sm:col-span-1 sm:w-36 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto sm:items-center shrink-0">
          <div className="h-9 w-full sm:w-24 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-9 w-full sm:w-36 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="divide-y divide-[var(--border-subtle)]">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 sm:gap-4 px-4 py-3.5">
                <div className="h-4 flex-1 min-w-0 max-w-44 rounded bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-4 w-20 sm:w-24 rounded bg-[var(--bg-subtle)] animate-pulse hidden sm:block" />
                <div className="h-4 w-28 rounded bg-[var(--bg-subtle)] animate-pulse hidden md:block" />
                <div className="h-5 w-16 sm:w-20 rounded-full bg-[var(--bg-subtle)] animate-pulse shrink-0" />
                <div className="h-4 flex-1 max-w-xs rounded bg-[var(--bg-subtle)] animate-pulse hidden md:block" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

const CONNECTION_MODE_OPTIONS: {
  value: PrinterConnectionType;
  label: string;
}[] = [
  { value: "network", label: "Rede (IP)" },
  { value: "shared", label: "Compartilhada" },
  { value: "local", label: "Local (USB)" },
];

const CONNECTION_MODE_LABELS: Record<PrinterConnectionType, string> = {
  network: "Rede (IP)",
  shared: "Compartilhada",
  local: "Local (USB)",
};

function PrinterConnectionCell({ printer }: { printer: PrinterApi }) {
  const mode = printer.connection_type ?? "network";
  const ip = printer.ip?.trim() || null;
  const hostName = printer.host_name?.trim() || null;

  if (mode === "local") {
    return (
      <Badge tone="neutral" className="gap-1 py-0 text-[11px] font-normal max-w-full min-w-0">
        <Usb className="w-3 h-3 shrink-0" aria-hidden="true" />
        <span className="truncate">{hostName ? `USB · ${hostName}` : "Local (USB)"}</span>
      </Badge>
    );
  }

  if (mode === "shared") {
    if (!hostName && !ip) {
      return (
        <Badge tone="neutral" className="gap-1 py-0 text-[11px] font-normal">
          <Share2 className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>Compartilhada</span>
        </Badge>
      );
    }

    const primaryAddress = hostName ? `\\\\${hostName}` : `\\\\${ip}`;
    const displayValue = hostName && ip ? `\\\\${hostName} · ${ip}` : primaryAddress;

    return (
      <span className="inline-flex items-center gap-1 max-w-full min-w-0">
        <Share2 className="w-3 h-3 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
        <CopyableText
          value={primaryAddress}
          displayValue={displayValue}
          label={`compartilhamento ${primaryAddress}`}
          mono
        />
      </span>
    );
  }

  if (!ip) {
    return (
      <Badge tone="neutral" className="py-0 text-[11px] font-normal">
        Sem IP
      </Badge>
    );
  }

  return <CopyableIp ip={ip} />;
}

interface MaintenanceForecastCellProps {
  date: string | null | undefined;
  percentage: number | undefined;
  variant: "refill" | "cleaning";
}

function MaintenanceForecastCell({ date, percentage, variant }: MaintenanceForecastCellProps) {
  if (!date) {
    return <span className="text-xs text-[var(--text-muted)]">Sem histórico</span>;
  }

  const hasPct = typeof percentage === "number" && Number.isFinite(percentage);
  const rounded = hasPct ? Math.round(percentage) : 0;

  let pctTone = "text-[var(--text-muted)]";
  if (hasPct) {
    if (variant === "refill") {
      if (rounded <= 20) pctTone = "text-[var(--status-danger)] font-medium";
      else if (rounded <= 40) pctTone = "text-[var(--status-warn)] font-medium";
    } else {
      if (rounded >= 90) pctTone = "text-[var(--status-danger)] font-medium";
      else if (rounded >= 70) pctTone = "text-[var(--status-warn)] font-medium";
    }
  }

  const pctLabel = variant === "refill" ? `${rounded}% rest.` : `${rounded}% uso`;
  const pctTitle =
    variant === "refill"
      ? `Carga estimada restante: ${rounded}%`
      : `Necessidade estimada de limpeza: ${rounded}%`;

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums whitespace-nowrap">
      <span className="text-[var(--text-primary)]">{formatDate(date)}</span>
      {hasPct && (
        <span className={cn("text-xs", pctTone)} title={pctTitle}>
          {pctLabel}
        </span>
      )}
    </div>
  );
}

interface RefillForecastCellProps {
  printer: PrinterApi;
  fallbackDate: string | null | undefined;
  fallbackPercentage: number | undefined;
}

function RefillForecastCell({ printer, fallbackDate, fallbackPercentage }: RefillForecastCellProps) {
  const pending = printer.pending_visit;
  const effective = printer.effective_next_refill;

  if (pending) {
    const { label, tone } = describePendingVisit(pending.planned_action, pending.next_action_date);
    const candidateSubtext = printer.forecast_source === "visit" ? fallbackDate : (effective ?? fallbackDate);
    const subtext = candidateSubtext && candidateSubtext !== pending.next_action_date ? candidateSubtext : null;
    return (
      <div className="space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={tone}>{label}</Badge>
          <span className="text-[11px] text-[var(--text-muted)]">Visita</span>
        </div>
        {subtext && (
          <div className="text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
            Previsão: {formatDate(subtext)}
          </div>
        )}
      </div>
    );
  }

  if (effective && (printer.forecast_source === "system" || printer.forecast_source === "manual")) {
    return (
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 whitespace-nowrap">
        <span className="tabular-nums text-[var(--text-primary)]">{formatDate(effective)}</span>
        <Badge tone="neutral" className="py-0 text-[10px] font-medium">
          {printer.forecast_source === "system" ? "Sistema" : "Técnico"}
        </Badge>
      </div>
    );
  }

  return <MaintenanceForecastCell date={fallbackDate} percentage={fallbackPercentage} variant="refill" />;
}

function LastVisitLabel({ lastCheck }: { lastCheck: string | null | undefined }) {
  if (!lastCheck) return null;
  return (
    <span className="tabular-nums whitespace-nowrap text-[11px] text-[var(--text-muted)]">
      Últ. visita: {formatDayMonth(lastCheck)}
    </span>
  );
}

interface PrinterFormModalProps {
  printer: PrinterApi | null;
  departments: Department[];
  supplies: Supply[];
  statuses: StatusItem[];
  suggestions: PrinterSuggestionsResponse;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: PrinterCreatePayload) => void;
}

function PrinterFormModal({
  printer,
  departments,
  supplies,
  statuses,
  suggestions,
  submitting,
  error,
  onClose,
  onSubmit,
}: PrinterFormModalProps) {
  const departmentOptions = useMemo(() => {
    if (printer && !departments.some((d) => d.id === printer.department_id.id)) {
      return [
        { id: printer.department_id.id, name: printer.department_id.name, description: null },
        ...departments,
      ];
    }
    return departments;
  }, [departments, printer]);

  const supplyOptions = useMemo(() => {
    if (printer && !supplies.some((s) => s.id === printer.supply_id.id)) {
      return [
        {
          id: printer.supply_id.id,
          supply_type_id: 0,
          name: printer.supply_id.name,
          brand: "",
          description: null,
        },
        ...supplies,
      ];
    }
    return supplies;
  }, [supplies, printer]);

  const statusOptions = useMemo(() => {
    if (printer && !statuses.some((st) => st.id === printer.status_id.id)) {
      return [
        { id: printer.status_id.id, status: printer.status_id.name, description: null },
        ...statuses,
      ];
    }
    return statuses;
  }, [statuses, printer]);

  const [name, setName] = useState(printer?.name ?? "");
  const [brand, setBrand] = useState(printer?.brand ?? "");
  const [model, setModel] = useState(printer?.model ?? "");
  const [connectionType, setConnectionType] = useState<PrinterConnectionType>(
    printer?.connection_type ?? "network"
  );
  const [ip, setIp] = useState(printer?.ip ?? "");
  const [hostName, setHostName] = useState(printer?.host_name ?? "");
  const [departmentId, setDepartmentId] = useState(() =>
    printer ? String(printer.department_id.id) : departments[0] ? String(departments[0].id) : ""
  );
  const [supplyId, setSupplyId] = useState(() =>
    printer ? String(printer.supply_id.id) : supplies[0] ? String(supplies[0].id) : ""
  );
  const [statusId, setStatusId] = useState(() =>
    printer ? String(printer.status_id.id) : statuses[0] ? String(statuses[0].id) : ""
  );
  const [description, setDescription] = useState(printer?.description ?? "");
  const [forecast, setForecast] = useState(printer?.forecast?.slice(0, 10) ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);

  const brandOptions = useMemo<AutocompleteOption[]>(
    () =>
      suggestions.brands.map((item) => ({
        value: item.value,
        count: item.count,
      })),
    [suggestions.brands]
  );

  const modelOptions = useMemo<AutocompleteOption[]>(() => {
    const normalizedBrand = normalizeSearchText(brand);
    return suggestions.models.map((item) => ({
      value: item.value,
      sublabel: item.brand,
      count: item.count,
      priority:
        normalizedBrand.length > 0 && normalizeSearchText(item.brand) === normalizedBrand
          ? 1
          : 0,
      meta: { brand: item.brand },
    }));
  }, [suggestions.models, brand]);

  const missingDependencies =
    departmentOptions.length === 0 || supplyOptions.length === 0 || statusOptions.length === 0;
  const activeError = validationError ?? error;
  const isEditing = printer !== null;
  const originalConnectionType: PrinterConnectionType = printer?.connection_type ?? "network";
  const originalIp = printer?.ip?.trim() || null;
  const connectionModeChanged = isEditing && connectionType !== originalConnectionType;

  const connectionChangeImpact =
    connectionType === "local"
      ? originalIp
        ? `Ao salvar, o IP atual (${originalIp}) será removido.`
        : "Ao salvar, a impressora passará a operar como local (USB) sem IP."
      : connectionType === "shared"
        ? "Ao salvar, informe ao menos o nome da máquina ou o IP do computador (IP deixa de ser exclusivo)."
        : "Ao salvar, o IP passa a ser obrigatório e único na rede.";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);

    if (missingDependencies) {
      setValidationError(
        "Cadastre departamentos, suprimentos e status antes de salvar uma impressora."
      );
      return;
    }

    const trimmedName = name.trim();
    const trimmedBrand = brand.trim();
    const trimmedModel = model.trim();
    const trimmedIp = ip.trim();
    const trimmedHostName = hostName.trim();
    const trimmedDescription = description.trim();
    const parsedDepartmentId = Number(departmentId);
    const parsedSupplyId = Number(supplyId);
    const parsedStatusId = Number(statusId);

    if (!trimmedName) {
      setValidationError("Informe o nome da impressora.");
      return;
    }
    if (!trimmedBrand) {
      setValidationError("Informe a marca da impressora.");
      return;
    }
    if (!trimmedModel) {
      setValidationError("Informe o modelo da impressora.");
      return;
    }
    if (connectionType === "network" && !trimmedIp) {
      setValidationError("Informe o endereço IP da impressora.");
      return;
    }
    if (connectionType === "shared" && !trimmedHostName && !trimmedIp) {
      setValidationError("Informe ao menos o nome da máquina ou o IP do computador.");
      return;
    }
    if (!Number.isInteger(parsedDepartmentId) || parsedDepartmentId <= 0) {
      setValidationError("Selecione um departamento válido.");
      return;
    }
    if (!Number.isInteger(parsedSupplyId) || parsedSupplyId <= 0) {
      setValidationError("Selecione um suprimento válido.");
      return;
    }
    if (!Number.isInteger(parsedStatusId) || parsedStatusId <= 0) {
      setValidationError("Selecione um status válido.");
      return;
    }

    const preservedNetworkHostName =
      printer && (printer.connection_type ?? "network") === "network"
        ? printer.host_name?.trim() || null
        : null;

    onSubmit({
      name: trimmedName,
      brand: trimmedBrand,
      model: trimmedModel,
      connection_type: connectionType,
      ip: connectionType === "local" ? null : trimmedIp || null,
      host_name:
        connectionType === "network" ? preservedNetworkHostName : trimmedHostName || null,
      department_id: parsedDepartmentId,
      supply_id: parsedSupplyId,
      status_id: parsedStatusId,
      description: trimmedDescription || null,
      forecast: forecast || null,
    });
  }

  const formId = "printer-form";

  return (
    <Modal
      onClose={onClose}
      closeDisabled={submitting}
      title={isEditing ? "Editar impressora" : "Nova impressora"}
      description={
        isEditing
          ? "Atualize os dados e vínculos da impressora selecionada."
          : "Cadastre uma impressora e vincule departamento, suprimento e status."
      }
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={onClose}
            className="w-full sm:w-auto"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            disabled={submitting || missingDependencies}
            className="w-full sm:w-auto"
          >
            {submitting
              ? "Salvando..."
              : isEditing
                ? "Salvar alterações"
                : "Criar impressora"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        {activeError && (
          <div
            role="alert"
            className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
          >
            {activeError}
          </div>
        )}

        {missingDependencies && (
          <div
            role="status"
            className="rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
          >
            É necessário ter ao menos um departamento, suprimento e status cadastrados para
            salvar.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="printer-name"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Nome
            </label>
            <Input
              id="printer-name"
              type="text"
              required
              disabled={submitting}
              placeholder="Ex.: Impressora RH-01"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (validationError) setValidationError(null);
              }}
              className="text-base sm:text-[13px]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="printer-brand"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Marca
            </label>
            <AutocompleteInput
              id="printer-brand"
              options={brandOptions}
              value={brand}
              onChange={(nextValue) => {
                setBrand(nextValue);
                if (validationError) setValidationError(null);
              }}
              required
              disabled={submitting}
              allowCreateHint
              showCount
              placeholder="Ex.: HP"
              inputClassName="text-base sm:text-[13px]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="printer-model"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Modelo
            </label>
            <AutocompleteInput
              id="printer-model"
              options={modelOptions}
              value={model}
              onChange={(nextValue) => {
                setModel(nextValue);
                if (validationError) setValidationError(null);
              }}
              onSelect={(option) => {
                if (!brand.trim() && option.meta?.brand) {
                  setBrand(option.meta.brand);
                }
                if (validationError) setValidationError(null);
              }}
              required
              disabled={submitting}
              allowCreateHint
              showCount
              placeholder="Ex.: LaserJet M404dn"
              inputClassName="text-base sm:text-[13px]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="printer-connection-mode"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Modo de conexão
              </label>
              {connectionModeChanged && (
                <Badge tone="warn" className="t-text-swap py-0 text-[10px] font-medium">
                  Alterado
                </Badge>
              )}
            </div>
            <NativeSelect
              id="printer-connection-mode"
              disabled={submitting}
              value={connectionType}
              onChange={(event) => {
                setConnectionType(event.target.value as PrinterConnectionType);
                if (validationError) setValidationError(null);
              }}
              className={cn(
                "text-base sm:text-[13px]",
                connectionModeChanged &&
                  "border-[var(--status-warn)] focus-visible:border-[var(--status-warn)] focus-visible:ring-[var(--status-warn)]/20"
              )}
            >
              {CONNECTION_MODE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="printer-status"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Status
            </label>
            <NativeSelect
              id="printer-status"
              required
              disabled={submitting || statusOptions.length === 0}
              value={statusId}
              onChange={(event) => {
                setStatusId(event.target.value);
                if (validationError) setValidationError(null);
              }}
              className="text-base sm:text-[13px]"
            >
              {statusOptions.length === 0 ? (
                <option value="">Nenhum status disponível</option>
              ) : (
                statusOptions.map((st) => (
                  <option key={st.id} value={String(st.id)}>
                    {st.status}
                  </option>
                ))
              )}
            </NativeSelect>
          </div>

          {connectionModeChanged && (
            <div
              key={`${originalConnectionType}-${connectionType}`}
              role="status"
              className="t-panel-reveal sm:col-span-2 flex items-start gap-2 rounded-lg border border-[var(--status-warn)]/30 bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn)]"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5 min-w-0">
                <p className="font-medium leading-snug">
                  Alterando conexão: {CONNECTION_MODE_LABELS[originalConnectionType]} →{" "}
                  {CONNECTION_MODE_LABELS[connectionType]}
                </p>
                <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
                  {connectionChangeImpact}
                </p>
              </div>
            </div>
          )}

          <div key={connectionType} className="t-panel-reveal sm:col-span-2">
            {connectionType === "network" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="printer-ip"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  IP
                </label>
                <Input
                  id="printer-ip"
                  type="text"
                  inputMode="decimal"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  disabled={submitting}
                  placeholder="Ex.: 192.168.0.50"
                  value={ip}
                  onChange={(event) => {
                    setIp(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  className="font-mono tabular-nums text-base sm:text-[13px]"
                />
              </div>
            )}

            {connectionType === "shared" && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="printer-host-name"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Nome da máquina
                    </label>
                    <Input
                      id="printer-host-name"
                      type="text"
                      disabled={submitting}
                      aria-describedby="printer-shared-hint"
                      placeholder="Ex.: PC-FINANCEIRO"
                      value={hostName}
                      onChange={(event) => {
                        setHostName(event.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="text-base sm:text-[13px]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="printer-ip"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      IP do computador (opcional se DHCP)
                    </label>
                    <Input
                      id="printer-ip"
                      type="text"
                      inputMode="decimal"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      disabled={submitting}
                      aria-describedby="printer-shared-hint"
                      placeholder="Ex.: 192.168.0.42"
                      value={ip}
                      onChange={(event) => {
                        setIp(event.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      className="font-mono tabular-nums text-base sm:text-[13px]"
                    />
                  </div>
                </div>

                <p id="printer-shared-hint" className="text-[11px] text-[var(--text-muted)]">
                  Basta preencher ao menos um dos dois campos acima.
                </p>
              </div>
            )}

            {connectionType === "local" && (
              <div className="space-y-1.5">
                <label
                  htmlFor="printer-host-name"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Estação / PC (opcional)
                </label>
                <Input
                  id="printer-host-name"
                  type="text"
                  disabled={submitting}
                  aria-describedby="printer-local-hint"
                  placeholder="Ex.: PC-RECEPCAO-01"
                  value={hostName}
                  onChange={(event) => {
                    setHostName(event.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  className="text-base sm:text-[13px]"
                />
                <p id="printer-local-hint" className="text-[11px] text-[var(--text-muted)]">
                  O campo de IP não se aplica a impressoras locais (USB).
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="printer-department"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Departamento
            </label>
            <NativeSelect
              id="printer-department"
              required
              disabled={submitting || departmentOptions.length === 0}
              value={departmentId}
              onChange={(event) => {
                setDepartmentId(event.target.value);
                if (validationError) setValidationError(null);
              }}
              className="text-base sm:text-[13px]"
            >
              {departmentOptions.length === 0 ? (
                <option value="">Nenhum departamento disponível</option>
              ) : (
                departmentOptions.map((dept) => (
                  <option key={dept.id} value={String(dept.id)}>
                    {dept.name}
                  </option>
                ))
              )}
            </NativeSelect>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="printer-supply"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Suprimento
            </label>
            <NativeSelect
              id="printer-supply"
              required
              disabled={submitting || supplyOptions.length === 0}
              value={supplyId}
              onChange={(event) => {
                setSupplyId(event.target.value);
                if (validationError) setValidationError(null);
              }}
              className="text-base sm:text-[13px]"
            >
              {supplyOptions.length === 0 ? (
                <option value="">Nenhum suprimento disponível</option>
              ) : (
                supplyOptions.map((supply) => (
                  <option key={supply.id} value={String(supply.id)}>
                    {supply.name}
                  </option>
                ))
              )}
            </NativeSelect>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="printer-description"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Descrição
            </label>
            <textarea
              id="printer-description"
              rows={3}
              disabled={submitting}
              placeholder="Localização exata ou observação opcional"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={TEXTAREA_CLASSES}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="printer-forecast"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Estimativa de próxima recarga (opcional)
            </label>
            <Input
              id="printer-forecast"
              type="date"
              disabled={submitting}
              value={forecast}
              onChange={(event) => setForecast(event.target.value)}
              className="text-base sm:text-[13px]"
            />
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              Usada como previsão até que 3 recargas sejam registradas.
            </p>
          </div>
        </div>
      </form>
    </Modal>
  );
}

interface DeletePrinterModalProps {
  printer: PrinterApi;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

function DeletePrinterModal({
  printer,
  deleting,
  error,
  onClose,
  onConfirm,
}: DeletePrinterModalProps) {
  return (
    <Modal
      size="sm"
      onClose={onClose}
      closeDisabled={deleting}
      title="Excluir impressora"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={deleting}
            onClick={onClose}
            className="w-full sm:w-auto"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={deleting}
            onClick={onConfirm}
            className="w-full sm:w-auto"
          >
            {deleting ? "Excluindo..." : "Excluir"}
          </Button>
        </>
      }
    >
      <p className="text-[13px] text-[var(--text-secondary)]">
        Tem certeza que deseja excluir{" "}
        <span className="font-medium text-[var(--text-primary)]">{printer.name}</span>? Esta ação
        não pode ser desfeita.
      </p>

      {error && (
        <div
          role="alert"
          className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
        >
          {error}
        </div>
      )}
    </Modal>
  );
}

type ServiceActionType = "refill" | "trash" | "maintenance" | "visit";

interface ServiceMenuItem {
  id: ServiceActionType | "history";
  label: string;
  icon: LucideIcon;
  dividerBefore?: boolean;
}

const SERVICE_MENU_ITEMS: ServiceMenuItem[] = [
  { id: "refill", label: "Recarga / Troca de insumo", icon: Droplets },
  { id: "trash", label: "Limpeza de lixeira", icon: Trash2 },
  { id: "maintenance", label: "Manutenção", icon: Wrench },
  { id: "visit", label: "Visita técnica", icon: ClipboardCheck },
  {
    id: "history",
    label: "Ver histórico de serviços",
    icon: History,
    dividerBefore: true,
  },
];

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 639px)").matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isMobile;
}

interface PrinterServiceMenuProps {
  printer: PrinterApi;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelectService: (type: ServiceActionType, printerId: number) => void;
  onViewHistory: (printerId: number) => void;
  triggerSize?: "sm" | "default";
  triggerClassName?: string;
}

function PrinterServiceMenu({
  printer,
  isOpen,
  onToggle,
  onClose,
  onSelectService,
  onViewHistory,
  triggerSize = "sm",
  triggerClassName,
}: PrinterServiceMenuProps) {
  const menuId = useId();
  const titleId = useId();
  const isMobile = useIsMobileViewport();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const shouldRestoreFocusRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [popoverPos, setPopoverPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    openUpward: boolean;
  } | null>(null);

  const closeWithFocusRestore = useCallback(() => {
    shouldRestoreFocusRef.current = true;
    onCloseRef.current();
  }, []);

  const handleSelectItem = (item: ServiceMenuItem) => {
    shouldRestoreFocusRef.current = false;
    flushSync(() => {
      onClose();
    });
    if (item.id === "history") {
      onViewHistory(printer.id);
    } else {
      onSelectService(item.id, printer.id);
    }
  };

  useEffect(() => {
    if (!isOpen || !isMobile || typeof document === "undefined") return;
    const releaseScrollLock = acquireBodyScrollLock();
    panelRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeWithFocusRestore();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      releaseScrollLock();
      if (shouldRestoreFocusRef.current) {
        shouldRestoreFocusRef.current = false;
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
  }, [isOpen, isMobile, closeWithFocusRestore]);

  useLayoutEffect(() => {
    if (!isOpen || isMobile || typeof window === "undefined") {
      setPopoverPos(null);
      return;
    }

    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const updatePosition = () => {
      const rect = triggerEl.getBoundingClientRect();
      const menuEl = panelRef.current;
      const viewportPadding = 12;
      const gap = 6;
      const maxWidth = Math.max(200, window.innerWidth - viewportPadding * 2);
      const menuWidth = Math.min(Math.max(menuEl?.offsetWidth || 236, 230), maxWidth);
      const menuHeight = menuEl?.offsetHeight || 210;

      const left = Math.max(
        viewportPadding,
        Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - viewportPadding)
      );

      const spaceBelow = window.innerHeight - rect.bottom - viewportPadding - gap;
      const spaceAbove = rect.top - viewportPadding - gap;
      const openUpward = spaceBelow < menuHeight && spaceAbove > spaceBelow;

      setPopoverPos(
        openUpward
          ? { bottom: window.innerHeight - rect.top + gap, left, openUpward: true }
          : { top: rect.bottom + gap, left, openUpward: false }
      );
    };

    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    panelRef.current?.focus({ preventScroll: true });

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        panelRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      shouldRestoreFocusRef.current = false;
      onCloseRef.current();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeWithFocusRestore();
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const items = itemRefs.current.filter(
          (el): el is HTMLButtonElement => el !== null
        );
        if (items.length === 0) return;
        const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
        const nextIndex =
          event.key === "ArrowDown"
            ? currentIndex < 0
              ? 0
              : (currentIndex + 1) % items.length
            : currentIndex <= 0
              ? items.length - 1
              : currentIndex - 1;
        items[nextIndex]?.focus();
      }
    };

    const handleResize = () => {
      shouldRestoreFocusRef.current = false;
      onCloseRef.current();
    };

    const handleScroll = (event: Event) => {
      if (
        event.target instanceof Node &&
        panelRef.current?.contains(event.target)
      ) {
        return;
      }
      shouldRestoreFocusRef.current = false;
      onCloseRef.current();
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
      if (shouldRestoreFocusRef.current) {
        shouldRestoreFocusRef.current = false;
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
  }, [isOpen, isMobile, closeWithFocusRestore]);

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="secondary"
        size={triggerSize}
        className={triggerClassName}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={`Ações de serviço para ${printer.name}`}
        onClick={onToggle}
      >
        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Serviço</span>
        <ChevronDown className="w-3 h-3 opacity-80" aria-hidden="true" />
      </Button>

      {isOpen &&
        typeof document !== "undefined" &&
        (isMobile
          ? createPortal(
              <div
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) {
                    closeWithFocusRestore();
                  }
                }}
                className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px] flex items-end"
              >
                <div
                  ref={panelRef}
                  id={menuId}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={titleId}
                  tabIndex={-1}
                  className="t-panel-reveal w-full rounded-t-2xl bg-[var(--bg-surface)] border-t border-[var(--border)] shadow-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))] outline-none"
                >
                  <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--border-subtle)]">
                    <h3
                      id={titleId}
                      className="min-w-0 truncate text-sm font-semibold text-[var(--text-primary)]"
                    >
                      {printer.name}
                    </h3>
                    <button
                      type="button"
                      aria-label="Fechar menu de serviços"
                      onClick={closeWithFocusRestore}
                      className="t-press shrink-0 -mr-1.5 inline-flex size-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="py-1.5">
                    {SERVICE_MENU_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <div key={item.id}>
                          {item.dividerBefore && (
                            <div
                              className="my-1 border-t border-[var(--border-subtle)]"
                              aria-hidden="true"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => handleSelectItem(item)}
                            className="flex items-center gap-3 w-full min-h-11 px-4 py-3 text-left text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]/40"
                          >
                            <Icon className="size-4 shrink-0" aria-hidden="true" />
                            <span>{item.label}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>,
              document.body
            )
          : createPortal(
              <div
                ref={panelRef}
                id={menuId}
                role="menu"
                aria-label={`Serviços para ${printer.name}`}
                tabIndex={-1}
                style={{
                  position: "fixed",
                  top: popoverPos?.top,
                  bottom: popoverPos?.bottom,
                  left: popoverPos?.left ?? -9999,
                  transformOrigin: popoverPos?.openUpward ? "bottom right" : "top right",
                  visibility: popoverPos ? "visible" : "hidden",
                }}
                className="t-dropdown z-[60] min-w-[230px] max-w-[calc(100vw-1.5rem)] rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] p-1.5 shadow-xl ring-1 ring-black/10 outline-none"
              >
                {SERVICE_MENU_ITEMS.map((item, index) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.id}>
                      {item.dividerBefore && (
                        <div
                          className="my-1 border-t border-[var(--border-subtle)]"
                          aria-hidden="true"
                        />
                      )}
                      <button
                        ref={(el) => {
                          itemRefs.current[index] = el;
                        }}
                        type="button"
                        role="menuitem"
                        onClick={() => handleSelectItem(item)}
                        className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-lg text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="whitespace-nowrap">{item.label}</span>
                      </button>
                    </div>
                  );
                })}
              </div>,
              document.body
            ))}
    </>
  );
}

export function ImpressorasPage() {
  const { hasRole } = useAuth();
  const { searchParams, navigateToPage } = useRouter();
  const canManage = hasRole("member");

  const [printers, setPrinters] = useState<PrinterApi[]>(() =>
    isPreviewMode ? initialPrintersApi : []
  );
  const [departments, setDepartments] = useState<Department[]>(() =>
    isPreviewMode ? initialDepartments : []
  );
  const [supplies, setSupplies] = useState<Supply[]>(() =>
    isPreviewMode ? initialSupplies : []
  );
  const [statuses, setStatuses] = useState<StatusItem[]>(() =>
    isPreviewMode ? initialStatuses : []
  );
  const [maintenanceInfo, setMaintenanceInfo] = useState<PrinterMaintenanceInfoItem[]>(() =>
    isPreviewMode ? initialMaintenanceInfo : []
  );
  const [remoteSuggestions, setRemoteSuggestions] =
    useState<PrinterSuggestionsResponse>(EMPTY_SUGGESTIONS);

  const [loading, setLoading] = useState(!isPreviewMode);
  const [hasLoaded, setHasLoaded] = useState(isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [supplyFilter, setSupplyFilter] = useState("");
  const [attentionFilter, setAttentionFilter] = useState(
    () => searchParams.get("atencao") === "1"
  );
  const [pendingFilter, setPendingFilter] = useState(false);
  const [activeService, setActiveService] = useState<{
    type: "refill" | "trash" | "maintenance" | "visit";
    printerId: number;
  } | null>(null);
  const [serviceMenuKey, setServiceMenuKey] = useState<string | null>(null);

  const printerIdParam = useMemo(() => {
    const raw = searchParams.get("impressora")?.trim();
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }, [searchParams]);

  const filteredPrinterName = useMemo(() => {
    if (printerIdParam === null) return null;
    return (
      printers.find((printer) => printer.id === printerIdParam)?.name ??
      `Impressora #${printerIdParam}`
    );
  }, [printerIdParam, printers]);

  const openServiceAction = (
    type: ServiceActionType,
    printerId: number
  ) => {
    setActiveService({ type, printerId });
  };

  const renderServiceDropdown = (printer: PrinterApi, scope: "mobile" | "desktop") => {
    const key = `${scope}-${printer.id}`;
    return (
      <PrinterServiceMenu
        printer={printer}
        isOpen={serviceMenuKey === key}
        onToggle={() => setServiceMenuKey((prev) => (prev === key ? null : key))}
        onClose={() => setServiceMenuKey(null)}
        onSelectService={openServiceAction}
        onViewHistory={(id) =>
          navigateToPage("servicos", { query: { impressora: String(id) } })
        }
        triggerSize={scope === "mobile" ? "default" : "sm"}
        triggerClassName={scope === "mobile" ? "h-9 px-3 whitespace-nowrap shrink-0" : undefined}
      />
    );
  };

  const [formOpen, setFormOpen] = useState(false);
  const [editingPrinter, setEditingPrinter] = useState<PrinterApi | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingPrinter, setDeletingPrinter] = useState<PrinterApi | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [isQrSelectionMode, setIsQrSelectionMode] = useState(false);
  const [qrModalState, setQrModalState] = useState<{
    printers: PrinterApi[];
    fromBatch: boolean;
  } | null>(null);
  const [selectedQrIds, setSelectedQrIds] = useState<Set<number>>(() => new Set());

  const abortRef = useRef<AbortController | null>(null);
  const suggestionsAbortRef = useRef<AbortController | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const revalidateSuggestions = useCallback(() => {
    if (isPreviewMode) return;
    suggestionsAbortRef.current?.abort();
    const controller = new AbortController();
    suggestionsAbortRef.current = controller;
    void getPrinterSuggestions(controller.signal)
      .then((fresh) => {
        if (!controller.signal.aborted) {
          setRemoteSuggestions(fresh);
        }
      })
      .catch(() => {});
  }, []);

  const loadData = useCallback(async (isInitial: boolean) => {
    if (isPreviewMode) return;

    abortRef.current?.abort();
    suggestionsAbortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setLoadError(null);

    try {
      let maintenanceLoadFailed = false;
      const [
        loadedPrinters,
        loadedDepartments,
        loadedSupplies,
        loadedStatuses,
        loadedMaintenance,
        loadedSuggestions,
      ] = await Promise.all([
        listPrinters(undefined, controller.signal),
        listDepartments(controller.signal),
        listSupplies(controller.signal),
        listStatuses(controller.signal),
        listPrinterMaintenanceInfo(controller.signal).catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") {
            throw err;
          }
          maintenanceLoadFailed = true;
          return [];
        }),
        getPrinterSuggestions(controller.signal).catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") {
            throw err;
          }
          return null;
        }),
      ]);

      if (!controller.signal.aborted) {
        setPrinters(loadedPrinters);
        setDepartments(loadedDepartments);
        setSupplies(loadedSupplies);
        setStatuses(loadedStatuses);
        setMaintenanceInfo(loadedMaintenance);
        setRemoteSuggestions(
          loadedSuggestions ?? deriveSuggestionsFromPrinters(loadedPrinters)
        );
        if (maintenanceLoadFailed) {
          setNotice("Não foi possível carregar as previsões de manutenção no momento.");
        }
        setHasLoaded(true);
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setLoadError(getErrorMessage(err, "Não foi possível carregar as impressoras."));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isPreviewMode) {
      void loadData(true);
    }
    return () => {
      abortRef.current?.abort();
      suggestionsAbortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, [loadData]);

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
    void loadData(!hasLoaded);
  };

  const prevSearchRef = useRef<string | null>(null);

  const removeQueryParams = useCallback(
    (keys: string[]) => {
      const next = new URLSearchParams(searchParams);
      let changed = false;
      for (const key of keys) {
        if (next.has(key)) {
          next.delete(key);
          changed = true;
        }
      }
      if (!changed) return;
      const query: Record<string, string> = {};
      next.forEach((val, k) => {
        query[k] = val;
      });
      navigateToPage("impressoras", { replace: true, query });
    },
    [searchParams, navigateToPage]
  );

  useEffect(() => {
    const currentSearch = searchParams.toString();
    const searchChanged = prevSearchRef.current !== null && prevSearchRef.current !== currentSearch;
    prevSearchRef.current = currentSearch;

    const atencaoParam = searchParams.get("atencao") === "1";
    const statusParam = searchParams.get("status")?.trim() ?? "";
    const departmentParam = searchParams.get("departamento")?.trim() ?? "";

    setAttentionFilter(atencaoParam);

    if (statusParam) {
      const normalizedStatus = normalizeSearchText(statusParam);
      const matchedStatus = statuses.find(
        (st) =>
          String(st.id) === statusParam ||
          normalizeSearchText(st.status) === normalizedStatus
      );
      if (matchedStatus) {
        setStatusFilter(String(matchedStatus.id));
      } else if (/^\d+$/.test(statusParam)) {
        setStatusFilter(statusParam);
      }
    } else if (searchChanged) {
      setStatusFilter("");
    }

    if (departmentParam) {
      const normalizedDept = normalizeSearchText(departmentParam);
      const matchedDept = departments.find(
        (dept) =>
          String(dept.id) === departmentParam ||
          normalizeSearchText(dept.name) === normalizedDept
      );
      if (matchedDept) {
        setDepartmentFilter(String(matchedDept.id));
      } else if (/^\d+$/.test(departmentParam)) {
        setDepartmentFilter(departmentParam);
      }
    } else if (searchChanged) {
      setDepartmentFilter("");
    }
  }, [searchParams, statuses, departments]);

  const previewSuggestions = useMemo(
    () => (isPreviewMode ? deriveSuggestionsFromPrinters(printers) : EMPTY_SUGGESTIONS),
    [printers]
  );

  const suggestions = isPreviewMode ? previewSuggestions : remoteSuggestions;

  const filterBrandOptions = useMemo<AutocompleteOption[]>(
    () =>
      suggestions.brands.map((item) => ({
        value: item.value,
        count: item.count,
      })),
    [suggestions.brands]
  );

  const filterModelOptions = useMemo<AutocompleteOption[]>(() => {
    const normalizedBrand = normalizeSearchText(brandFilter);
    const matchingBrandModels = normalizedBrand
      ? suggestions.models.filter((item) => normalizeSearchText(item.brand) === normalizedBrand)
      : suggestions.models;
    const hasBrandMatch = Boolean(normalizedBrand && matchingBrandModels.length > 0);
    const source = hasBrandMatch ? matchingBrandModels : suggestions.models;
    return source.map((item) => ({
      value: item.value,
      sublabel: hasBrandMatch ? undefined : item.brand,
      count: item.count,
      priority:
        normalizedBrand && normalizeSearchText(item.brand) === normalizedBrand ? 1 : 0,
      meta: { brand: item.brand },
    }));
  }, [suggestions.models, brandFilter]);

  const globalSearchOptions = useMemo<AutocompleteOption[]>(() => {
    const nameOptions: AutocompleteOption[] = suggestions.names.map((item) => ({
      value: item.value,
      label: item.value,
      sublabel: `${item.brand} · ${item.model}`,
      badge: "Impressora",
      keywords: `${item.brand} ${item.model}`,
      meta: { kind: "name" },
    }));
    const brandOptions: AutocompleteOption[] = suggestions.brands.map((item) => ({
      value: item.value,
      label: item.value,
      sublabel: `${item.count} ${item.count === 1 ? "impressora" : "impressoras"}`,
      badge: "Marca",
      count: item.count,
      meta: { kind: "brand" },
    }));
    const modelOptions: AutocompleteOption[] = suggestions.models.map((item) => ({
      value: item.value,
      label: item.value,
      sublabel: `${item.brand} · ${item.count} ${item.count === 1 ? "impressora" : "impressoras"}`,
      badge: "Modelo",
      count: item.count,
      keywords: item.brand,
      meta: { kind: "model", brand: item.brand },
    }));
    return [...nameOptions, ...brandOptions, ...modelOptions];
  }, [suggestions]);

  const maintenanceByPrinterId = useMemo(() => {
    const map = new Map<number, PrinterMaintenanceInfoItem>();
    for (const item of maintenanceInfo) {
      map.set(item.printer_id, item);
    }
    return map;
  }, [maintenanceInfo]);

  const filteredPrinters = useMemo(() => {
    const term = normalizeSearchText(searchTerm);
    const normalizedBrand = normalizeSearchText(brandFilter);
    const normalizedModel = normalizeSearchText(modelFilter);
    const deptId = departmentFilter ? Number(departmentFilter) : null;
    const statusId = statusFilter ? Number(statusFilter) : null;
    const supplyId = supplyFilter ? Number(supplyFilter) : null;
    const statusParam = searchParams.get("status")?.trim() ?? "";
    const deptParam = searchParams.get("departamento")?.trim() ?? "";

    return printers.filter((printer) => {
      if (printerIdParam !== null && printer.id !== printerIdParam) return false;

      if (deptId !== null) {
        if (printer.department_id.id !== deptId) return false;
      } else if (
        deptParam &&
        normalizeSearchText(printer.department_id.name) !== normalizeSearchText(deptParam)
      ) {
        return false;
      }

      if (statusId !== null) {
        if (printer.status_id.id !== statusId) return false;
      } else if (
        statusParam &&
        normalizeSearchText(printer.status_id.name) !== normalizeSearchText(statusParam)
      ) {
        return false;
      }

      if (attentionFilter) {
        const tone = getStatusTone(printer.status_id.name);
        if (tone !== "warn" && tone !== "danger") return false;
      }

      if (pendingFilter && !printer.pending_visit) return false;

      if (supplyId !== null && printer.supply_id.id !== supplyId) return false;

      if (normalizedBrand && !normalizeSearchText(printer.brand).includes(normalizedBrand)) {
        return false;
      }

      if (normalizedModel && !normalizeSearchText(printer.model).includes(normalizedModel)) {
        return false;
      }

      if (!term) return true;

      return (
        normalizeSearchText(printer.name).includes(term) ||
        normalizeSearchText(printer.brand).includes(term) ||
        normalizeSearchText(printer.model).includes(term) ||
        normalizeSearchText(printer.ip ?? "").includes(term) ||
        normalizeSearchText(printer.host_name ?? "").includes(term) ||
        normalizeSearchText(printer.department_id.name).includes(term) ||
        normalizeSearchText(printer.supply_id.name).includes(term)
      );
    });
  }, [
    printers,
    searchTerm,
    brandFilter,
    modelFilter,
    departmentFilter,
    statusFilter,
    supplyFilter,
    attentionFilter,
    pendingFilter,
    printerIdParam,
    searchParams,
  ]);

  function buildPrinterApiRecord(
    mutated: PrinterMutationResponse,
    payload: PrinterCreatePayload,
    base?: PrinterApi
  ): PrinterApi {
    const dept = departments.find((d) => d.id === payload.department_id);
    const supply = supplies.find((s) => s.id === payload.supply_id);
    const st = statuses.find((item) => item.id === payload.status_id);

    return {
      ...base,
      ...mutated,
      department_id: {
        id: mutated.department_id,
        name: dept?.name ?? `#${mutated.department_id}`,
      },
      supply_id: {
        id: mutated.supply_id,
        name: supply?.name ?? `#${mutated.supply_id}`,
      },
      status_id: {
        id: mutated.status_id,
        name: st?.status ?? `#${mutated.status_id}`,
      },
    };
  }

  function openCreateModal() {
    setNotice(null);
    setEditingPrinter(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(printer: PrinterApi) {
    setNotice(null);
    setEditingPrinter(printer);
    setFormError(null);
    setFormOpen(true);
  }

  function closeFormModal() {
    if (submitting) return;
    setFormOpen(false);
    setEditingPrinter(null);
    setFormError(null);
  }

  function openDeleteModal(printer: PrinterApi) {
    setNotice(null);
    setDeletingPrinter(printer);
    setDeleteError(null);
  }

  function closeDeleteModal() {
    if (deleting) return;
    setDeletingPrinter(null);
    setDeleteError(null);
  }

  async function handleFormSubmit(payload: PrinterCreatePayload) {
    setFormError(null);

    if (isPreviewMode) {
      if (payload.connection_type === "network" && payload.ip) {
        const normalizedIp = payload.ip.trim().toLowerCase();
        const duplicateIp = printers.some(
          (item) =>
            (item.connection_type ?? "network") === "network" &&
            (item.ip ?? "").trim().toLowerCase() === normalizedIp &&
            item.id !== editingPrinter?.id
        );
        if (duplicateIp) {
          setFormError("Já existe uma impressora de rede cadastrada com este IP.");
          return;
        }
      }

      const dept = departments.find((d) => d.id === payload.department_id);
      const supply = supplies.find((s) => s.id === payload.supply_id);
      const st = statuses.find((item) => item.id === payload.status_id);

      if (!dept || !supply || !st) {
        setFormError("Departamento, suprimento ou status selecionado não encontrado.");
        return;
      }

      if (editingPrinter) {
        const updatedRecord = upsertPreviewPrinter({
          ...editingPrinter,
          name: payload.name,
          brand: payload.brand,
          model: payload.model,
          connection_type: payload.connection_type,
          ip: payload.ip,
          host_name: payload.host_name,
          description: payload.description,
          department_id: { id: dept.id, name: dept.name },
          supply_id: { id: supply.id, name: supply.name },
          status_id: { id: st.id, name: st.status },
          forecast: payload.forecast ?? null,
        });
        setPrinters((prev) =>
          prev.map((item) => (item.id === editingPrinter.id ? updatedRecord : item))
        );
      } else {
        const nextId = printers.reduce((max, item) => Math.max(max, item.id), 0) + 1;
        const createdRecord = upsertPreviewPrinter({
          id: nextId,
          name: payload.name,
          brand: payload.brand,
          model: payload.model,
          connection_type: payload.connection_type,
          ip: payload.ip,
          host_name: payload.host_name,
          description: payload.description,
          department_id: { id: dept.id, name: dept.name },
          supply_id: { id: supply.id, name: supply.name },
          status_id: { id: st.id, name: st.status },
          qr_token: `qr-preview-${nextId}-${Date.now().toString(36)}`,
          forecast: payload.forecast ?? null,
          last_refill: null,
          last_maintenance: null,
          last_check: null,
        });
        setPrinters((prev) => [...prev, createdRecord]);
      }

      setFormOpen(false);
      setEditingPrinter(null);
      return;
    }

    setSubmitting(true);
    try {
      if (editingPrinter) {
        const updated = await updatePrinter(editingPrinter.id, payload);
        const mapped = buildPrinterApiRecord(updated, payload, editingPrinter);
        setPrinters((prev) =>
          prev.map((item) => (item.id === editingPrinter.id ? mapped : item))
        );
        setRemoteSuggestions((prev) =>
          applyOptimisticSuggestionMutation(prev, {
            type: "update",
            prev: editingPrinter,
            next: mapped,
          })
        );
        revalidateSuggestions();
      } else {
        const created = await createPrinter(payload);
        const mapped = buildPrinterApiRecord(created, payload);
        setPrinters((prev) => [...prev, mapped]);
        setRemoteSuggestions((prev) =>
          applyOptimisticSuggestionMutation(prev, {
            type: "create",
            next: mapped,
          })
        );
        revalidateSuggestions();
      }
      setFormOpen(false);
      setEditingPrinter(null);
      void loadData(false);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 400 || err.status === 409) {
          setFormError(
            err.detail.trim() || "Já existe uma impressora de rede cadastrada com este IP."
          );
          return;
        }
        if (err.status === 422) {
          setFormError(
            err.detail.trim() || "Verifique os campos obrigatórios do modo de conexão."
          );
          return;
        }
        if (err.status === 404) {
          setFormError(
            err.detail.trim() ||
              "Departamento, suprimento, status ou impressora não encontrado."
          );
          return;
        }
      }
      setFormError(getErrorMessage(err, "Não foi possível salvar a impressora."));
    } finally {
      setSubmitting(false);
    }
  }

  function handleVisitSaved() {
    if (isPreviewMode) {
      setPrinters((prev) =>
        prev.map((item) => {
          const source = initialPrintersApi.find((candidate) => candidate.id === item.id);
          return source
            ? {
                ...item,
                last_check: source.last_check,
                pending_visit: source.pending_visit,
                effective_next_refill: source.effective_next_refill,
                forecast_source: source.forecast_source,
                is_forecast_reliable: source.is_forecast_reliable,
              }
            : item;
        })
      );
      return;
    }
    void loadData(false);
  }

  async function handleConfirmDelete() {
    if (!deletingPrinter) return;
    setDeleteError(null);

    if (isPreviewMode) {
      setPrinters((prev) => prev.filter((item) => item.id !== deletingPrinter.id));
      setMaintenanceInfo((prev) =>
        prev.filter((item) => item.printer_id !== deletingPrinter.id)
      );
      setDeletingPrinter(null);
      return;
    }

    setDeleting(true);
    try {
      await deletePrinter(deletingPrinter.id);
      setPrinters((prev) => prev.filter((item) => item.id !== deletingPrinter.id));
      setRemoteSuggestions((prev) =>
        applyOptimisticSuggestionMutation(prev, {
          type: "delete",
          prev: deletingPrinter,
        })
      );
      revalidateSuggestions();
      setDeletingPrinter(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 400 || err.status === 409) {
          setDeleteError(
            "Não é possível excluir: esta impressora possui históricos vinculados."
          );
          return;
        }
        if (err.status === 404) {
          setDeletingPrinter(null);
          setNotice("Impressora não encontrada no servidor; a lista foi atualizada.");
          void loadData(false);
          return;
        }
      }
      setDeleteError(getErrorMessage(err, "Não foi possível excluir a impressora."));
    } finally {
      setDeleting(false);
    }
  }

  const isInitialLoading = !isPreviewMode && loading && !hasLoaded;
  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      brandFilter.trim() ||
      modelFilter.trim() ||
      departmentFilter ||
      statusFilter ||
      supplyFilter ||
      attentionFilter ||
      pendingFilter ||
      printerIdParam !== null
  );

  const clearAllFilters = useCallback(() => {
    setSearchTerm("");
    setBrandFilter("");
    setModelFilter("");
    setDepartmentFilter("");
    setStatusFilter("");
    setSupplyFilter("");
    setAttentionFilter(false);
    setPendingFilter(false);
    navigateToPage("impressoras", { replace: true });
  }, [navigateToPage]);

  const selectedVisiblePrinters = useMemo(
    () => filteredPrinters.filter((item) => selectedQrIds.has(item.id)),
    [filteredPrinters, selectedQrIds]
  );

  const allVisibleSelected =
    filteredPrinters.length > 0 && selectedVisiblePrinters.length === filteredPrinters.length;

  useEffect(() => {
    if (
      !isQrSelectionMode ||
      formOpen ||
      Boolean(deletingPrinter) ||
      Boolean(qrModalState) ||
      Boolean(activeService) ||
      Boolean(serviceMenuKey)
    ) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        setIsQrSelectionMode(false);
        setSelectedQrIds(new Set());
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isQrSelectionMode,
    formOpen,
    deletingPrinter,
    qrModalState,
    activeService,
    serviceMenuKey,
  ]);

  function isInteractiveTarget(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        'button, a, input, select, textarea, label, [role="button"], [role="menuitem"]'
      )
    );
  }

  function enterQrSelectionMode() {
    setServiceMenuKey(null);
    setSelectedQrIds(new Set());
    setIsQrSelectionMode(true);
  }

  function exitQrSelectionMode() {
    setIsQrSelectionMode(false);
    setSelectedQrIds(new Set());
  }

  function toggleSelectQr(id: number) {
    setSelectedQrIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedQrIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of filteredPrinters) next.delete(item.id);
      } else {
        for (const item of filteredPrinters) next.add(item.id);
      }
      return next;
    });
  }

  function openSingleQrModal(printer: PrinterApi) {
    setQrModalState({ printers: [printer], fromBatch: false });
  }

  function openBatchQrModal() {
    if (selectedVisiblePrinters.length === 0) return;
    setQrModalState({ printers: selectedVisiblePrinters, fromBatch: true });
  }

  function handleCloseQrModal() {
    const cameFromBatch = qrModalState?.fromBatch ?? false;
    setQrModalState(null);
    if (cameFromBatch) {
      exitQrSelectionMode();
    }
  }

  function handleQrTokenRegenerated(printerId: number, newToken: string) {
    setPrinters((prev) =>
      prev.map((item) => (item.id === printerId ? { ...item, qr_token: newToken } : item))
    );
    setQrModalState((prev) =>
      prev
        ? {
            ...prev,
            printers: prev.printers.map((item) =>
              item.id === printerId ? { ...item, qr_token: newToken } : item
            ),
          }
        : prev
    );
  }

  const selectedCountLabel =
    selectedVisiblePrinters.length === 1
      ? "1 selecionada"
      : `${selectedVisiblePrinters.length} selecionadas`;

  if (isInitialLoading) {
    return <PrintersSkeleton />;
  }

  return (
    <div className={cn("space-y-5", isQrSelectionMode && "pb-32 sm:pb-0")}>
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2.5 flex-1 min-w-0">
          <div className="space-y-1 w-full sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
            <label
              htmlFor="printer-search"
              className="block text-[11px] font-medium text-[var(--text-muted)]"
            >
              Buscar
            </label>
            <AutocompleteInput
              id="printer-search"
              options={globalSearchOptions}
              value={searchTerm}
              onChange={setSearchTerm}
              placeholder="Nome, marca, modelo, IP ou PC..."
              clearable
              maxVisible={8}
              leadingIcon={<Search className="w-4 h-4" aria-hidden="true" />}
            />
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
            <div className="space-y-1 min-w-0 sm:w-36">
              <label
                htmlFor="filter-brand"
                className="block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Marca
              </label>
              <AutocompleteInput
                id="filter-brand"
                options={filterBrandOptions}
                value={brandFilter}
                onChange={setBrandFilter}
                placeholder="Todas"
                clearable
                showCount
                maxVisible={8}
              />
            </div>

            <div className="space-y-1 min-w-0 sm:w-40">
              <label
                htmlFor="filter-model"
                className="block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Modelo
              </label>
              <AutocompleteInput
                id="filter-model"
                options={filterModelOptions}
                value={modelFilter}
                onChange={setModelFilter}
                placeholder="Todos"
                clearable
                showCount
                maxVisible={8}
              />
            </div>

            <div className="space-y-1 min-w-0 sm:min-w-[145px]">
              <label
                htmlFor="filter-department"
                className="block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Departamento
              </label>
              <NativeSelect
                id="filter-department"
                value={departmentFilter}
                onChange={(event) => {
                  setDepartmentFilter(event.target.value);
                  removeQueryParams(["departamento"]);
                }}
              >
                <option value="">Todos</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={String(dept.id)}>
                    {dept.name}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1 min-w-0 sm:min-w-[130px]">
              <label
                htmlFor="filter-status"
                className="block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Status
              </label>
              <NativeSelect
                id="filter-status"
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  if (attentionFilter) {
                    setAttentionFilter(false);
                  }
                  removeQueryParams(["status", "atencao"]);
                }}
              >
                <option value="">Todos</option>
                {statuses.map((st) => (
                  <option key={st.id} value={String(st.id)}>
                    {st.status}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-1 min-w-0 col-span-2 sm:col-span-1 sm:min-w-[145px]">
              <label
                htmlFor="filter-supply"
                className="block text-[11px] font-medium text-[var(--text-muted)]"
              >
                Suprimento
              </label>
              <NativeSelect
                id="filter-supply"
                value={supplyFilter}
                onChange={(event) => setSupplyFilter(event.target.value)}
              >
                <option value="">Todos</option>
                {supplies.map((supply) => (
                  <option key={supply.id} value={String(supply.id)}>
                    {supply.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={pendingFilter}
              onClick={() => setPendingFilter((current) => !current)}
              className={cn(
                "t-press inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                pendingFilter
                  ? "border-transparent bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
                  : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              )}
            >
              <ClipboardCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Com pendência</span>
            </button>

            {(attentionFilter || printerIdParam !== null || hasActiveFilters) && (
              <>
              {printerIdParam !== null && (
                <button
                  type="button"
                  onClick={() => removeQueryParams(["impressora"])}
                  aria-label="Remover filtro de impressora"
                  className="t-press inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--text-primary)] cursor-pointer hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                >
                  <span>Impressora: {filteredPrinterName}</span>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}

              {attentionFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setAttentionFilter(false);
                    removeQueryParams(["atencao"]);
                  }}
                  aria-label="Remover filtro de atenção"
                  className="t-press inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg text-xs font-medium bg-[var(--status-warn-bg)] text-[var(--status-warn)] cursor-pointer hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                >
                  <span>Atenção (Ruim / Crítico)</span>
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}

              {hasActiveFilters && (
                <Button type="button" variant="ghost" onClick={clearAllFilters} className="h-9">
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Limpar filtros</span>
                </Button>
              )}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
          <Button
            type="button"
            variant="secondary"
            onClick={handleRefresh}
            disabled={refreshing}
            aria-busy={refreshing}
            className="flex-1 sm:flex-initial"
          >
            <RefreshCw className={cn("w-4 h-4", refreshing && "animate-spin")} aria-hidden="true" />
            <span>Atualizar</span>
          </Button>

          {canManage && (filteredPrinters.length > 0 || isQrSelectionMode) && (
            <Button
              type="button"
              variant="secondary"
              aria-pressed={isQrSelectionMode}
              onClick={isQrSelectionMode ? exitQrSelectionMode : enterQrSelectionMode}
              className={cn(
                "flex-1 sm:flex-initial",
                isQrSelectionMode &&
                  "border-[var(--accent)] bg-[var(--bg-active)] text-[var(--text-primary)]"
              )}
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span>Etiquetas QR</span>
            </Button>
          )}

          {canManage && (
            <Button
              type="button"
              variant="primary"
              onClick={openCreateModal}
              className="flex-1 sm:flex-initial"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Nova impressora</span>
            </Button>
          )}
        </div>
      </div>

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

      {!isPreviewMode && loadError && (
        <Card>
          <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Não foi possível carregar as impressoras
              </p>
              <p className="text-xs text-[var(--text-secondary)]">{loadError}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadData(!hasLoaded)}
            >
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      )}

      {canManage && isQrSelectionMode && (
        <div
          role="region"
          aria-label="Seleção de etiquetas QR"
          className="hidden sm:flex t-panel-reveal items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-2.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={filteredPrinters.length === 0}
              onClick={toggleSelectAllVisible}
            >
              {allVisibleSelected ? "Limpar seleção" : "Selecionar todas"}
            </Button>
            <span
              aria-live="polite"
              className="text-xs font-medium tabular-nums text-[var(--text-secondary)]"
            >
              {selectedCountLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" variant="secondary" size="sm" onClick={exitQrSelectionMode}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={selectedVisiblePrinters.length === 0}
              onClick={openBatchQrModal}
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="tabular-nums">
                Continuar ({selectedVisiblePrinters.length})
              </span>
            </Button>
          </div>
        </div>
      )}

      {(isPreviewMode || hasLoaded) && (
        <Card>
          <CardContent className="p-0">
            {filteredPrinters.length === 0 ? (
              <EmptyState
                message={
                  hasActiveFilters
                    ? "Nenhuma impressora encontrada para os filtros aplicados."
                    : "Nenhuma impressora cadastrada."
                }
                action={
                  hasActiveFilters ? (
                    <Button type="button" variant="secondary" size="sm" onClick={clearAllFilters}>
                      Limpar filtros
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                  {filteredPrinters.map((printer) => {
                    const info = maintenanceByPrinterId.get(printer.id);
                    const isSelected = isQrSelectionMode && selectedQrIds.has(printer.id);

                    return (
                      <div
                        key={printer.id}
                        onClick={
                          isQrSelectionMode
                            ? (event) => {
                                if (isInteractiveTarget(event.target)) return;
                                toggleSelectQr(printer.id);
                              }
                            : undefined
                        }
                        className={cn(
                          "p-4 space-y-3 transition-colors",
                          isQrSelectionMode && "cursor-pointer",
                          isSelected && "bg-[var(--bg-subtle)]/75"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {canManage && isQrSelectionMode && (
                              <input
                                type="checkbox"
                                checked={selectedQrIds.has(printer.id)}
                                onChange={() => toggleSelectQr(printer.id)}
                                aria-label={`Selecionar ${printer.name} para etiqueta QR`}
                                className="mt-0.5 size-4 shrink-0 rounded border border-[var(--border)] bg-[var(--bg-surface)] accent-[var(--accent)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium text-[var(--text-primary)] leading-[1.3] truncate">
                                {printer.name}
                              </div>
                              <div className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                                {printer.brand} · {printer.model}
                              </div>
                              <div className="mt-1.5">
                                <PrinterConnectionCell printer={printer} />
                              </div>
                              <div className="mt-1">
                                <LastVisitLabel lastCheck={printer.last_check} />
                              </div>
                            </div>
                          </div>

                          <Badge tone={getStatusTone(printer.status_id.name)} dot className="shrink-0">
                            {printer.status_id.name}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--text-muted)]">Departamento</div>
                            <div className="text-[var(--text-secondary)] truncate">
                              {printer.department_id.name}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--text-muted)]">Suprimento</div>
                            <div className="text-[var(--text-secondary)] truncate">
                              {printer.supply_id.name}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--text-muted)]">Próxima recarga</div>
                            <RefillForecastCell
                              printer={printer}
                              fallbackDate={info?.next_refill}
                              fallbackPercentage={info?.refill_percentage}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-[var(--text-muted)]">Próxima limpeza</div>
                            <MaintenanceForecastCell
                              date={info?.next_cleaning}
                              percentage={info?.cleaning_percentage}
                              variant="cleaning"
                            />
                          </div>
                        </div>

                        {canManage && (
                          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
                            {renderServiceDropdown(printer, "mobile")}
                            <div className="flex items-center gap-1 shrink-0">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Gerar QR Code de ${printer.name}`}
                                title="QR Code"
                                onClick={() => openSingleQrModal(printer)}
                              >
                                <QrCode className="w-4 h-4" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Editar impressora ${printer.name}`}
                                title="Editar"
                                onClick={() => openEditModal(printer)}
                              >
                                <Pencil className="w-4 h-4" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Excluir impressora ${printer.name}`}
                                title="Excluir"
                                className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                onClick={() => openDeleteModal(printer)}
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </Button>
                            </div>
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
                        {canManage && isQrSelectionMode && (
                          <th className="py-2.5 pl-5 pr-2 w-9">
                            <input
                              type="checkbox"
                              checked={allVisibleSelected}
                              onChange={toggleSelectAllVisible}
                              aria-label="Selecionar todas as impressoras visíveis para etiqueta QR"
                              className="size-4 rounded border border-[var(--border)] bg-[var(--bg-surface)] accent-[var(--accent)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                            />
                          </th>
                        )}
                        <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                          Impressora
                        </th>
                        <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                          Departamento
                        </th>
                        <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                          Suprimento
                        </th>
                        <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                          Status
                        </th>
                        <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                          Próxima recarga
                        </th>
                        <th className="text-left py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap">
                          Próxima limpeza
                        </th>
                        {canManage && (
                          <th className="text-right py-2.5 px-3 first:pl-5 last:pr-5 font-medium whitespace-nowrap w-36">
                            Ações
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPrinters.map((printer) => {
                        const info = maintenanceByPrinterId.get(printer.id);
                        const isSelected = isQrSelectionMode && selectedQrIds.has(printer.id);

                        return (
                          <tr
                            key={printer.id}
                            onClick={
                              isQrSelectionMode
                                ? (event) => {
                                    if (isInteractiveTarget(event.target)) return;
                                    toggleSelectQr(printer.id);
                                  }
                                : undefined
                            }
                            className={cn(
                              "border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors",
                              isQrSelectionMode && "cursor-pointer",
                              isSelected && "bg-[var(--bg-subtle)]/75"
                            )}
                          >
                            {canManage && isQrSelectionMode && (
                              <td className="py-2.5 pl-5 pr-2 align-middle">
                                <input
                                  type="checkbox"
                                  checked={selectedQrIds.has(printer.id)}
                                  onChange={() => toggleSelectQr(printer.id)}
                                  aria-label={`Selecionar ${printer.name} para etiqueta QR`}
                                  className="size-4 rounded border border-[var(--border)] bg-[var(--bg-surface)] accent-[var(--accent)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                                />
                              </td>
                            )}
                            <td className="py-2.5 px-3 first:pl-5 last:pr-5">
                              <div className="font-medium text-[var(--text-primary)] leading-[1.3]">
                                {printer.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-[3px] text-xs text-[var(--text-muted)]">
                                <span>
                                  {printer.brand} · {printer.model}
                                </span>
                                <PrinterConnectionCell printer={printer} />
                                <LastVisitLabel lastCheck={printer.last_check} />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 first:pl-5 last:pr-5 text-[var(--text-secondary)]">
                              {printer.department_id.name}
                            </td>
                            <td className="py-2.5 px-3 first:pl-5 last:pr-5 text-[var(--text-secondary)]">
                              {printer.supply_id.name}
                            </td>
                            <td className="py-2.5 px-3 first:pl-5 last:pr-5">
                              <Badge tone={getStatusTone(printer.status_id.name)} dot>
                                {printer.status_id.name}
                              </Badge>
                            </td>
                            <td className="py-2.5 px-3 first:pl-5 last:pr-5">
                              <RefillForecastCell
                                printer={printer}
                                fallbackDate={info?.next_refill}
                                fallbackPercentage={info?.refill_percentage}
                              />
                            </td>
                            <td className="py-2.5 px-3 first:pl-5 last:pr-5">
                              <MaintenanceForecastCell
                                date={info?.next_cleaning}
                                percentage={info?.cleaning_percentage}
                                variant="cleaning"
                              />
                            </td>
                            {canManage && (
                              <td className="py-2.5 px-3 first:pl-5 last:pr-5">
                                <div className="flex items-center justify-end gap-1">
                                  {renderServiceDropdown(printer, "desktop")}
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Gerar QR Code de ${printer.name}`}
                                    title="QR Code"
                                    onClick={() => openSingleQrModal(printer)}
                                  >
                                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Editar impressora ${printer.name}`}
                                    title="Editar"
                                    onClick={() => openEditModal(printer)}
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Excluir impressora ${printer.name}`}
                                    title="Excluir"
                                    className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                    onClick={() => openDeleteModal(printer)}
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
      )}

      {formOpen && (
        <PrinterFormModal
          key={editingPrinter?.id ?? "new"}
          printer={editingPrinter}
          departments={departments}
          supplies={supplies}
          statuses={statuses}
          suggestions={suggestions}
          submitting={submitting}
          error={formError}
          onClose={closeFormModal}
          onSubmit={(payload) => void handleFormSubmit(payload)}
        />
      )}

      {canManage && (
        <>
          <RefillServiceModal
            isOpen={activeService?.type === "refill"}
            defaultPrinterId={activeService?.printerId ?? null}
            printers={printers}
            supplies={supplies}
            onClose={() => setActiveService(null)}
            onSuccess={() => {
              setActiveService(null);
              handleRefresh();
            }}
          />
          <TrashServiceModal
            isOpen={activeService?.type === "trash"}
            defaultPrinterId={activeService?.printerId ?? null}
            printers={printers}
            onClose={() => setActiveService(null)}
            onSuccess={() => {
              setActiveService(null);
              handleRefresh();
            }}
          />
          <MaintenanceServiceModal
            isOpen={activeService?.type === "maintenance"}
            defaultPrinterId={activeService?.printerId ?? null}
            printers={printers}
            onClose={() => setActiveService(null)}
            onSuccess={() => {
              setActiveService(null);
              handleRefresh();
            }}
          />
          <VisitServiceModal
            isOpen={activeService?.type === "visit"}
            defaultPrinterId={activeService?.printerId ?? null}
            printers={printers}
            onClose={() => setActiveService(null)}
            onSuccess={() => {
              setActiveService(null);
              handleVisitSaved();
            }}
          />
        </>
      )}

      {deletingPrinter && (
        <DeletePrinterModal
          printer={deletingPrinter}
          deleting={deleting}
          error={deleteError}
          onClose={closeDeleteModal}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}

      {canManage && isQrSelectionMode && (
        <div
          role="region"
          aria-label="Seleção de etiquetas QR"
          className="sm:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-sm px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-popover)] space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              aria-live="polite"
              className="text-xs font-medium tabular-nums text-[var(--text-primary)]"
            >
              {selectedCountLabel}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={filteredPrinters.length === 0}
              onClick={toggleSelectAllVisible}
              className="h-8 px-2"
            >
              {allVisibleSelected ? "Limpar seleção" : "Selecionar todas"}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={exitQrSelectionMode}
              className="min-h-10"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={selectedVisiblePrinters.length === 0}
              onClick={openBatchQrModal}
              className="min-h-10"
            >
              <QrCode className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">
                Continuar ({selectedVisiblePrinters.length})
              </span>
            </Button>
          </div>
        </div>
      )}

      {qrModalState && (
        <QrLabelModal
          printers={qrModalState.printers}
          onClose={handleCloseQrModal}
          onTokenRegenerated={handleQrTokenRegenerated}
        />
      )}
    </div>
  );
}
