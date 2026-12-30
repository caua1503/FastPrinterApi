import { forwardRef, useMemo } from "react";
import QRCode from "qrcode";
import type { PrinterApi } from "../../types";

export type QrLabelPreset = "minimal" | "complete";
export type QrLabelColorMode = "bw" | "color";
export type QrLabelSizeKey = "40x40" | "50x50" | "60x60" | "70x70" | "60x90" | "custom";
export type QrPrintMediaMode = "thermal" | "a4";

export const QR_LABEL_MIN_MM = 20;
export const QR_LABEL_MAX_MM = 150;
export const QR_OFFSET_MIN_MM = -15;
export const QR_OFFSET_MAX_MM = 15;

export interface QrLabelSizeSpec {
  key: QrLabelSizeKey;
  label: string;
  widthMm: number;
  heightMm: number;
}

export const QR_LABEL_SIZES: readonly QrLabelSizeSpec[] = [
  { key: "40x40", label: "40 × 40 mm", widthMm: 40, heightMm: 40 },
  { key: "50x50", label: "50 × 50 mm", widthMm: 50, heightMm: 50 },
  { key: "60x60", label: "60 × 60 mm", widthMm: 60, heightMm: 60 },
  { key: "70x70", label: "70 × 70 mm", widthMm: 70, heightMm: 70 },
  { key: "60x90", label: "60 × 90 mm", widthMm: 60, heightMm: 90 },
];

export interface QrLabelSettings {
  preset: QrLabelPreset;
  colorMode: QrLabelColorMode;
  accentColor: string;
  sizeKey: QrLabelSizeKey;
  customWidthMm: number;
  customHeightMm: number;
  offsetXMm: number;
  offsetYMm: number;
  printMedia: QrPrintMediaMode;
  a4CutBorder: boolean;
  showCenterIcon: boolean;
  showHeader: boolean;
  headerText: string;
  showCallout: boolean;
  calloutText: string;
  showInstructions: boolean;
  showFooterMeta: boolean;
  showFooterUrl: boolean;
  baseUrl: string;
}

const STORAGE_KEY = "fastprinter_qr_label_settings_v1";

export const DEFAULT_COLOR_ACCENT = "#1D4ED8";
const DEFAULT_COLOR_DARK = "#0F172A";
const PURE_BLACK = "#000000";
const PURE_WHITE = "#FFFFFF";
const MUTED_GRAY = "#475569";
const LIGHT_BORDER = "#CBD5E1";

export function getDefaultBaseUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "http://localhost:3000";
}

export function getPresetSettings(preset: QrLabelPreset): Pick<
  QrLabelSettings,
  | "preset"
  | "colorMode"
  | "sizeKey"
  | "showCenterIcon"
  | "showHeader"
  | "headerText"
  | "showCallout"
  | "calloutText"
  | "showInstructions"
  | "showFooterMeta"
  | "showFooterUrl"
> {
  if (preset === "complete") {
    return {
      preset: "complete",
      colorMode: "color",
      sizeKey: "60x90",
      showCenterIcon: true,
      showHeader: true,
      headerText: "FastPrinter",
      showCallout: true,
      calloutText: "Escaneie para suporte & histórico",
      showInstructions: true,
      showFooterMeta: true,
      showFooterUrl: true,
    };
  }
  return {
    preset: "minimal",
    colorMode: "bw",
    sizeKey: "50x50",
    showCenterIcon: true,
    showHeader: true,
    headerText: "FastPrinter",
    showCallout: false,
    calloutText: "Escaneie para suporte & histórico",
    showInstructions: false,
    showFooterMeta: false,
    showFooterUrl: false,
  };
}

