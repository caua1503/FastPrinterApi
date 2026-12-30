import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCode2,
  Printer as PrinterIcon,
  QrCode,
  RefreshCw,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { ApiError } from "../../services/api";
import { regeneratePrinterQrToken } from "../../services/printers";
import type { PrinterApi } from "../../types";
import { Button } from "../ui/button";
import { Input, NativeSelect } from "../ui/input";
import { Modal } from "../ui/Modal";
import { Badge } from "../ui/StatusBadge";
import {
  buildPublicQrUrl,
  clampDimensionMm,
  clampOffsetMm,
  DEFAULT_COLOR_ACCENT,
  getPresetSettings,
  getSizeSpec,
  loadQrLabelSettings,
  QR_LABEL_MAX_MM,
  QR_LABEL_MIN_MM,
  QR_LABEL_SIZES,
  QR_OFFSET_MAX_MM,
  QR_OFFSET_MIN_MM,
  QrLabelSvg,
  renderQrLabelToPngDataUrl,
  saveQrLabelSettings,
  serializeQrLabelSvg,
  type QrLabelColorMode,
  type QrLabelPreset,
  type QrLabelSettings,
  type QrLabelSizeKey,
  type QrPrintMediaMode,
} from "./QrLabelSvg";

export interface QrLabelModalProps {
  printers: PrinterApi[];
  onClose: () => void;
  onTokenRegenerated?: (printerId: number, newToken: string) => void;
}

const DYNAMIC_PAGE_STYLE_ID = "qr-dynamic-print-page-style";

function hasValidQrToken(printer: PrinterApi): boolean {
  return Boolean(printer.qr_token?.trim());
}

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return /^https?:\/\/(localhost|127\.0\.0\.1)/i.test(rawUrl.trim());
  }
}

function slugifyFilename(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "impressora"
  );
}

