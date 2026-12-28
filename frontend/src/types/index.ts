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
  | "departamentos"
  | "suprimentos"
  | "manutencoes"
  | "recargas"
  | "alertas"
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

export interface DashboardSummary {
  total_printers: number;
  printers_by_status: DashboardStatusCount[];
  recent_refills: DashboardRecentRefill[];
  recent_alerts: DashboardRecentAlert[];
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
