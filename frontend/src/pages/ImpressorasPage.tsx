import { useState, useMemo } from "react";
import { Search, Plus } from "lucide-react";
import type { Printer } from "../types";
import { statusColors } from "../data/mockData";
import { cn } from "../lib/utils";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { StatusDot } from "../components/ui/StatusBadge";
import { EmptyState } from "../components/ui/EmptyState";

interface ImpressorasPageProps {
  printers: Printer[];
  onAddPrinter?: () => void;
}

export function ImpressorasPage({ printers, onAddPrinter }: ImpressorasPageProps) {
  const [searchTerm, setSearchTerm] = useState("");

  const filteredPrinters = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return printers;
    return printers.filter(
      (p) =>
        p.nome.toLowerCase().includes(term) ||
        p.setor.toLowerCase().includes(term) ||
        p.local.toLowerCase().includes(term) ||
        p.modelo.toLowerCase().includes(term)
    );
  }, [printers, searchTerm]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar impressora..."
            aria-label="Buscar impressora"
            className="pl-9"
          />
        </div>
        <Button
          variant="primary"
          onClick={onAddPrinter || (() => alert("Modal de cadastro de impressora"))}
        >
          <Plus className="w-4 h-4" />
          <span>Nova impressora</span>
        </Button>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
        {filteredPrinters.map((p) => {
          const levelWidth = Math.min(100, Math.max(0, p.nivel));
          const levelColor = statusColors[p.status]?.dot ?? "bg-[var(--text-muted)]";

          return (
            <Card
              key={p.id}
              className="p-5 hover:border-[var(--text-muted)]/50 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2
                    className="text-sm font-semibold text-[var(--text-primary)] truncate"
                    title={p.nome}
                  >
                    {p.nome}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                    {p.modelo} · {p.setor}
                  </p>
                </div>
                <StatusDot status={p.status} className="shrink-0 mt-0.5" />
              </div>

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[var(--text-muted)]">{p.insumo}</span>
                  <span className="font-medium text-[var(--text-primary)] tabular-nums">
                    {p.nivel}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className={cn("h-full rounded-full transition-all", levelColor)}
                    style={{ width: `${levelWidth}%` }}
                  />
                </div>
              </div>

              <div className="border-t border-[var(--border-subtle)] mt-4 pt-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Previsão</span>
                  <span className="text-[var(--text-primary)] font-medium tabular-nums">
                    {p.previsao}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Última recarga</span>
                  <span className="text-[var(--text-secondary)] tabular-nums">
                    {p.ultimaRecarga}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Última manutenção</span>
                  <span className="text-[var(--text-secondary)] tabular-nums">
                    {p.ultimaManutencao}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Última verificação</span>
                  <span className="text-[var(--text-secondary)] tabular-nums">
                    {p.ultimaVerificacao}
                  </span>
                </div>
              </div>
            </Card>
          );
        })}

        {filteredPrinters.length === 0 && (
          <Card className="col-span-full">
            <EmptyState
              message={
                searchTerm.trim()
                  ? `Nenhuma impressora encontrada para "${searchTerm}".`
                  : "Nenhuma impressora cadastrada."
              }
            />
          </Card>
        )}
      </div>
    </div>
  );
}
