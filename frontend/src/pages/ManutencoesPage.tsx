import { useState, useMemo } from "react";
import { Search, Plus } from "lucide-react";
import type { Manutencao } from "../types";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Badge, type StatusTone } from "../components/ui/StatusBadge";
import { EmptyState } from "../components/ui/EmptyState";

interface ManutencoesPageProps {
  manutencoes: Manutencao[];
  onAddManutencao?: () => void;
}

const manutencaoStatusTone: Record<string, StatusTone> = {
  "Concluída": "ok",
  "Em andamento": "warn",
  "Agendada": "info",
};

export function ManutencoesPage({ manutencoes, onAddManutencao }: ManutencoesPageProps) {
  const [searchTerm, setSearchTerm] = useState("");

  const filtered = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return manutencoes;
    return manutencoes.filter(
      (m) =>
        m.nome.toLowerCase().includes(term) ||
        m.tipo.toLowerCase().includes(term) ||
        m.tecnico.toLowerCase().includes(term) ||
        m.status.toLowerCase().includes(term)
    );
  }, [manutencoes, searchTerm]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar manutenção..."
            aria-label="Buscar manutenção"
            className="pl-9"
          />
        </div>
        <Button
          variant="primary"
          onClick={onAddManutencao || (() => alert("Modal para agendar manutenção"))}
        >
          <Plus />
          <span>Agendar manutenção</span>
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <EmptyState message="Nenhuma manutenção encontrada." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      ID
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Impressora
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Tipo
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Data
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Técnico
                    </th>
                    <th className="text-left py-2.5 px-4 text-xs font-medium text-[var(--text-muted)]">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((m) => (
                    <tr
                      key={m.id}
                      className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                        {m.id}
                      </td>
                      <td className="py-3 px-4 font-medium text-[var(--text-primary)]">{m.nome}</td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">{m.tipo}</td>
                      <td className="py-3 px-4 text-[var(--text-secondary)] tabular-nums">
                        {m.data}
                      </td>
                      <td className="py-3 px-4 text-[var(--text-secondary)]">{m.tecnico}</td>
                      <td className="py-3 px-4">
                        <Badge tone={manutencaoStatusTone[m.status] ?? "neutral"} dot>
                          {m.status}
                        </Badge>
                      </td>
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
