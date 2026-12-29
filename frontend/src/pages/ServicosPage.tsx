import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useRouter } from "../context/RouterContext";
import { initialPrintersApi } from "../data/mockData";
import { listPrinters } from "../services/printers";
import type { PrinterApi } from "../types";
import { UnderlineTabs, type TabItem } from "../components/ui/Tabs";
import { ManutencoesPage } from "./ManutencoesPage";
import { RecargasPage } from "./RecargasPage";

export type ServiceTab = "recargas" | "lixeira" | "manutencoes" | "visitas";

const SERVICE_TABS: TabItem<ServiceTab>[] = [
  { value: "recargas", label: "Recargas / Trocas" },
  { value: "lixeira", label: "Limpeza de lixeira" },
  { value: "manutencoes", label: "Manutenções" },
  { value: "visitas", label: "Visitas técnicas" },
];

function parseTab(value: string | null): ServiceTab {
  if (value === "lixeira" || value === "manutencoes" || value === "visitas") {
    return value;
  }
  return "recargas";
}

function parsePrinterId(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function ServicosPage() {
  const { searchParams, navigateToPage } = useRouter();
  const activeTab = parseTab(searchParams.get("tab"));
  const printerIdFilter = parsePrinterId(searchParams.get("impressora"));

  const [printers, setPrinters] = useState<PrinterApi[]>(() =>
    isPreviewMode ? initialPrintersApi : []
  );

  useEffect(() => {
    if (isPreviewMode || printerIdFilter === null) return;
    const controller = new AbortController();
    listPrinters(undefined, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setPrinters(items);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [printerIdFilter]);

  const filteredPrinterName = useMemo(() => {
    if (printerIdFilter === null) return null;
    return (
      printers.find((printer) => printer.id === printerIdFilter)?.name ??
      `Impressora #${printerIdFilter}`
    );
  }, [printerIdFilter, printers]);

  const handleTabChange = useCallback(
    (nextTab: ServiceTab) => {
      navigateToPage("servicos", {
        replace: true,
        query: {
          tab: nextTab,
          impressora: printerIdFilter ?? undefined,
        },
      });
    },
    [navigateToPage, printerIdFilter]
  );

  const handlePrinterFilterChange = useCallback(
    (nextId: number | null) => {
      navigateToPage("servicos", {
        replace: true,
        query: {
          tab: activeTab,
          impressora: nextId ?? undefined,
        },
      });
    },
    [activeTab, navigateToPage]
  );

  const clearPrinterFilter = useCallback(() => {
    handlePrinterFilterChange(null);
  }, [handlePrinterFilterChange]);

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <UnderlineTabs
          ariaLabel="Categorias de serviços operacionais"
          items={SERVICE_TABS}
          value={activeTab}
          onChange={handleTabChange}
        />

        {printerIdFilter !== null && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
              <span className="min-w-0 truncate">
                Impressora:{" "}
                <strong className="font-medium text-[var(--text-primary)]">
                  {filteredPrinterName}
                </strong>
              </span>
              <button
                type="button"
                onClick={clearPrinterFilter}
                aria-label="Limpar filtro de impressora"
                className="t-press inline-flex size-6 sm:size-5 -mr-1 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          </div>
        )}
      </div>

      {activeTab === "recargas" && (
        <RecargasPage
          printerFilterId={printerIdFilter}
          onPrinterFilterChange={handlePrinterFilterChange}
        />
      )}

      {activeTab === "lixeira" && (
        <ManutencoesPage
          embedded
          forcedTab="trash"
          printerFilterId={printerIdFilter}
          onPrinterFilterChange={handlePrinterFilterChange}
        />
      )}

      {activeTab === "manutencoes" && (
        <ManutencoesPage
          embedded
          forcedTab="maintenance"
          printerFilterId={printerIdFilter}
          onPrinterFilterChange={handlePrinterFilterChange}
        />
      )}

      {activeTab === "visitas" && (
        <ManutencoesPage
          embedded
          forcedTab="visits"
          printerFilterId={printerIdFilter}
          onPrinterFilterChange={handlePrinterFilterChange}
        />
      )}
    </div>
  );
}
