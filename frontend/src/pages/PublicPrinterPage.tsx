import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  ExternalLink,
  Eye,
  LogIn,
  Printer,
  RefreshCw,
  Trash2,
  Wrench,
} from "lucide-react";
import { Badge, type StatusTone } from "../components/ui/StatusBadge";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { CopyableIp } from "../components/ui/CopyableText";
import { Input } from "../components/ui/input";
import { ThemeSwitcher } from "../components/ui/ThemeSwitcher";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { formatDateBr, todayIso } from "../lib/visits";
import { ApiError } from "../services/api";
import {
  createMaintenanceHistory,
  createPrinterVisit,
  createRefillHistory,
  createTrashHistory,
} from "../services/history";
import { getPrinterByQrToken } from "../services/printers";
import { createPublicPrinterRequest, getPublicPrinterInfo } from "../services/publicQr";
import { cn } from "../lib/utils";
import type {
  PrinterApi,
  PublicPrinterInfo,
  PublicRequestType,
  SupplyLevel,
} from "../types";

type CheckinAction = "visit" | "maintenance" | "refill" | "trash";

const SUPPLY_LEVEL_CHIPS: { value: SupplyLevel; label: string }[] = [
  { value: "ok", label: "OK" },
  { value: "low", label: "Baixo" },
  { value: "critical_running", label: "Crítico" },
  { value: "empty", label: "Esgotado" },
];

const CUSTOM_ACTION_OPTIONS: { value: CheckinAction; label: string }[] = [
  { value: "visit", label: "Visita / Verificar toner" },
  { value: "maintenance", label: "Manutenção" },
  { value: "refill", label: "Recarga" },
  { value: "trash", label: "Limpeza de lixeira" },
];

function formatDateOrFallback(value: string | null | undefined): string {
  if (!value) return "Sem registro";
  return formatDateBr(value);
}

