import type {
  Printer,
  PrinterApi,
  PrinterMaintenanceInfoItem,
  Recarga,
  Manutencao,
  Alerta,
  PrinterStatus,
  Department,
  SupplyType,
  Supply,
  StatusItem,
  RefillHistory,
  RefillHistoryPayload,
  MaintenanceHistory,
  MaintenanceHistoryPayload,
  PrinterTrashHistory,
  PrinterTrashHistoryPayload,
  AlertHistory,
  DashboardPendingVisit,
  DashboardRefillWarning,
  ForecastSource,
  PrinterVisit,
  PrinterVisitCreatePayload,
  PrinterVisitFilters,
  PrinterVisitListResponse,
  PrinterVisitUpdatePayload,
  PrinterQrTokenResponse,
  PublicPrinterInfo,
  PublicPrinterRequestPayload,
  PublicPrinterRequestResponse,
} from "../types";
import { ApiError } from "../services/api";
import { addDaysSkippingWeekend, toIsoDate, todayIso } from "../lib/visits";

function daysFromNowIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toIsoDate(date);
}

export const initialPrinters: Printer[] = [
  {
    id: 1,
    nome: "Impressora RH-01",
    local: "RH - 2º andar",
    status: "excelente",
    insumo: "Tinta Preta",
    nivel: 100,
    modelo: "HP LaserJet M404",
    setor: "RH",
    previsao: "30 dias",
    ultimaRecarga: "18/06/2026",
    ultimaManutencao: "05/06/2026",
    ultimaVerificacao: "18/06/2026",
  },
  {
    id: 2,
    nome: "Impressora Financeiro",
    local: "Financeiro - 1º andar",
    status: "excelente",
    insumo: "Toner",
    nivel: 91,
    modelo: "Brother HL-L2350DW",
    setor: "Financeiro",
    previsao: "27 dias",
    ultimaRecarga: "17/06/2026",
    ultimaManutencao: "02/06/2026",
    ultimaVerificacao: "17/06/2026",
  },
  {
    id: 3,
    nome: "Impressora Recepção",
    local: "Recepção",
    status: "excelente",
    insumo: "Tinta Colorida",
    nivel: 79,
    modelo: "Epson L3250",
    setor: "Recepção",
    previsao: "22 dias",
    ultimaRecarga: "15/06/2026",
    ultimaManutencao: "28/05/2026",
    ultimaVerificacao: "15/06/2026",
  },
  {
    id: 4,
    nome: "Impressora TI",
    local: "TI - 3º andar",
    status: "bom",
    insumo: "Toner",
    nivel: 50,
    modelo: "HP LaserJet M404",
    setor: "Compras",
    previsao: "20 dias",
    ultimaRecarga: "12/06/2026",
    ultimaManutencao: "05/06/2026",
    ultimaVerificacao: "12/06/2026",
  },
  {
    id: 5,
    nome: "Impressora Marketing",
    local: "Marketing",
    status: "bom",
    insumo: "Tinta Colorida",
    nivel: 48,
    modelo: "Epson L3250",
    setor: "Marketing",
    previsao: "18 dias",
    ultimaRecarga: "10/06/2026",
    ultimaManutencao: "30/05/2026",
    ultimaVerificacao: "10/06/2026",
  },
  {
    id: 6,
    nome: "Impressora Almoxarifado",
    local: "Almoxarifado",
    status: "ruim",
    insumo: "Tinta Preta",
    nivel: 15,
    modelo: "Brother HL-L2350DW",
    setor: "Compras",
    previsao: "10 dias",
    ultimaRecarga: "01/06/2026",
    ultimaManutencao: "15/05/2026",
    ultimaVerificacao: "14/06/2026",
  },
  {
    id: 7,
    nome: "Impressora Diretoria",
    local: "Diretoria",
    status: "ruim",
    insumo: "Toner",
    nivel: 18,
    modelo: "HP LaserJet M404",
    setor: "Diretoria",
    previsao: "10 dias",
    ultimaRecarga: "29/05/2026",
    ultimaManutencao: "10/05/2026",
    ultimaVerificacao: "14/06/2026",
  },
  {
    id: 8,
    nome: "Impressora Jurídico",
    local: "Jurídico",
    status: "critico",
    insumo: "Tinta Colorida",
    nivel: 5,
    modelo: "Epson L3250",
    setor: "Compras",
    previsao: "3 dias",
    ultimaRecarga: "20/05/2026",
    ultimaManutencao: "01/05/2026",
    ultimaVerificacao: "19/06/2026",
  },
];