export function QrLabelModal({
  printers,
  onClose,
  onTokenRegenerated,
}: QrLabelModalProps) {
  const [settings, setSettings] = useState<QrLabelSettings>(() => loadQrLabelSettings());
  const [customWidthInput, setCustomWidthInput] = useState(() => String(settings.customWidthMm));
  const [customHeightInput, setCustomHeightInput] = useState(() => String(settings.customHeightMm));
  const [offsetXInput, setOffsetXInput] = useState(() => String(settings.offsetXMm));
  const [offsetYInput, setOffsetYInput] = useState(() => String(settings.offsetYMm));
  const [showFineTune, setShowFineTune] = useState(
    () => settings.offsetXMm !== 0 || settings.offsetYMm !== 0
  );
  const [previewIndex, setPreviewIndex] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [generatingMissing, setGeneratingMissing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [printModeActive, setPrintModeActive] = useState(false);

  const previewSvgRef = useRef<SVGSVGElement | null>(null);

  const isBatch = printers.length > 1;
  const safeIndex = Math.min(previewIndex, Math.max(0, printers.length - 1));
  const activePrinter = printers[safeIndex];
  const validPrinters = useMemo(() => printers.filter(hasValidQrToken), [printers]);
  const missingTokenPrinters = useMemo(
    () => printers.filter((item) => !hasValidQrToken(item)),
    [printers]
  );
  const activeHasToken = activePrinter ? hasValidQrToken(activePrinter) : false;
  const isBusy = regenerating || generatingMissing;
  const sizeSpec = useMemo(
    () => getSizeSpec(settings.sizeKey, settings.customWidthMm, settings.customHeightMm),
    [settings.sizeKey, settings.customWidthMm, settings.customHeightMm]
  );
  const sizeFileTag =
    sizeSpec.key === "custom" ? `${sizeSpec.widthMm}x${sizeSpec.heightMm}` : sizeSpec.key;
  const hasOffset = settings.offsetXMm !== 0 || settings.offsetYMm !== 0;
  const showLocalhostWarning = useMemo(
    () => isLocalhostUrl(settings.baseUrl),
    [settings.baseUrl]
  );

  useEffect(() => {
    saveQrLabelSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!printModeActive || typeof document === "undefined") return;

    const styleEl = document.createElement("style");
    styleEl.id = DYNAMIC_PAGE_STYLE_ID;
    styleEl.textContent =
      settings.printMedia === "thermal"
        ? `@page { size: ${sizeSpec.widthMm}mm ${sizeSpec.heightMm}mm; margin: 0; }`
        : `@page { size: A4 portrait; margin: 8mm; }`;
    document.head.appendChild(styleEl);
    document.body.classList.add("qr-printing");

    const cleanup = () => {
      setPrintModeActive(false);
    };

    window.addEventListener("afterprint", cleanup);
    const frameId = requestAnimationFrame(() => {
      window.print();
    });

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("afterprint", cleanup);
      document.body.classList.remove("qr-printing");
      styleEl.remove();
    };
  }, [printModeActive, settings.printMedia, sizeSpec.heightMm, sizeSpec.widthMm]);

  if (!activePrinter) return null;

  function updateSettings(patch: Partial<QrLabelSettings>) {
    setSettings((prev) => ({ ...prev, ...patch }));
  }

  function handlePresetChange(preset: QrLabelPreset) {
    setSettings((prev) => ({
      ...prev,
      ...getPresetSettings(preset),
    }));
  }

  function handleCustomDimensionChange(field: "customWidthMm" | "customHeightMm", raw: string) {
    if (field === "customWidthMm") setCustomWidthInput(raw);
    else setCustomHeightInput(raw);
    if (!raw.trim()) return;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= QR_LABEL_MIN_MM && parsed <= QR_LABEL_MAX_MM) {
      updateSettings({ [field]: Math.round(parsed) });
    }
  }

  function handleCustomDimensionBlur(field: "customWidthMm" | "customHeightMm", raw: string) {
    const clamped = clampDimensionMm(raw.trim() === "" ? settings[field] : raw, settings[field]);
    updateSettings({ [field]: clamped });
    if (field === "customWidthMm") setCustomWidthInput(String(clamped));
    else setCustomHeightInput(String(clamped));
  }

  function handleOffsetChange(field: "offsetXMm" | "offsetYMm", raw: string) {
    if (field === "offsetXMm") setOffsetXInput(raw);
    else setOffsetYInput(raw);
    if (!raw.trim() || raw === "-" || raw === "+") return;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= QR_OFFSET_MIN_MM && parsed <= QR_OFFSET_MAX_MM) {
      updateSettings({ [field]: clampOffsetMm(parsed) });
    }
  }

  function handleOffsetBlur(field: "offsetXMm" | "offsetYMm", raw: string) {
    const clamped = clampOffsetMm(raw.trim() === "" || raw === "-" || raw === "+" ? 0 : raw);
    updateSettings({ [field]: clamped });
    if (field === "offsetXMm") setOffsetXInput(String(clamped));
    else setOffsetYInput(String(clamped));
  }

  function handleResetOffsets() {
    updateSettings({ offsetXMm: 0, offsetYMm: 0 });
    setOffsetXInput("0");
    setOffsetYInput("0");
  }

  async function handleDownloadPng() {
    if (!previewSvgRef.current || !activePrinter) return;
    setActionError(null);
    setExporting(true);
    try {
      const dataUrl = await renderQrLabelToPngDataUrl(
        previewSvgRef.current,
        sizeSpec.widthMm,
        sizeSpec.heightMm,
        300
      );
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `qr-${slugifyFilename(activePrinter.name)}-${sizeFileTag}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setActionError("Não foi possível gerar o arquivo PNG.");
    } finally {
      setExporting(false);
    }
  }

  function handleDownloadSvg() {
    if (!previewSvgRef.current || !activePrinter) return;
    setActionError(null);
    const markup = serializeQrLabelSvg(previewSvgRef.current);
    const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `qr-${slugifyFilename(activePrinter.name)}-${sizeFileTag}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleRegenerateToken(isInitialGeneration = false) {
    if (!activePrinter) return;
    setActionError(null);
    setActionSuccess(null);
    setRegenerating(true);
    try {
      const res = await regeneratePrinterQrToken(activePrinter.id);
      onTokenRegenerated?.(res.id, res.qr_token);
      setConfirmRegenerate(false);
      setActionSuccess(
        isInitialGeneration
          ? "QR Code gerado com sucesso."
          : "Novo QR Code gerado. Etiquetas antigas foram invalidadas."
      );
    } catch (err) {
      setActionError(
        err instanceof ApiError && err.detail.trim()
          ? err.detail
          : isInitialGeneration
            ? "Não foi possível gerar o QR Code."
            : "Não foi possível regenerar o QR Code."
      );
    } finally {
      setRegenerating(false);
    }
  }

  async function handleGenerateMissingTokens() {
    if (missingTokenPrinters.length === 0) return;
    setActionError(null);
    setActionSuccess(null);
    setGeneratingMissing(true);
    try {
      let generatedCount = 0;
      let failedCount = 0;
      for (const item of missingTokenPrinters) {
        try {
          const res = await regeneratePrinterQrToken(item.id);
          onTokenRegenerated?.(res.id, res.qr_token);
          generatedCount += 1;
        } catch {
          failedCount += 1;
        }
      }
      if (generatedCount > 0 && failedCount === 0) {
        setActionSuccess(
          generatedCount === 1
            ? "QR Code gerado para 1 impressora."
            : `QR Code gerado para ${generatedCount} impressoras.`
        );
      } else if (generatedCount > 0 && failedCount > 0) {
        setActionError(
          `QR Code gerado para ${generatedCount} impressora(s), mas falhou em ${failedCount}.`
        );
      } else {
        setActionError("Não foi possível gerar os QR Codes pendentes.");
      }
    } finally {
      setGeneratingMissing(false);
    }
  }

  const publicUrl = activeHasToken
    ? buildPublicQrUrl(settings.baseUrl, activePrinter.qr_token)
    : "";

  return (
    <>
      <Modal
        size="lg"
        onClose={onClose}
        closeDisabled={isBusy}
        title={
          isBatch
            ? `Etiquetas QR em lote (${printers.length})`
            : `Etiqueta QR · ${activePrinter.name}`
        }
        description={
          isBatch
            ? "Configure o modelo e imprima todas as etiquetas selecionadas em térmica ou folha A4."
            : "Personalize a etiqueta, baixe em PNG/SVG ou imprima diretamente."
        }
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isBusy}
              className="w-full sm:w-auto"
            >
              Fechar
            </Button>
            {!isBatch && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleDownloadSvg}
                  disabled={!activeHasToken || exporting || isBusy}
                  className="w-full sm:w-auto"
                >
                  <FileCode2 className="w-4 h-4" aria-hidden="true" />
                  <span>Baixar SVG</span>
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleDownloadPng()}
                  disabled={!activeHasToken || exporting || isBusy}
                  aria-busy={exporting}
                  className="w-full sm:w-auto"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{exporting ? "Gerando..." : "Baixar PNG"}</span>
                </Button>
              </>
            )}
            <Button
              type="button"
              variant="primary"
              onClick={() => setPrintModeActive(true)}
              disabled={validPrinters.length === 0 || isBusy}
              className="w-full sm:w-auto"
            >
              <PrinterIcon className="w-4 h-4" aria-hidden="true" />
              <span>
                {isBatch
                  ? `Imprimir ${validPrinters.length} ${validPrinters.length === 1 ? "etiqueta" : "etiquetas"}`
                  : "Imprimir"}
              </span>
            </Button>
          </>
        }
      >
        {actionError && (
          <div
            role="alert"
            className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
          >
            {actionError}
          </div>
        )}

        {actionSuccess && (
          <div
            role="status"
            className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
          >
            {actionSuccess}
          </div>
        )}

        {isBatch && missingTokenPrinters.length > 0 && (
          <div
            role="status"
            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-lg border border-[var(--status-warn)]/30 bg-[var(--status-warn-bg)] px-3 py-2.5 text-xs text-[var(--status-warn)]"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-snug">
                {missingTokenPrinters.length === 1
                  ? "1 impressora selecionada ainda não possui QR Code."
                  : `${missingTokenPrinters.length} impressoras selecionadas ainda não possuem QR Code.`}{" "}
                {validPrinters.length > 0
                  ? "Você pode gerar os faltantes ou imprimir apenas as válidas."
                  : "Gere os QR Codes para habilitar a impressão."}
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isBusy}
              aria-busy={generatingMissing}
              onClick={() => void handleGenerateMissingTokens()}
              className="shrink-0 w-full sm:w-auto"
            >
              <RefreshCw
                className={cn("w-3.5 h-3.5", generatingMissing && "animate-spin")}
                aria-hidden="true"
              />
              <span>{generatingMissing ? "Gerando..." : "Gerar QR faltantes"}</span>
            </Button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5 items-start">
          <div className="flex flex-col items-center gap-3">
            <div className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 flex flex-col items-center justify-center gap-2.5">
              {activeHasToken ? (
                <div
                  className="w-full max-w-[200px] rounded-md overflow-hidden border border-[var(--border)] shadow-sm"
                  style={{
                    aspectRatio: `${sizeSpec.widthMm} / ${sizeSpec.heightMm}`,
                  }}
                >
                  <QrLabelSvg
                    ref={previewSvgRef}
                    printer={activePrinter}
                    settings={settings}
                    className="w-full h-full block"
                  />
                </div>
              ) : (
                <div className="w-full max-w-[200px] rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg-surface)] p-4 text-center space-y-2.5">
                  <span className="mx-auto inline-flex size-10 items-center justify-center rounded-lg bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                    <QrCode className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      QR Code não gerado
                    </p>
                    <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                      Esta impressora ainda não possui um token de QR Code.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isBusy}
                    aria-busy={regenerating}
                    onClick={() => void handleRegenerateToken(true)}
                    className="w-full"
                  >
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{regenerating ? "Gerando..." : "Gerar QR Code"}</span>
                  </Button>
                </div>
              )}

              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Badge tone="neutral" className="py-0 text-[10px]">
                  {sizeSpec.label}
                </Badge>
                <Badge tone="neutral" className="py-0 text-[10px]">
                  {settings.printMedia === "thermal" ? "Térmica" : "Folha A4"}
                </Badge>
              </div>
            </div>

            {isBatch ? (
              <div className="flex items-center justify-between gap-2 w-full">
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  aria-label="Etiqueta anterior"
                  onClick={() =>
                    setPreviewIndex((prev) => (prev - 1 + printers.length) % printers.length)
                  }
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </Button>
                <div className="min-w-0 text-center">
                  <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {activePrinter.name}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {safeIndex + 1} de {printers.length}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-sm"
                  aria-label="Próxima etiqueta"
                  onClick={() => setPreviewIndex((prev) => (prev + 1) % printers.length)}
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            ) : activeHasToken ? (
              <div className="w-full space-y-2">
                <div
                  className="text-[11px] font-mono text-[var(--text-muted)] truncate text-center"
                  title={publicUrl}
                >
                  {publicUrl}
                </div>

                {!confirmRegenerate ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => {
                      setConfirmRegenerate(true);
                      setActionSuccess(null);
                    }}
                    className="w-full text-[var(--text-secondary)]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Regenerar QR Code</span>
                  </Button>
                ) : (
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--status-warn-bg)] p-2.5 space-y-2">
                    <p className="text-[11px] leading-snug text-[var(--status-warn)] font-medium">
                      Etiquetas já impressas deixarão de funcionar. Confirmar novo token?
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => setConfirmRegenerate(false)}
                        className="flex-1"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isBusy}
                        aria-busy={regenerating}
                        onClick={() => void handleRegenerateToken(false)}
                        className="flex-1"
                      >
                        {regenerating ? "Gerando..." : "Confirmar"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="space-y-4 min-w-0">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Modelo da etiqueta
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: "minimal", label: "Mínimo P&B" },
                    { value: "complete", label: "Completo" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={settings.preset === option.value}
                    onClick={() => handlePresetChange(option.value)}
                    className={cn(
                      "t-press h-9 rounded-lg border text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                      settings.preset === option.value
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="qr-size-select"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Dimensão
                </label>
                <NativeSelect
                  id="qr-size-select"
                  value={settings.sizeKey}
                  onChange={(event) => {
                    const nextKey = event.target.value as QrLabelSizeKey;
                    updateSettings({ sizeKey: nextKey });
                    if (nextKey === "custom") {
                      setCustomWidthInput(String(settings.customWidthMm));
                      setCustomHeightInput(String(settings.customHeightMm));
                    }
                  }}
                  className="text-base sm:text-[13px]"
                >
                  {QR_LABEL_SIZES.map((spec) => (
                    <option key={spec.key} value={spec.key}>
                      {spec.label}
                    </option>
                  ))}
                  <option value="custom">Personalizado</option>
                </NativeSelect>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="qr-media-select"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Mídia de impressão
                </label>
                <NativeSelect
                  id="qr-media-select"
                  value={settings.printMedia}
                  onChange={(event) =>
                    updateSettings({ printMedia: event.target.value as QrPrintMediaMode })
                  }
                  className="text-base sm:text-[13px]"
                >
                  <option value="thermal">Etiqueta Térmica (1/página)</option>
                  <option value="a4">Folha A4 (Grade)</option>
                </NativeSelect>
              </div>
            </div>

            {settings.sizeKey === "custom" && (
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3">
                <div className="space-y-1">
                  <label
                    htmlFor="qr-custom-width"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Largura (mm)
                  </label>
                  <Input
                    id="qr-custom-width"
                    type="number"
                    inputMode="numeric"
                    min={QR_LABEL_MIN_MM}
                    max={QR_LABEL_MAX_MM}
                    step={1}
                    value={customWidthInput}
                    onChange={(event) =>
                      handleCustomDimensionChange("customWidthMm", event.target.value)
                    }
                    onBlur={(event) =>
                      handleCustomDimensionBlur("customWidthMm", event.target.value)
                    }
                    className="tabular-nums text-base sm:text-[13px]"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="qr-custom-height"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Altura (mm)
                  </label>
                  <Input
                    id="qr-custom-height"
                    type="number"
                    inputMode="numeric"
                    min={QR_LABEL_MIN_MM}
                    max={QR_LABEL_MAX_MM}
                    step={1}
                    value={customHeightInput}
                    onChange={(event) =>
                      handleCustomDimensionChange("customHeightMm", event.target.value)
                    }
                    onBlur={(event) =>
                      handleCustomDimensionBlur("customHeightMm", event.target.value)
                    }
                    className="tabular-nums text-base sm:text-[13px]"
                  />
                </div>
                <p className="col-span-2 text-[11px] text-[var(--text-muted)]">
                  Faixa segura: {QR_LABEL_MIN_MM} a {QR_LABEL_MAX_MM} mm.
                </p>
              </div>
            )}

            {settings.printMedia === "thermal" && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50">
                <button
                  type="button"
                  aria-expanded={showFineTune}
                  aria-controls="qr-fine-tune-panel"
                  onClick={() => setShowFineTune((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                >
                  <span className="flex items-center gap-2">
                    <span>Ajuste fino (térmica)</span>
                    {hasOffset && (
                      <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                        X {settings.offsetXMm > 0 ? `+${settings.offsetXMm}` : settings.offsetXMm} · Y{" "}
                        {settings.offsetYMm > 0 ? `+${settings.offsetYMm}` : settings.offsetYMm} mm
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={cn(
                      "w-3.5 h-3.5 shrink-0 transition-transform",
                      showFineTune && "rotate-180"
                    )}
                    aria-hidden="true"
                  />
                </button>

                {showFineTune && (
                  <div
                    id="qr-fine-tune-panel"
                    className="px-3 pb-3 pt-1 space-y-2 border-t border-[var(--border-subtle)]"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label
                          htmlFor="qr-offset-x"
                          className="block text-[11px] font-medium text-[var(--text-muted)]"
                        >
                          Horizontal (X, mm)
                        </label>
                        <Input
                          id="qr-offset-x"
                          type="number"
                          inputMode="decimal"
                          min={QR_OFFSET_MIN_MM}
                          max={QR_OFFSET_MAX_MM}
                          step={0.5}
                          value={offsetXInput}
                          onChange={(event) => handleOffsetChange("offsetXMm", event.target.value)}
                          onBlur={(event) => handleOffsetBlur("offsetXMm", event.target.value)}
                          className="tabular-nums text-base sm:text-[13px]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="qr-offset-y"
                          className="block text-[11px] font-medium text-[var(--text-muted)]"
                        >
                          Vertical (Y, mm)
                        </label>
                        <Input
                          id="qr-offset-y"
                          type="number"
                          inputMode="decimal"
                          min={QR_OFFSET_MIN_MM}
                          max={QR_OFFSET_MAX_MM}
                          step={0.5}
                          value={offsetYInput}
                          onChange={(event) => handleOffsetChange("offsetYMm", event.target.value)}
                          onBlur={(event) => handleOffsetBlur("offsetYMm", event.target.value)}
                          className="tabular-nums text-base sm:text-[13px]"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Só na impressão ({QR_OFFSET_MIN_MM} a +{QR_OFFSET_MAX_MM} mm; valores altos podem recortar a borda).
                      </p>
                      {hasOffset && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleResetOffsets}
                          className="shrink-0 h-7 px-2 text-xs"
                        >
                          Zerar
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Cores da etiqueta
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "bw", label: "P&B" },
                      { value: "color", label: "Colorido" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.value}
                      type="button"
                      aria-pressed={settings.colorMode === mode.value}
                      onClick={() =>
                        updateSettings({ colorMode: mode.value as QrLabelColorMode })
                      }
                      className={cn(
                        "t-press h-9 rounded-lg border text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                        settings.colorMode === mode.value
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                          : "border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      )}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {settings.colorMode === "color" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="qr-accent-color"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Cor primária
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="qr-accent-color"
                      type="color"
                      value={settings.accentColor}
                      onChange={(event) =>
                        updateSettings({ accentColor: event.target.value })
                      }
                      className="h-9 w-12 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] p-1 cursor-pointer"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => updateSettings({ accentColor: DEFAULT_COLOR_ACCENT })}
                    >
                      Padrão
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-3">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Elementos da etiqueta
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[var(--text-primary)]">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.showCenterIcon}
                    onChange={(event) =>
                      updateSettings({ showCenterIcon: event.target.checked })
                    }
                    className="size-4 rounded border border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Ícone central no QR</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.showHeader}
                    onChange={(event) =>
                      updateSettings({ showHeader: event.target.checked })
                    }
                    className="size-4 rounded border border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Cabeçalho / Marca</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.showCallout}
                    onChange={(event) =>
                      updateSettings({ showCallout: event.target.checked })
                    }
                    className="size-4 rounded border border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Faixa de chamada</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.showInstructions}
                    onChange={(event) =>
                      updateSettings({ showInstructions: event.target.checked })
                    }
                    className="size-4 rounded border border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Instruções rápidas</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.showFooterMeta}
                    onChange={(event) =>
                      updateSettings({ showFooterMeta: event.target.checked })
                    }
                    className="size-4 rounded border border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>Rodapé (Nome · Setor · IP)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={settings.showFooterUrl}
                    onChange={(event) =>
                      updateSettings({ showFooterUrl: event.target.checked })
                    }
                    className="size-4 rounded border border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>URL curta no rodapé</span>
                </label>

                {settings.printMedia === "a4" && (
                  <label className="flex items-center gap-2 cursor-pointer select-none sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={settings.a4CutBorder}
                      onChange={(event) =>
                        updateSettings({ a4CutBorder: event.target.checked })
                      }
                      className="size-4 rounded border border-[var(--border)] accent-[var(--accent)]"
                    />
                    <span>Borda pontilhada para recorte (A4)</span>
                  </label>
                )}
              </div>

              {(settings.showHeader || settings.showCallout) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                  {settings.showHeader && (
                    <div className="space-y-1">
                      <label
                        htmlFor="qr-header-text"
                        className="block text-[11px] font-medium text-[var(--text-muted)]"
                      >
                        Texto do cabeçalho
                      </label>
                      <Input
                        id="qr-header-text"
                        type="text"
                        value={settings.headerText}
                        onChange={(event) =>
                          updateSettings({ headerText: event.target.value })
                        }
                        placeholder="FastPrinter"
                        className="text-base sm:text-[13px]"
                      />
                    </div>
                  )}

                  {settings.showCallout && (
                    <div className="space-y-1">
                      <label
                        htmlFor="qr-callout-text"
                        className="block text-[11px] font-medium text-[var(--text-muted)]"
                      >
                        Texto da chamada
                      </label>
                      <Input
                        id="qr-callout-text"
                        type="text"
                        value={settings.calloutText}
                        onChange={(event) =>
                          updateSettings({ calloutText: event.target.value })
                        }
                        placeholder="Escaneie para suporte & histórico"
                        className="text-base sm:text-[13px]"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="qr-base-url"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                URL base da etiqueta
              </label>
              <Input
                id="qr-base-url"
                type="url"
                maxLength={256}
                value={settings.baseUrl}
                onChange={(event) => updateSettings({ baseUrl: event.target.value })}
                placeholder="http://192.168.0.10:3000"
                className="font-mono text-base sm:text-[13px]"
              />
              {showLocalhostWarning && (
                <p className="flex items-start gap-1.5 text-[11px] text-[var(--status-warn)]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    URL aponta para localhost. Para leitura por celular na rede local, informe
                    o IP ou domínio do servidor.
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
        {settings.printMedia === "thermal" && (
          <p className="text-[11px] text-[var(--text-muted)] text-center sm:text-right leading-snug pt-1">
            No diálogo do Windows: papel {sizeSpec.widthMm}×{sizeSpec.heightMm} mm, Margens: Nenhuma, Escala: 100% e sem Cabeçalhos/rodapés.
          </p>
        )}
      </Modal>

      {printModeActive &&
        validPrinters.length > 0 &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="qr-print-root" aria-hidden="true">
            {settings.printMedia === "thermal" ? (
              validPrinters.map((item) => (
                <div
                  key={item.id}
                  className="qr-print-item"
                  style={{
                    width: `${sizeSpec.widthMm}mm`,
                    height: `${sizeSpec.heightMm}mm`,
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      transform: hasOffset
                        ? `translate(${settings.offsetXMm}mm, ${settings.offsetYMm}mm)`
                        : undefined,
                    }}
                  >
                    <QrLabelSvg
                      printer={item}
                      settings={settings}
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "block",
                      }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <div className="qr-print-a4-grid">
                {validPrinters.map((item) => (
                  <div
                    key={item.id}
                    className="qr-print-a4-item"
                    style={{
                      width: `${sizeSpec.widthMm}mm`,
                      height: `${sizeSpec.heightMm}mm`,
                      border: settings.a4CutBorder ? "0.3mm dashed #94A3B8" : "none",
                    }}
                  >
                    <QrLabelSvg
                      printer={item}
                      settings={settings}
                      style={{
                        width: "100%",
                        height: "100%",
                        display: "block",
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
}
