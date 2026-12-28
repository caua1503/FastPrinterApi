import { useState, useMemo } from "react";
import { Search, Plus } from "lucide-react";
import type { Recarga } from "../types";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Badge } from "../components/ui/StatusBadge";
import { EmptyState } from "../components/ui/EmptyState";

interface RecargasPageProps {
  recargas: Recarga[];
  onAddRecarga?: () => void;
}

export function RecargasPage({ recargas, onAddRecarga }: RecargasPageProps) {
  const [searchTerm, setSearchTerm] = useState("");

  const filtered = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return recargas;
    return recargas.filter(
      (r) =>
        r.nome.toLowerCase().includes(term) ||
        r.tipo.toLowerCase().includes(term) ||
        r.insumo.toLowerCase().includes(term)
    );
  }, [recargas, searchTerm]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar recarga..."
            aria-label="Buscar recarga"
            className="pl-9"
          />
        </div>
        <Button
          variant="primary"
          onClick={onAddRecarga || (() => alert("Modal para registrar recarga"))}
        >
          <Plus />
          <span>Registrar recarga</span>
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <EmptyState message="Nenhuma recarga encontrada." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      ID
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Nome
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Data
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Tipo Insumo
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Insumo
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        {r.id}
                      </td>
                      <td className="py-3 px-4 font-medium text-[var(--text-primary)]">{r.nome}</td>
                      <td className="py-3 px-4 text-[var(--text-secondary)] tabular-nums">
                        {r.data}
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone="neutral">{r.tipo}</Badge>
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">{r.insumo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