export const initialRecargas: Recarga[] = [
  { id: 1, nome: "Impressora RH-01", data: "18/06/2026", tipo: "Tinta", insumo: "Preta" },
  { id: 2, nome: "Impressora Financeiro", data: "17/06/2026", tipo: "Toner", insumo: "Preto" },
  { id: 3, nome: "Impressora Recepção", data: "15/06/2026", tipo: "Tinta", insumo: "Colorida" },
  { id: 4, nome: "Impressora TI", data: "12/06/2026", tipo: "Toner", insumo: "Preto" },
  { id: 5, nome: "Impressora Marketing", data: "10/06/2026", tipo: "Tinta", insumo: "Colorida" },
];

export const initialManutencoes: Manutencao[] = [
  { id: 1, nome: "Impressora Almoxarifado", tipo: "Preventiva", data: "20/06/2026", tecnico: "Carlos Souza", status: "Agendada" },
  { id: 2, nome: "Impressora Diretoria", tipo: "Corretiva", data: "19/06/2026", tecnico: "Ana Paula", status: "Em andamento" },
  { id: 3, nome: "Impressora Jurídico", tipo: "Corretiva", data: "16/06/2026", tecnico: "Carlos Souza", status: "Concluída" },
  { id: 4, nome: "Impressora TI", tipo: "Preventiva", data: "05/06/2026", tecnico: "Ana Paula", status: "Concluída" },
];

export const initialAlertas: Alerta[] = [
  { tipo: "critico", texto: "Impressora Jurídico com nível de insumo abaixo de 20%.", tempo: "há 2 horas" },
  { tipo: "ruim", texto: "Impressora Diretoria precisa de manutenção corretiva.", tempo: "há 5 horas" },
  { tipo: "ruim", texto: "Impressora Almoxarifado com nível de tinta baixo.", tempo: "há 1 dia" },
  { tipo: "bom", texto: "Recarga registrada na Impressora Marketing.", tempo: "há 2 dias" },
  { tipo: "excelente", texto: "Manutenção preventiva concluída na Impressora TI.", tempo: "há 3 dias" },
];

export const initialDepartments: Department[] = [
  { id: 1, name: "RH", description: "Recursos Humanos — 2º andar" },
  { id: 2, name: "Financeiro", description: "Controladoria e contas a pagar" },
  { id: 3, name: "TI", description: "Infraestrutura e suporte técnico" },
  { id: 4, name: "Recepção", description: "Atendimento e triagem" },
  { id: 5, name: "Jurídico", description: null },
];

export const initialSupplyTypes: SupplyType[] = [
  { id: 1, name: "Toner" },
  { id: 2, name: "Tinta" },
  { id: 3, name: "Cilindro" },
];

export const initialSupplies: Supply[] = [
  { id: 1, supply_type_id: 1, name: "CF258A Preto", brand: "HP", description: "Rendimento aproximado de 3.000 páginas" },
  { id: 2, supply_type_id: 1, name: "TN-2370 Preto", brand: "Brother", description: "Alto rendimento para linha HL-L2350DW" },
  { id: 3, supply_type_id: 2, name: "T544 Preto", brand: "Epson", description: "Garrafa de tinta 65 ml EcoTank" },
  { id: 4, supply_type_id: 2, name: "T544 Colorido (CMY)", brand: "Epson", description: "Kit ciano, magenta e amarelo" },
  { id: 5, supply_type_id: 3, name: "DR-2340", brand: "Brother", description: null },
];

export const initialStatuses: StatusItem[] = [
  { id: 1, status: "Excelente", description: "Operando em condições ideais" },
  { id: 2, status: "Bom", description: "Operação normal" },
  { id: 3, status: "Ruim", description: "Requer atenção ou reposição em breve" },
  { id: 4, status: "Crítico", description: "Parada ou em nível crítico" },
  { id: 5, status: "Em manutenção", description: "Equipamento em intervenção técnica" },
];

