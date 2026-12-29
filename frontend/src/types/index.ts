export type PrinterStatus = "excelente" | "bom" | "ruim" | "critico";

export interface Printer {
  id: number;
  nome: string;
  local: string;
  status: PrinterStatus;
  insumo: string;
  nivel: number;
  modelo: string;
  setor: string;
  previsao: string;
  ultimaRecarga: string;
  ultimaManutencao: string;
  ultimaVerificacao: string;
}

export interface Recarga {
  id: number;
  nome: string;
  data: string;
  tipo: string;
  insumo: string;
}

export interface Manutencao {
  id: number;
  nome: string;
  tipo: "Preventiva" | "Corretiva" | string;
  data: string;
  tecnico: string;
  status: "Agendada" | "Em andamento" | "Concluída" | string;
}

export interface Alerta {
  tipo: PrinterStatus;
  texto: string;
  tempo: string;
}

export type PageKey =
  | "dashboard"
  | "impressoras"
  | "servicos"
  | "alertas"
  | "departamentos"
  | "suprimentos"
  | "relatorios"
  | "configuracoes";

export type UserRole = "admin" | "member" | "guest";

export interface AuthUser {
  id: number;
  login: string;
  name: string;
  role: UserRole;
  first_access: boolean;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string | null;
  token_type: string;
}

export interface UserMeResponse {
  id: number;
  login: string;
  name: string;
  role?: UserRole;
  first_access?: boolean;
}

export interface DashboardStatusCount {
  status_id: number;
  status: string;
  count: number;
}

export interface DashboardRecentRefill {
  id: number;
  printer_id: number;
  printer_name: string;
  date: string;
  event_type: string;
  supply_type: string;
  supply_name: string;
}

export interface DashboardRecentAlert {
  id: number;
  printer_id: number;
  printer_name: string;
  date: string;
  alert_type: string;
  description: string | null;
}

export interface DashboardPendingVisit {
  id: number;
  printer_id: number;
  printer_name: string;
  department_name: string;
  visit_date: string;
  supply_level: SupplyLevel;
  planned_action: PlannedAction;
  next_action_date: string;
}

export interface DashboardRefillWarning {
  printer_id: number;
  printer_name: string;
  department_name: string;
  estimated_date: string;
  forecast_source: Exclude<ForecastSource, "visit">;
}

export interface DashboardSummary {
  total_printers: number;
  printers_by_status: DashboardStatusCount[];
  recent_refills: DashboardRecentRefill[];
  recent_alerts: DashboardRecentAlert[];
  upcoming_visits: DashboardPendingVisit[];
  overdue_visits_count: number;
  upcoming_refill_warnings: DashboardRefillWarning[];
}

export interface Department {
  id: number;
  name: string;
  description: string | null;
}

export interface DepartmentPayload {
  name: string;
  description: string | null;
}

export interface DepartmentListResponse {
  departments: Department[];
}

export interface SupplyType {
  id: number;
  name: string;
}

export interface SupplyTypePayload {
  name: string;
}

export interface SupplyTypeListResponse {
  supply_types: SupplyType[];
}

export interface Supply {
  id: number;
  supply_type_id: number;
  name: string;
  brand: string;
  description: string | null;
}

export interface SupplyPayload {
  name: string;
  supply_type_id: number;
  brand: string;
  description: string | null;
}

export interface SupplyListResponse {
  supplys: Supply[];
}

export type PrinterConnectionType = "network" | "shared" | "local";

export interface PrinterRef {
  id: number;
  name: string;
}

export type SupplyLevel = "ok" | "low" | "critical_running" | "empty";
export type PlannedAction = "none" | "recheck" | "refill" | "maintenance";
export type VisitResolvedReason = "manual" | "new_visit" | "refill" | "maintenance";
export type ForecastSource = "visit" | "system" | "manual";

export interface PrinterPendingVisitSummary {
  id: number;
  visit_date: string;
  supply_level: SupplyLevel;
  planned_action: PlannedAction;
  next_action_date: string;
}

export interface PrinterApi {
  id: number;
  supply_id: PrinterRef;
  status_id: PrinterRef;
  department_id: PrinterRef;
  name: string;
  brand: string;
  model: string;
  connection_type: PrinterConnectionType;
  ip: string | null;
  host_name: string | null;
  qr_token: string;
  description: string | null;
  forecast: string | null;
  last_refill: string | null;
  last_maintenance: string | null;
  last_check: string | null;
  pending_visit?: PrinterPendingVisitSummary | null;
  effective_next_refill?: string | null;
  forecast_source?: ForecastSource | null;
  is_forecast_reliable?: boolean;
}

export interface PrinterListResponse {
  total: number;
  count: number;
  printers: PrinterApi[];
}

export interface PrinterBrandSuggestion {
  value: string;
  count: number;
}

export interface PrinterModelSuggestion {
  value: string;
  brand: string;
  count: number;
}

export interface PrinterNameSuggestion {
  value: string;
  brand: string;
  model: string;
}

