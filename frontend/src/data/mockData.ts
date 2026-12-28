import type {
  Printer,
  Recarga,
  Manutencao,
  Alerta,
  PrinterStatus,
  Department,
  SupplyType,
  Supply,
} from "../types";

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