export const initialPrintersApi: PrinterApi[] = [
  {
    id: 1,
    supply_id: { id: 1, name: "CF258A Preto" },
    status_id: { id: 1, name: "Excelente" },
    department_id: { id: 1, name: "RH" },
    name: "Impressora RH-01",
    brand: "HP",
    model: "LaserJet M404dn",
    connection_type: "network",
    ip: "10.0.10.21",
    host_name: null,
    description: "Corredor principal do 2º andar",
    forecast: null,
    last_refill: "2026-06-18",
    last_maintenance: "2026-06-05",
    last_check: "2026-06-18",
    qr_token: "qr-rh-01",
  },
  {
    id: 2,
    supply_id: { id: 2, name: "TN-2370 Preto" },
    status_id: { id: 2, name: "Bom" },
    department_id: { id: 2, name: "Financeiro" },
    name: "Impressora Financeiro",
    brand: "Brother",
    model: "HL-L2350DW",
    connection_type: "shared",
    ip: null,
    host_name: "PC-FINANCEIRO",
    description: "Sala de controladoria",
    forecast: null,
    last_refill: "2026-06-15",
    last_maintenance: "2026-06-01",
    last_check: "2026-06-17",
    qr_token: "qr-fin-02",
  },
  {
    id: 3,
    supply_id: { id: 3, name: "T544 Preto" },
    status_id: { id: 3, name: "Ruim" },
    department_id: { id: 3, name: "TI" },
    name: "Impressora TI-Lab",
    brand: "Epson",
    model: "EcoTank L3250",
    connection_type: "network",
    ip: "10.0.20.15",
    host_name: null,
    description: "Bancada de suporte",
    forecast: daysFromNowIso(2),
    last_refill: "2026-06-01",
    last_maintenance: "2026-05-18",
    last_check: "2026-06-16",
    qr_token: "qr-ti-03",
  },
  {
    id: 4,
    supply_id: { id: 4, name: "T544 Colorido (CMY)" },
    status_id: { id: 4, name: "Crítico" },
    department_id: { id: 4, name: "Recepção" },
    name: "Impressora Recepção",
    brand: "Epson",
    model: "EcoTank L3250",
    connection_type: "local",
    ip: null,
    host_name: "PC-RECEPCAO-01",
    description: "Balcão de atendimento",
    forecast: daysFromNowIso(6),
    last_refill: "2026-05-20",
    last_maintenance: "2026-05-02",
    last_check: "2026-06-19",
    qr_token: "qr-rec-04",
  },
  {
    id: 5,
    supply_id: { id: 1, name: "CF258A Preto" },
    status_id: { id: 2, name: "Bom" },
    department_id: { id: 5, name: "Jurídico" },
    name: "Impressora Jurídico-02",
    brand: "HP",
    model: "LaserJet Pro M404",
    connection_type: "shared",
    ip: "10.0.40.18",
    host_name: "PC-JURIDICO-02",
    description: null,
    forecast: daysFromNowIso(4),
    last_refill: null,
    last_maintenance: null,
    last_check: null,
    qr_token: "qr-jur-05",
  },
];

export const initialMaintenanceInfo: PrinterMaintenanceInfoItem[] = [
  {
    id: 1,
    printer_id: 1,
    department_id: { id: 1, name: "RH" },
    last_update: "2026-06-18",
    next_refill: daysFromNowIso(9),
    next_cleaning: "2026-08-05",
    refill_percentage: 86,
    cleaning_percentage: 12,
  },
  {
    id: 2,
    printer_id: 2,
    department_id: { id: 2, name: "Financeiro" },
    last_update: "2026-06-17",
    next_refill: daysFromNowIso(3),
    next_cleaning: "2026-07-25",
    refill_percentage: 64,
    cleaning_percentage: 48,
  },
  {
    id: 3,
    printer_id: 3,
    department_id: { id: 3, name: "TI" },
    last_update: "2026-06-16",
    next_refill: "2026-06-28",
    next_cleaning: "2026-07-04",
    refill_percentage: 24,
    cleaning_percentage: 92,
  },
  {
    id: 4,
    printer_id: 4,
    department_id: { id: 4, name: "Recepção" },
    last_update: "2026-06-19",
    next_refill: "2026-06-22",
    next_cleaning: null,
    refill_percentage: 8,
    cleaning_percentage: 0,
  },
];