function parseFiniteNumber(value: unknown): number | null {
  if (
    value === null ||
    typeof value === "boolean" ||
    (typeof value === "string" && value.trim() === "")
  ) {
    return null;
  }
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

export function clampDimensionMm(value: unknown, fallback: number): number {
  const numeric = parseFiniteNumber(value);
  if (numeric === null) return fallback;
  return Math.min(QR_LABEL_MAX_MM, Math.max(QR_LABEL_MIN_MM, Math.round(numeric)));
}

export function clampOffsetMm(value: unknown, fallback = 0): number {
  const numeric = parseFiniteNumber(value);
  if (numeric === null) return fallback;
  const clamped = Math.min(QR_OFFSET_MAX_MM, Math.max(QR_OFFSET_MIN_MM, numeric));
  const rounded = Math.round(clamped * 2) / 2;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function getDefaultQrLabelSettings(): QrLabelSettings {
  return {
    ...getPresetSettings("minimal"),
    customWidthMm: 70,
    customHeightMm: 70,
    offsetXMm: 0,
    offsetYMm: 0,
    accentColor: DEFAULT_COLOR_ACCENT,
    printMedia: "thermal",
    a4CutBorder: true,
    baseUrl: getDefaultBaseUrl(),
  };
}

export function loadQrLabelSettings(): QrLabelSettings {
  const defaults = getDefaultQrLabelSettings();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return defaults;
    }
    const record = parsed as Partial<QrLabelSettings>;
    const sizeKey: QrLabelSizeKey =
      record.sizeKey === "custom" || QR_LABEL_SIZES.some((s) => s.key === record.sizeKey)
        ? (record.sizeKey as QrLabelSizeKey)
        : defaults.sizeKey;
    return {
      preset: record.preset === "complete" ? "complete" : "minimal",
      colorMode: record.colorMode === "color" ? "color" : "bw",
      sizeKey,
      customWidthMm: clampDimensionMm(record.customWidthMm, defaults.customWidthMm),
      customHeightMm: clampDimensionMm(record.customHeightMm, defaults.customHeightMm),
      offsetXMm: clampOffsetMm(record.offsetXMm, defaults.offsetXMm),
      offsetYMm: clampOffsetMm(record.offsetYMm, defaults.offsetYMm),
      printMedia: record.printMedia === "a4" ? "a4" : "thermal",
      a4CutBorder:
        typeof record.a4CutBorder === "boolean" ? record.a4CutBorder : defaults.a4CutBorder,
      showCenterIcon:
        typeof record.showCenterIcon === "boolean"
          ? record.showCenterIcon
          : defaults.showCenterIcon,
      showHeader:
        typeof record.showHeader === "boolean" ? record.showHeader : defaults.showHeader,
      headerText:
        typeof record.headerText === "string" ? record.headerText : defaults.headerText,
      showCallout:
        typeof record.showCallout === "boolean" ? record.showCallout : defaults.showCallout,
      calloutText:
        typeof record.calloutText === "string" ? record.calloutText : defaults.calloutText,
      showInstructions:
        typeof record.showInstructions === "boolean"
          ? record.showInstructions
          : defaults.showInstructions,
      showFooterMeta:
        typeof record.showFooterMeta === "boolean"
          ? record.showFooterMeta
          : defaults.showFooterMeta,
      showFooterUrl:
        typeof record.showFooterUrl === "boolean"
          ? record.showFooterUrl
          : defaults.showFooterUrl,
      accentColor:
        typeof record.accentColor === "string" && /^#[0-9a-fA-F]{6}$/.test(record.accentColor)
          ? record.accentColor
          : defaults.accentColor,
      baseUrl:
        typeof record.baseUrl === "string" && record.baseUrl.trim()
          ? record.baseUrl.trim()
          : defaults.baseUrl,
    };
  } catch {
    return defaults;
  }
}

export function saveQrLabelSettings(settings: QrLabelSettings): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode errors.
  }
}

export function getSizeSpec(
  sizeKey: QrLabelSizeKey,
  customWidthMm = 70,
  customHeightMm = 70
): QrLabelSizeSpec {
  if (sizeKey === "custom") {
    const widthMm = clampDimensionMm(customWidthMm, 70);
    const heightMm = clampDimensionMm(customHeightMm, 70);
    return {
      key: "custom",
      label: `${widthMm} × ${heightMm} mm`,
      widthMm,
      heightMm,
    };
  }
  return QR_LABEL_SIZES.find((item) => item.key === sizeKey) ?? QR_LABEL_SIZES[1]!;
}