export interface PrinterSuggestionsResponse {
  brands: PrinterBrandSuggestion[];
  models: PrinterModelSuggestion[];
  names: PrinterNameSuggestion[];
}

export interface PrinterCreatePayload {
  name: string;
  brand: string;
  model: string;
  connection_type: PrinterConnectionType;
  ip: string | null;
  host_name: string | null;
  department_id: number;
  supply_id: number;
  status_id: number;
  description: string | null;
  forecast?: string | null;
}

export type PrinterUpdatePayload = Partial<PrinterCreatePayload>;

export interface PrinterMutationResponse {
  id: number;
  supply_id: number;
  status_id: number;
  department_id: number;
  name: string;
  brand: string;
  model: string;
  connection_type: PrinterConnectionType;
  ip: string | null;
  host_name: string | null;
  qr_token: string;
  description: string | null;
  forecast: string | null;
  last_refill: string | null;
  last_maintenance: string | null;
  last_check: string | null;
}

export type PublicRequestType = "recarga" | "manutencao";

export interface PublicPrinterInfo {
  name: string;
  brand: string;
  model: string;
  department_name: string;
  status_name: string;
  last_refill: string | null;
  last_maintenance: string | null;
  last_check: string | null;
}

export interface PublicPrinterRequestPayload {
  request_type: PublicRequestType;
  requester_name: string;
  notes?: string | null;
}

export interface PublicPrinterRequestResponse {
  alert_type: string;
  printer_name: string;
  requester_name: string;
  date: string;
  message: string;
}

export interface PrinterQrTokenResponse {
  id: number;
  qr_token: string;
}

export interface StatusItem {
  id: number;
  status: string;
  description: string | null;
}

export interface StatusListResponse {
  status: StatusItem[];
}

export interface PrinterMaintenanceInfoItem {
  id: number;
  printer_id: number;
  department_id: PrinterRef;
  last_update: string;
  next_refill: string | null;
  next_cleaning: string | null;
  refill_percentage: number;
  cleaning_percentage: number;
}

export interface PrinterMaintenanceInfoListResponse {
  total: number;
  count: number;
  list: PrinterMaintenanceInfoItem[];
}

export interface PrinterMaintenanceForecast {
  id: number;
  next_recharge: string | null;
  percentage: number;
  trash_cleaning_next_time: string | null;
  trash_cleaning_percentage: number;
}

export type HistoryOrderBy = "asc" | "desc";

export interface HistoryListFilters {
  limit?: number;
  offset?: number;
  time_start?: string;
  time_end?: string;
  printer_id?: number;
  order_by?: HistoryOrderBy;
}

export interface RefillHistory {
  id: number;
  printer_id: number;
  date: string;
  event_type: string;
  supply_id: number;
  description: string | null;
}

export type RefillHistoryPayload = Omit<RefillHistory, "id">;

export interface RefillHistoryListResponse {
  total: number;
  count: number;
  historys: RefillHistory[];
}

export interface MaintenanceHistory {
  id: number;
  printer_id: number;
  date: string;
  event_type: string;
  description: string | null;
}

export type MaintenanceHistoryPayload = Omit<MaintenanceHistory, "id">;

export interface MaintenanceHistoryListResponse {
  total: number;
  count: number;
  historys: MaintenanceHistory[];
}

export interface PrinterTrashHistory {
  id: number;
  printer_id: number;
  date: string;
  description: string | null;
}

export type PrinterTrashHistoryPayload = Omit<PrinterTrashHistory, "id">;

export interface PrinterTrashHistoryListResponse {
  total: number;
  count: number;
  historys: PrinterTrashHistory[];
}

export interface AlertHistory {
  id: number;
  printer_id: number;
  date: string;
  alert_type: string;
  description: string | null;
}

export type AlertHistoryPayload = Omit<AlertHistory, "id">;

export interface AlertHistoryListResponse {
  total: number;
  count: number;
  historys: AlertHistory[];
}

export interface PrinterVisit {
  id: number;
  printer_id: number;
  user_id: number | null;
  visit_date: string;
  supply_level: SupplyLevel;
  planned_action: PlannedAction;
  next_action_date: string | null;
  notes: string | null;
  resolved_at: string | null;
  resolved_reason: VisitResolvedReason | null;
  alerted_at: string | null;
  created_at: string;
}

export interface PrinterVisitListResponse {
  total: number;
  visits: PrinterVisit[];
}

export interface PrinterVisitCreatePayload {
  printer_id: number;
  visit_date: string;
  supply_level: SupplyLevel;
  planned_action: PlannedAction;
  next_action_date: string | null;
  notes: string | null;
  estimated_refill_date?: string;
}

export type PrinterVisitUpdatePayload = Partial<
  Omit<PrinterVisitCreatePayload, "printer_id" | "estimated_refill_date">
>;

export interface PrinterVisitFilters {
  limit?: number;
  offset?: number;
  printer_id?: number;
  only_open?: boolean;
  due_until?: string;
  time_start?: string;
  time_end?: string;
  order_by?: HistoryOrderBy;
}