export const initialRefillHistory: RefillHistory[] = [
  {
    id: 1,
    printer_id: 1,
    date: daysAgoIso(1),
    event_type: "Recarga",
    supply_id: 1,
    description: "Substituição de toner preto padrão",
  },
  {
    id: 2,
    printer_id: 2,
    date: daysAgoIso(4),
    event_type: "Troca de suprimento",
    supply_id: 2,
    description: "Toner de alto rendimento instalado",
  },
  {
    id: 3,
    printer_id: 3,
    date: daysAgoIso(12),
    event_type: "Recarga",
    supply_id: 3,
    description: "Reposição de garrafa de tinta preta",
  },
  {
    id: 4,
    printer_id: 4,
    date: daysAgoIso(24),
    event_type: "Recarga",
    supply_id: 4,
    description: "Kit colorido CMY recarregado",
  },
  {
    id: 5,
    printer_id: 5,
    date: daysAgoIso(45),
    event_type: "Troca de suprimento",
    supply_id: 1,
    description: null,
  },
];

export const initialMaintenanceHistory: MaintenanceHistory[] = [
  {
    id: 1,
    printer_id: 3,
    date: daysAgoIso(2),
    event_type: "Corretiva",
    description: "Desobstrução do rolete de tração de papel",
  },
  {
    id: 2,
    printer_id: 1,
    date: daysAgoIso(6),
    event_type: "Preventiva",
    description: "Limpeza interna e calibração de cabeçote",
  },
  {
    id: 3,
    printer_id: 4,
    date: daysAgoIso(18),
    event_type: "Troca de peça",
    description: "Substituição do kit fusor",
  },
  {
    id: 4,
    printer_id: 2,
    date: daysAgoIso(52),
    event_type: "Preventiva",
    description: null,
  },
];

export const initialTrashHistory: PrinterTrashHistory[] = [
  {
    id: 1,
    printer_id: 3,
    date: daysAgoIso(1),
    description: "Esvaziamento da caixa de manutenção (almofada de tinta)",
  },
  {
    id: 2,
    printer_id: 4,
    date: daysAgoIso(9),
    description: "Limpeza completa do reservatório de resíduos",
  },
  {
    id: 3,
    printer_id: 1,
    date: daysAgoIso(34),
    description: null,
  },
];

export const initialAlertHistory: AlertHistory[] = [
  {
    id: 1,
    printer_id: 3,
    date: daysAgoIso(0),
    alert_type: "limpeza_urgente",
    description: "Caixa de resíduos acima de 90% da capacidade estimada.",
  },
  {
    id: 2,
    printer_id: 4,
    date: daysAgoIso(2),
    alert_type: "critico",
    description: "Nível de tinta colorida abaixo de 10%.",
  },
  {
    id: 3,
    printer_id: 2,
    date: daysAgoIso(8),
    alert_type: "alerta",
    description: "Previsão de recarga próxima nos próximos 7 dias.",
  },
  {
    id: 4,
    printer_id: 1,
    date: daysAgoIso(19),
    alert_type: "info",
    description: "Manutenção preventiva registrada sem pendências.",
  },
  {
    id: 5,
    printer_id: 5,
    date: daysAgoIso(48),
    alert_type: "alerta",
    description: null,
  },
];

export const statusLabel: Record<PrinterStatus, string> = {
  excelente: "Excelente",
  bom: "Bom",
  ruim: "Ruim",
  critico: "Crítico",
};

export const statusColors: Record<PrinterStatus, { bg: string; text: string; dot: string; border: string }> = {
  excelente: {
    bg: "bg-[var(--status-ok-bg)]",
    text: "text-[var(--status-ok)]",
    dot: "bg-[var(--status-ok)]",
    border: "border-[var(--status-ok)]",
  },
  bom: {
    bg: "bg-[var(--status-info-bg)]",
    text: "text-[var(--status-info)]",
    dot: "bg-[var(--status-info)]",
    border: "border-[var(--status-info)]",
  },
  ruim: {
    bg: "bg-[var(--status-warn-bg)]",
    text: "text-[var(--status-warn)]",
    dot: "bg-[var(--status-warn)]",
    border: "border-[var(--status-warn)]",
  },
  critico: {
    bg: "bg-[var(--status-danger-bg)]",
    text: "text-[var(--status-danger)]",
    dot: "bg-[var(--status-danger)]",
    border: "border-[var(--status-danger)]",
  },
};

