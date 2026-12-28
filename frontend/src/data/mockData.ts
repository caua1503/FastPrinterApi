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
  MaintenanceHistory,
  PrinterTrashHistory,
  AlertHistory,
} from "../types";

function daysAgoIso(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
    ip: "10.0.10.21",
    description: "Corredor principal do 2º andar",
    forecast: "2026-07-18",
    last_refill: "2026-06-18",
    last_maintenance: "2026-06-05",
    last_check: "2026-06-18",
  },
  {
    id: 2,
    supply_id: { id: 2, name: "TN-2370 Preto" },
    status_id: { id: 2, name: "Bom" },
    department_id: { id: 2, name: "Financeiro" },
    name: "Impressora Financeiro",
    brand: "Brother",
    model: "HL-L2350DW",
    ip: "10.0.10.34",
    description: "Sala de controladoria",
    forecast: "2026-07-12",
    last_refill: "2026-06-15",
    last_maintenance: "2026-06-01",
    last_check: "2026-06-17",
  },
  {
    id: 3,
    supply_id: { id: 3, name: "T544 Preto" },
    status_id: { id: 3, name: "Ruim" },
    department_id: { id: 3, name: "TI" },
    name: "Impressora TI-Lab",
    brand: "Epson",
    model: "EcoTank L3250",
    ip: "10.0.20.15",
    description: "Bancada de suporte",
    forecast: "2026-06-28",
    last_refill: "2026-06-01",
    last_maintenance: "2026-05-18",
    last_check: "2026-06-16",
  },
  {
    id: 4,
    supply_id: { id: 4, name: "T544 Colorido (CMY)" },
    status_id: { id: 4, name: "Crítico" },
    department_id: { id: 4, name: "Recepção" },
    name: "Impressora Recepção",
    brand: "Epson",
    model: "EcoTank L3250",
    ip: "10.0.30.10",
    description: "Balcão de atendimento",
    forecast: "2026-06-22",
    last_refill: "2026-05-20",
    last_maintenance: "2026-05-02",
    last_check: "2026-06-19",
  },
  {
    id: 5,
    supply_id: { id: 1, name: "CF258A Preto" },
    status_id: { id: 2, name: "Bom" },
    department_id: { id: 5, name: "Jurídico" },
    name: "Impressora Jurídico-02",
    brand: "HP",
    model: "LaserJet Pro M404",
    ip: "10.0.40.18",
    description: null,
    forecast: null,
    last_refill: null,
    last_maintenance: null,
    last_check: null,
  },
];

export const initialMaintenanceInfo: PrinterMaintenanceInfoItem[] = [
  {
    id: 1,
    printer_id: 1,
    department_id: { id: 1, name: "RH" },
    last_update: "2026-06-18",
    next_refill: "2026-07-18",
    next_cleaning: "2026-08-05",
    refill_percentage: 86,
    cleaning_percentage: 12,
  },
  {
    id: 2,
    printer_id: 2,
    department_id: { id: 2, name: "Financeiro" },
    last_update: "2026-06-17",
    next_refill: "2026-07-12",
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
