import type { StatusTone } from "../components/ui/StatusBadge";

export function normalizeStatusKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

const STATUS_TONES: Record<string, StatusTone> = {
  excelente: "ok",
  ok: "ok",
  bom: "info",
  normal: "info",
  regular: "warn",
  ruim: "warn",
  atencao: "warn",
  manutencao: "warn",
  critico: "danger",
  pessimo: "danger",
  erro: "danger",
  "parada s/ defeito": "neutral",
  "parada sem defeito": "neutral",
  inativa: "neutral",
};

export function getPrinterStatusTone(statusName: string): StatusTone {
  const key = normalizeStatusKey(statusName);
  if (key in STATUS_TONES) {
    return STATUS_TONES[key]!;
  }
  if (key.includes("excelent")) return "ok";
  if (key.includes("bom") || key.includes("normal")) return "info";
  if (key.includes("ruim") || key.includes("regular") || key.includes("atenc") || key.includes("manut")) {
    return "warn";
  }
  if (key.includes("critic") || key.includes("pessim") || key.includes("erro")) {
    return "danger";
  }
  return "neutral";
}

export function isAttentionStatus(statusName: string): boolean {
  const tone = getPrinterStatusTone(statusName);
  return tone === "warn" || tone === "danger";
}