const PREVIEW_REFILL_COUNTS: Record<number, number> = { 1: 5, 2: 4, 3: 2, 4: 1 };
const PREVIEW_RELIABLE_REFILL_MIN_COUNT = 3;
const PREVIEW_REFILL_WARNING_BUSINESS_DAYS = 3;
const PREVIEW_DASHBOARD_LIMIT = 6;

export const initialPrinterVisits: PrinterVisit[] = [
  {
    id: 1,
    printer_id: 2,
    user_id: null,
    visit_date: daysAgoIso(5),
    supply_level: "low",
    planned_action: "recheck",
    next_action_date: daysFromNowIso(-2),
    notes: "Toner com nível baixo; conferir novamente antes do fechamento do mês.",
    resolved_at: null,
    resolved_reason: null,
    alerted_at: null,
    created_at: `${daysAgoIso(5)}T13:20:00`,
  },
  {
    id: 2,
    printer_id: 3,
    user_id: null,
    visit_date: todayIso(),
    supply_level: "critical_running",
    planned_action: "refill",
    next_action_date: addDaysSkippingWeekend(todayIso(), 1),
    notes: "Acabou, mas ainda imprime. Trocar na próxima visita.",
    resolved_at: null,
    resolved_reason: null,
    alerted_at: null,
    created_at: `${todayIso()}T09:05:00`,
  },
  {
    id: 3,
    printer_id: 4,
    user_id: null,
    visit_date: daysAgoIso(1),
    supply_level: "low",
    planned_action: "recheck",
    next_action_date: addDaysSkippingWeekend(todayIso(), 3),
    notes: null,
    resolved_at: null,
    resolved_reason: null,
    alerted_at: null,
    created_at: `${daysAgoIso(1)}T15:40:00`,
  },
  {
    id: 4,
    printer_id: 1,
    user_id: null,
    visit_date: daysAgoIso(12),
    supply_level: "empty",
    planned_action: "refill",
    next_action_date: daysAgoIso(8),
    notes: null,
    resolved_at: `${daysAgoIso(9)}T10:12:00`,
    resolved_reason: "refill",
    alerted_at: `${daysAgoIso(8)}T02:10:00`,
    created_at: `${daysAgoIso(12)}T11:00:00`,
  },
];

function isOpenVisit(visit: PrinterVisit): boolean {
  return visit.planned_action !== "none" && visit.resolved_at === null;
}

function findPreviewPrinter(printerId: number): PrinterApi | undefined {
  return initialPrintersApi.find((item) => item.id === printerId);
}

function findPreviewVisit(id: number): PrinterVisit {
  const visit = initialPrinterVisits.find((item) => item.id === id);
  if (!visit) throw new ApiError(404, "Visit not found");
  return visit;
}

function resolvePreviewForecast(
  printer: PrinterApi,
  openVisit: PrinterVisit | undefined
): { date: string | null; source: ForecastSource | null; reliable: boolean } {
  const reliable = (PREVIEW_REFILL_COUNTS[printer.id] ?? 0) >= PREVIEW_RELIABLE_REFILL_MIN_COUNT;
  const systemNext =
    initialMaintenanceInfo.find((item) => item.printer_id === printer.id)?.next_refill ?? null;
  if (openVisit?.planned_action === "refill" && openVisit.next_action_date) {
    return { date: openVisit.next_action_date, source: "visit", reliable };
  }
  if (reliable && systemNext) return { date: systemNext, source: "system", reliable };
  if (printer.forecast) return { date: printer.forecast, source: "manual", reliable };
  return { date: null, source: null, reliable };
}

function syncPreviewPrinter(printer: PrinterApi, recalcLastCheck: boolean): void {
  const printerVisits = initialPrinterVisits.filter((item) => item.printer_id === printer.id);
  const openVisit = printerVisits.find(isOpenVisit);
  const forecast = resolvePreviewForecast(printer, openVisit);

  printer.pending_visit =
    openVisit && openVisit.next_action_date
      ? {
          id: openVisit.id,
          visit_date: openVisit.visit_date,
          supply_level: openVisit.supply_level,
          planned_action: openVisit.planned_action,
          next_action_date: openVisit.next_action_date,
        }
      : null;
  printer.effective_next_refill = forecast.date;
  printer.forecast_source = forecast.source;
  printer.is_forecast_reliable = forecast.reliable;

  if (recalcLastCheck) {
    printer.last_check = printerVisits.map((item) => item.visit_date).sort().at(-1) ?? null;
  }
}