function currentTimeLabel(): string {
  return new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusBadgeTone(statusName: string | null | undefined): StatusTone {
  const normalized = (statusName ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (
    normalized.includes("excelente") ||
    normalized.includes("ativ") ||
    normalized === "ok" ||
    normalized.includes("normal")
  ) {
    return "ok";
  }
  if (normalized.includes("bom") || normalized.includes("good")) {
    return "info";
  }
  if (
    normalized.includes("ruim") ||
    normalized.includes("regular") ||
    normalized.includes("manut") ||
    normalized.includes("aten") ||
    normalized.includes("baix")
  ) {
    return "warn";
  }
  if (
    normalized.includes("critico") ||
    normalized.includes("pessimo") ||
    normalized.includes("inativ") ||
    normalized.includes("erro") ||
    normalized.includes("parada")
  ) {
    return "danger";
  }
  return "neutral";
}

function extractApiMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (typeof err.detail === "string" && err.detail.trim()) {
      return err.detail;
    }
    return err.message || fallback;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

export function PublicPrinterPage({ token }: { token: string }) {
  const { isAuthenticated, isLoading: authLoading, hasRole, user } = useAuth();
  const { navigate, navigateToPage } = useRouter();

  const isTech = isAuthenticated && hasRole("member");
  const [viewAsUser, setViewAsUser] = useState(false);
  const showTechMode = isTech && !viewAsUser;

  const [publicInfo, setPublicInfo] = useState<PublicPrinterInfo | null>(null);
  const [techPrinter, setTechPrinter] = useState<PrinterApi | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedRequestType, setSelectedRequestType] = useState<PublicRequestType | null>(null);
  const [requesterName, setRequesterName] = useState("");
  const [requestNotes, setRequestNotes] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null);

  const [supplyLevel, setSupplyLevel] = useState<SupplyLevel>("ok");
  const [checkinBusy, setCheckinBusy] = useState<CheckinAction | "custom" | null>(null);
  const [checkinError, setCheckinError] = useState<string | null>(null);
  const [checkinSuccess, setCheckinSuccess] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customType, setCustomType] = useState<CheckinAction>("visit");
  const [customText, setCustomText] = useState("");
  const [clockLabel, setClockLabel] = useState(currentTimeLabel);

  useEffect(() => {
    const timer = window.setInterval(() => setClockLabel(currentTimeLabel()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    if (!token.trim()) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNotFound(false);
    setError(null);

    try {
      if (showTechMode) {
        const printer = await getPrinterByQrToken(token, signal);
        if (signal?.aborted) return;
        setTechPrinter(printer);
      } else {
        const info = await getPublicPrinterInfo(token, signal);
        if (signal?.aborted) return;
        setPublicInfo(info);
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(extractApiMessage(err, "Não foi possível carregar os dados da impressora."));
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [token, showTechMode]);

  useEffect(() => {
    if (authLoading) return;
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [authLoading, loadData]);

  const handleRequestSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedRequestType) return;

    const trimmedName = requesterName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setRequestError("Informe seu nome (entre 2 e 100 caracteres).");
      return;
    }

    setSubmittingRequest(true);
    setRequestError(null);
    setRequestSuccess(null);

    try {
      const response = await createPublicPrinterRequest(token, {
        request_type: selectedRequestType,
        requester_name: trimmedName,
        notes: selectedRequestType === "manutencao" ? requestNotes.trim() || null : null,
      });
      setRequestSuccess(response.message || "Solicitação enviada com sucesso.");
      setSelectedRequestType(null);
      setRequesterName("");
      setRequestNotes("");
    } catch (err) {
      if (err instanceof ApiError && (err.status === 422 || err.status === 429)) {
        setRequestError(extractApiMessage(err, "Não foi possível enviar a solicitação."));
      } else {
        setRequestError(extractApiMessage(err, "Erro ao enviar solicitação. Tente novamente."));
      }
    } finally {
      setSubmittingRequest(false);
    }
  };

  const runCheckin = async (action: CheckinAction, notesOverride?: string) => {
    if (!techPrinter) return;
    const today = todayIso();
    const custom = notesOverride?.trim();

    setCheckinBusy(notesOverride !== undefined ? "custom" : action);
    setCheckinError(null);
    setCheckinSuccess(null);

    try {
      if (action === "visit") {
        await createPrinterVisit({
          printer_id: techPrinter.id,
          visit_date: today,
          supply_level: supplyLevel,
          planned_action: "none",
          next_action_date: null,
          notes: custom || "Visita técnica — verificação de nível de toner/insumo",
        });
        setCheckinSuccess("Visita registrada com sucesso.");
      } else if (action === "maintenance") {
        await createMaintenanceHistory({
          printer_id: techPrinter.id,
          date: today,
          event_type: "Preventiva",
          description: custom || "Manutenção preventiva",
        });
        setCheckinSuccess("Manutenção registrada com sucesso.");
      } else if (action === "refill") {
        await createRefillHistory({
          printer_id: techPrinter.id,
          date: today,
          event_type: "Recarga",
          supply_id: techPrinter.supply_id.id,
          description: custom || "Recarga registrada via QR Code",
        });
        setCheckinSuccess("Recarga registrada com sucesso.");
      } else {
        await createTrashHistory({
          printer_id: techPrinter.id,
          date: today,
          description: custom || "Limpeza de lixeira registrada via QR Code",
        });
        setCheckinSuccess("Limpeza de lixeira registrada com sucesso.");
      }

      if (notesOverride !== undefined) {
        setCustomText("");
        setCustomOpen(false);
      }
      await loadData();
    } catch (err) {
      setCheckinError(extractApiMessage(err, "Não foi possível registrar a ação."));
    } finally {
      setCheckinBusy(null);
    }
  };

  const todayFormatted = formatDateBr(todayIso());
  const forecastDate = techPrinter?.effective_next_refill ?? techPrinter?.forecast ?? null;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="max-w-md mx-auto px-4 py-5 space-y-4">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] text-[var(--accent)]">
              <Printer className="size-4" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight truncate">FastPrinter</span>
          </div>
          <ThemeSwitcher />
        </header>

        {authLoading || loading ? (
          <Card>
            <CardContent
              role="status"
              aria-live="polite"
              aria-busy="true"
              className="py-10 text-center space-y-2"
            >
              <RefreshCw className="size-5 mx-auto animate-spin text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-sm text-[var(--text-muted)]">Carregando informações da impressora...</p>
            </CardContent>
          </Card>
        ) : notFound ? (
          <Card>
            <CardContent className="py-10 text-center space-y-3">
              <AlertCircle className="size-8 mx-auto text-[var(--status-danger)]" aria-hidden="true" />
              <p role="alert" className="text-sm font-medium text-[var(--text-primary)]">
                Impressora não encontrada ou etiqueta desativada.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => void loadData()}
                className="mx-auto"
              >
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : error ? (
          <Card>
            <CardContent className="py-8 text-center space-y-3">
              <AlertCircle className="size-7 mx-auto text-[var(--status-danger)]" aria-hidden="true" />
              <p role="alert" className="text-sm text-[var(--text-secondary)]">{error}</p>
              <Button type="button" variant="outline" onClick={() => void loadData()}>
                Tentar novamente
              </Button>
            </CardContent>
          </Card>
        ) : showTechMode && techPrinter ? (
          <div className="space-y-4">
            <Card>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h1 className="text-lg font-semibold leading-tight break-words">
                      {techPrinter.name}
                    </h1>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {techPrinter.brand} · {techPrinter.model}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">
                      {techPrinter.department_id?.name ?? "Sem departamento"}
                    </p>
                  </div>
                  <Badge tone={statusBadgeTone(techPrinter.status_id?.name)}>
                    {techPrinter.status_id?.name ?? "Status"}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {techPrinter.ip ? (
                    <CopyableIp ip={techPrinter.ip} />
                  ) : (
                    <span className="font-mono text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border)] rounded-md px-2 py-0.5">
                      {techPrinter.host_name || "Sem IP / Host"}
                    </span>
                  )}
                  {forecastDate && (
                    <span className="inline-flex items-center gap-1 tabular-nums text-[var(--text-secondary)] bg-[var(--bg-subtle)] border border-[var(--border)] rounded-md px-2 py-0.5">
                      <CalendarClock className="size-3.5 text-[var(--accent)]" aria-hidden="true" />
                      Previsão: {formatDateBr(forecastDate)}
                    </span>
                  )}
                  {techPrinter.pending_visit && (
                    <Badge tone="warn">Visita pendente</Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border)]">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setViewAsUser(true)}
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    Ver como usuário comum
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      navigateToPage("impressoras", { query: { impressora: techPrinter.id } })
                    }
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    Abrir no painel
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">Check-in Rápido</h2>
                    <p className="text-xs text-[var(--text-muted)] tabular-nums">
                      {todayFormatted} · {clockLabel}
                      {user?.name ? ` · ${user.name}` : ""}
                    </p>
                  </div>
                </div>

                {checkinSuccess && (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--status-ok)]"
                  >
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                    <span>{checkinSuccess}</span>
                  </div>
                )}

                {checkinError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--status-danger)]"
                  >
                    <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                    <span>{checkinError}</span>
                  </div>
                )}

                <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]/50 p-3">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Nível do toner / insumo
                  </p>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Nível do toner">
                    {SUPPLY_LEVEL_CHIPS.map((chip) => {
                      const active = supplyLevel === chip.value;
                      return (
                        <button
                          key={chip.value}
                          type="button"
                          onClick={() => setSupplyLevel(chip.value)}
                          aria-pressed={active}
                          className={cn(
                            "rounded-md border px-2.5 py-2 sm:py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                            active
                              ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]"
                              : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                          )}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>
                  <Button
                    type="button"
                    className="w-full"
                    disabled={checkinBusy !== null}
                    aria-busy={checkinBusy === "visit"}
                    onClick={() => void runCheckin("visit")}
                  >
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    {checkinBusy === "visit" ? "Registrando..." : "Visita / Verificar toner"}
                  </Button>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-start"
                    disabled={checkinBusy !== null}
                    aria-busy={checkinBusy === "maintenance"}
                    onClick={() => void runCheckin("maintenance")}
                  >
                    <Wrench className="size-4 text-[var(--accent)]" aria-hidden="true" />
                    {checkinBusy === "maintenance" ? "Registrando..." : "Manutenção preventiva"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-start"
                    disabled={checkinBusy !== null}
                    aria-busy={checkinBusy === "refill"}
                    onClick={() => void runCheckin("refill")}
                  >
                    <Droplets className="size-4 text-[var(--accent)]" aria-hidden="true" />
                    {checkinBusy === "refill" ? "Registrando..." : "Registrar recarga"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full justify-start"
                    disabled={checkinBusy !== null}
                    aria-busy={checkinBusy === "trash"}
                    onClick={() => void runCheckin("trash")}
                  >
                    <Trash2 className="size-4 text-[var(--accent)]" aria-hidden="true" />
                    {checkinBusy === "trash" ? "Registrando..." : "Limpeza de lixeira"}
                  </Button>
                </div>

                <div className="border-t border-[var(--border)] pt-3">
                  <button
                    type="button"
                    onClick={() => setCustomOpen((prev) => !prev)}
                    aria-expanded={customOpen}
                    className="flex w-full items-center justify-between text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 rounded-md py-2 sm:py-1.5"
                  >
                    <span>Outro registro</span>
                    {customOpen ? (
                      <ChevronUp className="size-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="size-4" aria-hidden="true" />
                    )}
                  </button>

                  {customOpen && (
                    <form
                      className="mt-3 space-y-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void runCheckin(customType, customText);
                      }}
                    >
                      <div className="space-y-1">
                        <label htmlFor="custom-checkin-type" className="text-xs font-medium text-[var(--text-secondary)]">
                          Tipo de registro
                        </label>
                        <select
                          id="custom-checkin-type"
                          disabled={checkinBusy !== null}
                          value={customType}
                          onChange={(e) => setCustomType(e.target.value as CheckinAction)}
                          className="h-9 w-full min-w-0 cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-base sm:text-[13px] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {CUSTOM_ACTION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="custom-checkin-notes" className="text-xs font-medium text-[var(--text-secondary)]">
                          Descrição / observações
                        </label>
                        <textarea
                          id="custom-checkin-notes"
                          disabled={checkinBusy !== null}
                          value={customText}
                          onChange={(e) => setCustomText(e.target.value)}
                          maxLength={500}
                          rows={3}
                          placeholder="Descreva o serviço realizado..."
                          className="w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
                        />
                      </div>
                      <Button
                        type="submit"
                        className="w-full"
                        disabled={checkinBusy !== null}
                        aria-busy={checkinBusy === "custom"}
                      >
                        {checkinBusy === "custom" ? "Salvando..." : "Salvar registro"}
                      </Button>
                    </form>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        ) : publicInfo ? (
          <div className="space-y-4">
            {isTech && viewAsUser && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setViewAsUser(false)}
                >
                  Voltar ao modo técnico
                </Button>
              </div>
            )}

            <Card>
              <CardContent className="p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h1 className="text-lg font-semibold leading-tight break-words">
                      {publicInfo.name}
                    </h1>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {publicInfo.brand} · {publicInfo.model}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] mt-1">
                      {publicInfo.department_name}
                    </p>
                  </div>
                  <Badge tone={statusBadgeTone(publicInfo.status_name)}>
                    {publicInfo.status_name}
                  </Badge>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border)]">
                  <div className="rounded-lg bg-[var(--bg-subtle)] p-2 min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
                      Última recarga
                    </p>
                    <p className="text-xs font-medium tabular-nums mt-0.5">
                      {formatDateOrFallback(publicInfo.last_refill)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-subtle)] p-2 min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
                      Última manutenção
                    </p>
                    <p className="text-xs font-medium tabular-nums mt-0.5">
                      {formatDateOrFallback(publicInfo.last_maintenance)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[var(--bg-subtle)] p-2 min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
                      Última visita
                    </p>
                    <p className="text-xs font-medium tabular-nums mt-0.5">
                      {formatDateOrFallback(publicInfo.last_check)}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>

            {requestSuccess && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-3 text-sm text-[var(--status-ok)]"
              >
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span>{requestSuccess}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3">
              <Button
                type="button"
                size="lg"
                className="h-12 w-full"
                onClick={() => {
                  setSelectedRequestType("recarga");
                  setRequestError(null);
                  setRequestSuccess(null);
                }}
              >
                <Droplets className="size-4" aria-hidden="true" />
                Solicitar Recarga
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-12 w-full"
                onClick={() => {
                  setSelectedRequestType("manutencao");
                  setRequestError(null);
                  setRequestSuccess(null);
                }}
              >
                <Wrench className="size-4" aria-hidden="true" />
                Solicitar Manutenção
              </Button>
            </div>

            {selectedRequestType && (
              <Card>
                <CardContent className="p-4">
                  <form className="space-y-3" onSubmit={(e) => void handleRequestSubmit(e)}>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold">
                        {selectedRequestType === "recarga"
                          ? "Solicitar Recarga"
                          : "Solicitar Manutenção"}
                      </h2>
                      <button
                        type="button"
                        disabled={submittingRequest}
                        onClick={() => setSelectedRequestType(null)}
                        className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 rounded px-2 py-1.5"
                      >
                        Cancelar
                      </button>
                    </div>

                    {requestError && (
                      <div
                        role="alert"
                        className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--status-danger)]"
                      >
                        <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                        <span>{requestError}</span>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label htmlFor="requester-name" className="text-xs font-medium text-[var(--text-secondary)]">
                        Seu nome
                      </label>
                      <Input
                        id="requester-name"
                        disabled={submittingRequest}
                        value={requesterName}
                        onChange={(e) => setRequesterName(e.target.value)}
                        required
                        minLength={2}
                        maxLength={100}
                        placeholder="Ex.: Maria Silva"
                        className="text-base sm:text-[13px]"
                      />
                    </div>

                    {selectedRequestType === "manutencao" && (
                      <div className="space-y-1">
                        <label htmlFor="request-notes" className="text-xs font-medium text-[var(--text-secondary)]">
                          Observação (opcional)
                        </label>
                        <textarea
                          id="request-notes"
                          disabled={submittingRequest}
                          value={requestNotes}
                          onChange={(e) => setRequestNotes(e.target.value)}
                          maxLength={500}
                          rows={3}
                          placeholder="Ex.: Impressão saindo falhada ou toner acabando"
                          className="w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
                        />
                      </div>
                    )}

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={submittingRequest}
                      aria-busy={submittingRequest}
                    >
                      {submittingRequest ? "Enviando..." : "Enviar solicitação"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {!isAuthenticated && (
              <footer className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => navigate(`/login?redirect=${encodeURIComponent(`/p/${token}`)}`)}
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 rounded px-3 py-2"
                >
                  <LogIn className="size-3.5" aria-hidden="true" />
                  Sou técnico / Entrar
                </button>
              </footer>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