export function buildPublicQrUrl(baseUrl: string, qrToken: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "") || getDefaultBaseUrl();
  return `${cleanBase}/p/${encodeURIComponent(qrToken)}`;
}

function formatShortUrl(fullUrl: string): string {
  return fullUrl.replace(/^https?:\/\//i, "");
}

function buildPrinterMetaLine(printer: PrinterApi): string {
  const parts = [printer.name, printer.department_id.name];
  const endpoint = printer.ip?.trim() || printer.host_name?.trim();
  if (endpoint) {
    parts.push(endpoint);
  }
  return parts.join(" · ");
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

interface QrMatrix {
  size: number;
  pathData: string;
  cutStart: number;
  cutModules: number;
}

function generateQrMatrix(
  url: string,
  fallbackUrl: string,
  reserveCenter: boolean
): QrMatrix {
  let qr: ReturnType<typeof QRCode.create>;
  try {
    qr = QRCode.create(url, { errorCorrectionLevel: "H" });
  } catch {
    qr = QRCode.create(fallbackUrl, { errorCorrectionLevel: "H" });
  }
  const size = qr.modules.size;
  const data = qr.modules.data;

  let cutModules = 0;
  let cutStart = 0;
  let cutEnd = -1;

  if (reserveCenter) {
    cutModules = Math.round(size * 0.2);
    if (cutModules % 2 === 0) cutModules += 1;
    cutModules = Math.max(5, Math.min(cutModules, Math.floor(size * 0.23)));
    if (cutModules % 2 === 0) cutModules -= 1;
    cutStart = Math.floor((size - cutModules) / 2);
    cutEnd = cutStart + cutModules - 1;
  }

  const commands: string[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (
        reserveCenter &&
        row >= cutStart &&
        row <= cutEnd &&
        col >= cutStart &&
        col <= cutEnd
      ) {
        continue;
      }
      if (data[row * size + col]) {
        commands.push(`M${col},${row}h1v1h-1z`);
      }
    }
  }

  return {
    size,
    pathData: commands.join(""),
    cutStart,
    cutModules,
  };
}

export interface QrLabelSvgProps {
  printer: PrinterApi;
  settings: QrLabelSettings;
  className?: string;
  style?: React.CSSProperties;
}

export const QrLabelSvg = forwardRef<SVGSVGElement, QrLabelSvgProps>(
  function QrLabelSvg({ printer, settings, className, style }, ref) {
    const sizeSpec = getSizeSpec(
      settings.sizeKey,
      settings.customWidthMm,
      settings.customHeightMm
    );
    const fullUrl = useMemo(
      () => buildPublicQrUrl(settings.baseUrl, printer.qr_token),
      [settings.baseUrl, printer.qr_token]
    );
    const fallbackUrl = useMemo(
      () => buildPublicQrUrl(getDefaultBaseUrl(), printer.qr_token),
      [printer.qr_token]
    );
    const matrix = useMemo(
      () => generateQrMatrix(fullUrl, fallbackUrl, settings.showCenterIcon),
      [fullUrl, fallbackUrl, settings.showCenterIcon]
    );

    const vbW = sizeSpec.widthMm * 10;
    const vbH = sizeSpec.heightMm * 10;
    const isMinimalPreset = settings.preset === "minimal";
    const pad = Math.round(Math.min(vbW, vbH) * (isMinimalPreset ? 0.025 : 0.055));
    const contentW = vbW - pad * 2;

    const isColor = settings.colorMode === "color";
    const ink = isColor ? DEFAULT_COLOR_DARK : PURE_BLACK;
    const accent = isColor ? settings.accentColor : PURE_BLACK;
    const muted = isColor ? MUTED_GRAY : PURE_BLACK;
    const hairline = isColor ? LIGHT_BORDER : PURE_BLACK;

    const showHeader = settings.showHeader && Boolean(settings.headerText.trim());
    const showCallout = settings.showCallout && Boolean(settings.calloutText.trim());
    const showInstructions = settings.showInstructions;
    const showFooterMeta = settings.showFooterMeta;
    const showFooterUrl = settings.showFooterUrl;
    const hasFooter = showFooterMeta || showFooterUrl;

    const headerHeight = showHeader ? Math.round(vbW * 0.11) : 0;
    const calloutHeight = showCallout ? Math.round(vbW * 0.085) : 0;
    const instructionsHeight = showInstructions ? Math.round(vbW * 0.24) : 0;
    const footerMetaHeight = showFooterMeta ? Math.round(vbW * 0.068) : 0;
    const footerUrlHeight = showFooterUrl ? Math.round(vbW * 0.055) : 0;
    const footerHeight = hasFooter ? footerMetaHeight + footerUrlHeight + 10 : 0;

    const gap = Math.round(vbW * (isMinimalPreset ? 0.02 : 0.025));
    const topUsed =
      pad +
      (showHeader ? headerHeight + gap : 0) +
      (showCallout ? calloutHeight + gap : 0);
    const bottomUsed =
      pad +
      (showInstructions ? instructionsHeight + gap : 0) +
      (hasFooter ? footerHeight + gap : 0);

    const availQrH = Math.max(120, vbH - topUsed - bottomUsed);
    const qrBoxSize = Math.min(contentW, availQrH);
    const qrX = (vbW - qrBoxSize) / 2;
    const qrY = topUsed + (availQrH - qrBoxSize) / 2;
    const moduleScale = qrBoxSize / matrix.size;

    const centerBoxX = qrX + matrix.cutStart * moduleScale;
    const centerBoxY = qrY + matrix.cutStart * moduleScale;
    const centerBoxSize = matrix.cutModules * moduleScale;
    const iconInset = centerBoxSize * 0.12;
    const iconSize = centerBoxSize - iconInset * 2;

    const headerY = pad;
    const calloutY = headerY + (showHeader ? headerHeight + gap : 0);
    const instructionsY = qrY + qrBoxSize + gap;
    const footerY = vbH - pad - footerHeight;

    const metaLine = truncateText(buildPrinterMetaLine(printer), 42);
    const shortUrl = truncateText(formatShortUrl(fullUrl), 44);

    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${vbW} ${vbH}`}
        role="img"
        aria-label={`Etiqueta QR Code para ${printer.name}`}
        className={className}
        style={style}
        shapeRendering="crispEdges"
      >
        <rect x={0} y={0} width={vbW} height={vbH} fill={PURE_WHITE} />

        {showHeader && (
          <g shapeRendering="geometricPrecision">
            {(() => {
              const fontSize = Math.round(headerHeight * 0.52);
              const iconBox = Math.round(headerHeight * 0.56);
              const text = truncateText(settings.headerText.trim(), 22);
              const approxTextW = text.length * fontSize * 0.58;
              const totalW = iconBox + 10 + approxTextW;
              const startX = (vbW - totalW) / 2;
              const centerY = headerY + headerHeight / 2;
              const iconY = centerY - iconBox / 2;
              return (
                <>
                  <g
                    transform={`translate(${startX}, ${iconY}) scale(${iconBox / 24})`}
                    fill="none"
                    stroke={accent}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9V3h12v6" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="7" rx="1" />
                  </g>
                  <text
                    x={startX + iconBox + 10}
                    y={centerY + fontSize * 0.34}
                    fill={ink}
                    fontSize={fontSize}
                    fontWeight={700}
                    fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
                    letterSpacing="-0.02em"
                  >
                    {text}
                  </text>
                </>
              );
            })()}
          </g>
        )}

        {showCallout && (
          <g shapeRendering="geometricPrecision">
            <rect
              x={pad}
              y={calloutY}
              width={contentW}
              height={calloutHeight}
              rx={8}
              fill={isColor ? "#EFF6FF" : PURE_WHITE}
              stroke={isColor ? accent : PURE_BLACK}
              strokeWidth={isColor ? 1.5 : 2}
            />
            <text
              x={vbW / 2}
              y={calloutY + calloutHeight / 2 + Math.round(calloutHeight * 0.14)}
              textAnchor="middle"
              fill={isColor ? accent : PURE_BLACK}
              fontSize={Math.round(calloutHeight * 0.42)}
              fontWeight={600}
              fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
            >
              {truncateText(settings.calloutText.trim(), 38)}
            </text>
          </g>
        )}

        <g transform={`translate(${qrX}, ${qrY}) scale(${moduleScale})`}>
          <path d={matrix.pathData} fill={ink} />
        </g>

        {settings.showCenterIcon && matrix.cutModules > 0 && (
          <g
            transform={`translate(${centerBoxX + iconInset}, ${centerBoxY + iconInset}) scale(${iconSize / 24})`}
            shapeRendering="geometricPrecision"
            fill="none"
            stroke={accent}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6 9V3h12v6" />
            <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
            <rect x="6" y="14" width="12" height="7" rx="1" />
            <circle cx="17.5" cy="12" r="0.8" fill={accent} stroke="none" />
          </g>
        )}

        {showInstructions && (
          <g shapeRendering="geometricPrecision">
            {[
              "• Consulte última recarga e manutenção",
              "• Solicite recarga ou suporte técnico",
              "• Check-in rápido para equipe técnica",
            ].map((line, index) => {
              const fontSize = Math.round(vbW * 0.036);
              const lineStep = Math.round(instructionsHeight / 3);
              return (
                <text
                  key={line}
                  x={pad + 6}
                  y={instructionsY + lineStep * index + Math.round(lineStep * 0.72)}
                  fill={muted}
                  fontSize={fontSize}
                  fontWeight={500}
                  fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
                >
                  {line}
                </text>
              );
            })}
          </g>
        )}

        {hasFooter && (
          <g shapeRendering="geometricPrecision">
            <line
              x1={pad}
              y1={footerY}
              x2={vbW - pad}
              y2={footerY}
              stroke={hairline}
              strokeWidth={1.5}
            />
            {showFooterMeta && (
              <text
                x={vbW / 2}
                y={footerY + footerMetaHeight}
                textAnchor="middle"
                fill={ink}
                fontSize={Math.round(vbW * 0.038)}
                fontWeight={600}
                fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
              >
                {metaLine}
              </text>
            )}
            {showFooterUrl && (
              <text
                x={vbW / 2}
                y={
                  footerY +
                  (showFooterMeta ? footerMetaHeight : 0) +
                  footerUrlHeight +
                  4
                }
                textAnchor="middle"
                fill={muted}
                fontSize={Math.round(vbW * 0.03)}
                fontWeight={500}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
              >
                {shortUrl}
              </text>
            )}
          </g>
        )}
      </svg>
    );
  }
);

export function serializeQrLabelSvg(svgEl: SVGSVGElement): string {
  const serializer = new XMLSerializer();
  const raw = serializer.serializeToString(svgEl);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${raw}`;
}

export async function renderQrLabelToPngDataUrl(
  svgEl: SVGSVGElement,
  widthMm: number,
  heightMm: number,
  dpi = 300
): Promise<string> {
  const pxWidth = Math.max(300, Math.round((widthMm / 25.4) * dpi));
  const pxHeight = Math.max(300, Math.round((heightMm / 25.4) * dpi));
  const svgMarkup = serializeQrLabelSvg(svgEl);
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Falha ao renderizar etiqueta PNG."));
      image.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = pxWidth;
    canvas.height = pxHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Contexto 2D indisponível para exportação PNG.");
    }
    ctx.fillStyle = PURE_WHITE;
    ctx.fillRect(0, 0, pxWidth, pxHeight);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, pxWidth, pxHeight);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