for (const printer of initialPrintersApi) {
  syncPreviewPrinter(printer, false);
}

function validatePreviewVisitPlan(
  plannedAction: string,
  visitDate: string,
  nextActionDate: string | null
): void {
  if (plannedAction === "none" && nextActionDate !== null) {
    throw new ApiError(422, "next_action_date deve ser vazio quando não há ação planejada.");
  }
  if (plannedAction !== "none" && (nextActionDate === null || nextActionDate < visitDate)) {
    throw new ApiError(422, "next_action_date deve ser igual ou posterior à data da visita.");
  }
}

export function listPreviewVisits(filters?: PrinterVisitFilters): PrinterVisitListResponse {
  const filtered = initialPrinterVisits.filter(
    (item) =>
      (filters?.printer_id === undefined || item.printer_id === filters.printer_id) &&
      (!filters?.only_open || isOpenVisit(item)) &&
      (!filters?.due_until || (item.next_action_date ?? "") <= filters.due_until) &&
      (!filters?.time_start || item.visit_date >= filters.time_start) &&
      (!filters?.time_end || item.visit_date <= filters.time_end)
  );
  const direction = filters?.order_by === "asc" ? 1 : -1;
  filtered.sort((a, b) =>
    filters?.only_open
      ? (a.next_action_date ?? "").localeCompare(b.next_action_date ?? "") || a.id - b.id
      : direction * (a.visit_date.localeCompare(b.visit_date) || a.id - b.id)
  );
  const offset = filters?.offset ?? 0;
  const limit = filters?.limit ?? 100;
  return {
    total: filtered.length,
    visits: filtered.slice(offset, offset + limit).map((item) => ({ ...item })),
  };
}

export function createPreviewVisit(payload: PrinterVisitCreatePayload): PrinterVisit {
  const printer = findPreviewPrinter(payload.printer_id);
  if (!printer) throw new ApiError(404, "Printer not found");
  validatePreviewVisitPlan(payload.planned_action, payload.visit_date, payload.next_action_date);

  const resolvedAt = new Date().toISOString();
  for (const visit of initialPrinterVisits) {
    if (visit.printer_id === printer.id && isOpenVisit(visit)) {
      visit.resolved_at = resolvedAt;
      visit.resolved_reason = "new_visit";
    }
  }

  const created: PrinterVisit = {
    id: Math.max(0, ...initialPrinterVisits.map((item) => item.id)) + 1,
    printer_id: printer.id,
    user_id: null,
    visit_date: payload.visit_date,
    supply_level: payload.supply_level,
    planned_action: payload.planned_action,
    next_action_date: payload.next_action_date,
    notes: payload.notes,
    resolved_at: null,
    resolved_reason: null,
    alerted_at: null,
    created_at: resolvedAt,
  };
  initialPrinterVisits.push(created);

  if (payload.estimated_refill_date) printer.forecast = payload.estimated_refill_date;
  syncPreviewPrinter(printer, true);
  return { ...created };
}

export function updatePreviewVisit(id: number, payload: PrinterVisitUpdatePayload): PrinterVisit {
  const visit = findPreviewVisit(id);
  const plannedAction = payload.planned_action ?? visit.planned_action;
  const visitDate = payload.visit_date ?? visit.visit_date;
  const nextActionDate =
    plannedAction === "none"
      ? null
      : "next_action_date" in payload
        ? (payload.next_action_date ?? null)
        : visit.next_action_date;
  validatePreviewVisitPlan(plannedAction, visitDate, nextActionDate);

  visit.visit_date = visitDate;
  visit.supply_level = payload.supply_level ?? visit.supply_level;
  visit.planned_action = plannedAction;
  visit.next_action_date = nextActionDate;
  if ("notes" in payload) visit.notes = payload.notes ?? null;

  const printer = findPreviewPrinter(visit.printer_id);
  if (printer) syncPreviewPrinter(printer, true);
  return { ...visit };
}

export function resolvePreviewVisit(id: number): PrinterVisit {
  const visit = findPreviewVisit(id);
  if (visit.planned_action === "none") {
    throw new ApiError(400, "Visit without planned action cannot be resolved");
  }
  if (visit.resolved_at === null) {
    visit.resolved_at = new Date().toISOString();
    visit.resolved_reason = "manual";
    const printer = findPreviewPrinter(visit.printer_id);
    if (printer) syncPreviewPrinter(printer, false);
  }
  return { ...visit };
}

export function deletePreviewVisit(id: number): void {
  const visit = findPreviewVisit(id);
  initialPrinterVisits.splice(initialPrinterVisits.indexOf(visit), 1);
  const printer = findPreviewPrinter(visit.printer_id);
  if (printer) syncPreviewPrinter(printer, true);
}

export function upsertPreviewPrinter(record: PrinterApi): PrinterApi {
  const index = initialPrintersApi.findIndex((item) => item.id === record.id);
  const existingToken = index >= 0 ? initialPrintersApi[index]?.qr_token : undefined;
  const qrToken = record.qr_token?.trim() || existingToken || generatePreviewQrToken(record.id);
  const target: PrinterApi = { ...record, qr_token: qrToken };
  if (index >= 0) {
    initialPrintersApi[index] = target;
  } else {
    initialPrintersApi.push(target);
  }
  syncPreviewPrinter(target, false);
  return { ...target };
}

function addPreviewBusinessDays(startIso: string, businessDays: number): string {
  const date = new Date(`${startIso}T00:00:00`);
  let remaining = businessDays;
  while (remaining > 0) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() !== 0 && date.getDay() !== 6) remaining -= 1;
  }
  return toIsoDate(date);
}

export function getPreviewDashboardVisitData(): {
  upcoming_visits: DashboardPendingVisit[];
  overdue_visits_count: number;
  upcoming_refill_warnings: DashboardRefillWarning[];
} {
  const today = todayIso();
  const open = initialPrinterVisits
    .filter(isOpenVisit)
    .sort((a, b) => (a.next_action_date ?? "").localeCompare(b.next_action_date ?? "") || a.id - b.id);
  const openPrinterIds = new Set(open.map((item) => item.printer_id));
  const cutoff = addPreviewBusinessDays(today, PREVIEW_REFILL_WARNING_BUSINESS_DAYS);

  const upcomingVisits = open.slice(0, PREVIEW_DASHBOARD_LIMIT).flatMap((visit) => {
    const printer = findPreviewPrinter(visit.printer_id);
    if (!printer || !visit.next_action_date) return [];
    return [
      {
        id: visit.id,
        printer_id: printer.id,
        printer_name: printer.name,
        department_name: printer.department_id.name,
        visit_date: visit.visit_date,
        supply_level: visit.supply_level,
        planned_action: visit.planned_action,
        next_action_date: visit.next_action_date,
      },
    ];
  });

  const warnings = initialPrintersApi
    .filter((printer) => !openPrinterIds.has(printer.id))
    .flatMap((printer) => {
      const { date, source } = resolvePreviewForecast(printer, undefined);
      if (!date || date > cutoff || (source !== "system" && source !== "manual")) return [];
      return [
        {
          printer_id: printer.id,
          printer_name: printer.name,
          department_name: printer.department_id.name,
          estimated_date: date,
          forecast_source: source,
        },
      ];
    })
    .sort((a, b) => a.estimated_date.localeCompare(b.estimated_date) || a.printer_id - b.printer_id)
    .slice(0, PREVIEW_DASHBOARD_LIMIT);

  return {
    upcoming_visits: upcomingVisits,
    overdue_visits_count: open.filter((item) => (item.next_action_date ?? "") < today).length,
    upcoming_refill_warnings: warnings,
  };
}

const PREVIEW_REQUEST_COOLDOWN_MS = 900_000;
const previewRequestCooldowns = new Map<string, number>();

function generatePreviewQrToken(printerId: number, currentToken?: string): string {
  const existing = new Set(initialPrintersApi.map((item) => item.qr_token).filter(Boolean));
  let candidate = "";
  do {
    const suffix = Math.random().toString(36).slice(2, 8);
    candidate = `qr-${printerId}-${suffix}`;
  } while (candidate === currentToken || existing.has(candidate));
  return candidate;
}

export function getPreviewPublicPrinterInfo(qrToken: string): PublicPrinterInfo {
  const printer = initialPrintersApi.find((item) => item.qr_token === qrToken);
  if (!printer) throw new ApiError(404, "Printer not found");
  return {
    name: printer.name,
    brand: printer.brand,
    model: printer.model,
    department_name: printer.department_id.name,
    status_name: printer.status_id.name,
    last_refill: printer.last_refill,
    last_maintenance: printer.last_maintenance,
    last_check: printer.last_check,
  };
}

export function createPreviewPublicPrinterRequest(
  qrToken: string,
  payload: PublicPrinterRequestPayload
): PublicPrinterRequestResponse {
  const printer = initialPrintersApi.find((item) => item.qr_token === qrToken);
  if (!printer) throw new ApiError(404, "Printer not found");

  const requesterName = payload.requester_name.trim();
  if (requesterName.length < 2 || requesterName.length > 100) {
    throw new ApiError(422, "Informe seu nome (mínimo 2 caracteres).");
  }

  const notes = payload.notes?.trim() || null;
  if (notes && notes.length > 500) {
    throw new ApiError(422, "Observação deve ter no máximo 500 caracteres.");
  }

  const cooldownKey = `${printer.id}:${payload.request_type}`;
  const now = Date.now();
  const lastRequestAt = previewRequestCooldowns.get(cooldownKey);
  if (lastRequestAt !== undefined && now - lastRequestAt < PREVIEW_REQUEST_COOLDOWN_MS) {
    throw new ApiError(
      429,
      "Já existe uma solicitação recente deste tipo para esta impressora. Aguarde alguns minutos."
    );
  }

  const alertType =
    payload.request_type === "recarga" ? "solicitacao_recarga" : "solicitacao_manutencao";
  const label = payload.request_type === "recarga" ? "recarga" : "manutenção";
  const message = `Solicitação de ${label} via QR Code por ${requesterName}${notes ? `: ${notes}` : ""}`;
  const date = todayIso();

  initialAlertHistory.unshift({
    id: Math.max(0, ...initialAlertHistory.map((item) => item.id)) + 1,
    printer_id: printer.id,
    date,
    alert_type: alertType,
    description: message,
  });
  previewRequestCooldowns.set(cooldownKey, now);

  return {
    alert_type: alertType,
    printer_name: printer.name,
    requester_name: requesterName,
    date,
    message,
  };
}

export function getPreviewPrinterByQrToken(qrToken: string): PrinterApi {
  const printer = initialPrintersApi.find((item) => item.qr_token === qrToken);
  if (!printer) throw new ApiError(404, "printer not found");
  return { ...printer };
}

export function regeneratePreviewPrinterQrToken(printerId: number): PrinterQrTokenResponse {
  const printer = findPreviewPrinter(printerId);
  if (!printer) throw new ApiError(404, "printer not found");
  const nextToken = generatePreviewQrToken(printer.id, printer.qr_token);
  printer.qr_token = nextToken;
  return { id: printer.id, qr_token: nextToken };
}

export function createPreviewRefillHistory(payload: RefillHistoryPayload): RefillHistory {
  const printer = findPreviewPrinter(payload.printer_id);
  if (!printer) throw new ApiError(404, "Printer not found");
  const created: RefillHistory = {
    id: Math.max(0, ...initialRefillHistory.map((item) => item.id)) + 1,
    ...payload,
  };
  initialRefillHistory.unshift(created);
  if (!printer.last_refill || payload.date >= printer.last_refill) {
    printer.last_refill = payload.date;
  }
  return { ...created };
}

export function createPreviewMaintenanceHistory(
  payload: MaintenanceHistoryPayload
): MaintenanceHistory {
  const printer = findPreviewPrinter(payload.printer_id);
  if (!printer) throw new ApiError(404, "Printer not found");
  const created: MaintenanceHistory = {
    id: Math.max(0, ...initialMaintenanceHistory.map((item) => item.id)) + 1,
    ...payload,
  };
  initialMaintenanceHistory.unshift(created);
  if (!printer.last_maintenance || payload.date >= printer.last_maintenance) {
    printer.last_maintenance = payload.date;
  }
  return { ...created };
}

export function createPreviewTrashHistory(
  payload: PrinterTrashHistoryPayload
): PrinterTrashHistory {
  const printer = findPreviewPrinter(payload.printer_id);
  if (!printer) throw new ApiError(404, "Printer not found");
  const created: PrinterTrashHistory = {
    id: Math.max(0, ...initialTrashHistory.map((item) => item.id)) + 1,
    ...payload,
  };
  initialTrashHistory.unshift(created);
  return { ...created };
}
