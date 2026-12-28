import type { Printer, Recarga, Alerta, PrinterStatus } from "../types";
import { statusColors } from "../data/mockData";
import { cn } from "../lib/utils";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/card";
import { KpiCard } from "../components/ui/KpiCard";
import { EmptyState } from "../components/ui/EmptyState";
import type { StatusTone } from "../components/ui/StatusBadge";

interface DashboardPageProps {
  printers: Printer[];
  recargas: Recarga[];
  alertas: Alerta[];
}

export function DashboardPage({ printers, recargas, alertas }: DashboardPageProps) {
  const countStatus = (status: PrinterStatus) =>
    printers.filter((p) => p.status === status).length;

  const statusCards: { key: PrinterStatus; label: string; count: number; tone: StatusTone }[] = [
    { key: "excelente", label: "Excelentes", count: countStatus("excelente"), tone: "ok" },
    { key: "bom", label: "Bom", count: countStatus("bom"), tone: "info" },
    { key: "ruim", label: "Ruim", count: countStatus("ruim"), tone: "warn" },
    { key: "critico", label: "Crítico", count: countStatus("critico"), tone: "danger" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-4 max-md:grid-cols-2 gap-4">
        {statusCards.map((card) => (
          <KpiCard
            key={card.key}
            label={card.label}
            value={card.count}
            tone={card.tone}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Últimas recargas</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {recargas.length === 0 ? (
              <EmptyState message="Nenhuma recarga registrada ainda." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] border-collapse">
                  <thead>
                    <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                      <th className="text-left py-2.5 px-5 font-medium">ID</th>
                      <th className="text-left py-2.5 px-3 font-medium">Nome</th>
                      <th className="text-left py-2.5 px-3 font-medium">Data</th>
                      <th className="text-left py-2.5 px-3 font-medium">Tipo insumo</th>
                      <th className="text-left py-2.5 px-5 font-medium">Insumo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recargas.slice(0, 5).map((r) => (
                      <tr
                        key={r.id}
                        className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                      >
                        <td className="py-3 px-5 font-mono text-xs text-[var(--text-muted)] tabular-nums">
                          {r.id}
                        </td>
                        <td className="py-3 px-3 font-medium text-[var(--text-primary)]">
                          {r.nome}
                        </td>
                        <td className="py-3 px-3 tabular-nums text-[var(--text-secondary)]">
                          {r.data}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">{r.tipo}</td>
                        <td className="py-3 px-5 text-[var(--text-secondary)]">{r.insumo}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Alertas recentes</CardTitle>
          </CardHeader>
          <CardContent>
            {alertas.length === 0 ? (
              <EmptyState message="Nenhum alerta recente no momento." />
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {alertas.slice(0, 4).map((a, idx) => {
                  const colorDot = statusColors[a.tipo]?.dot ?? "bg-[var(--text-muted)]";
                  return (
                    <div key={idx} className="flex gap-3 py-3 first:pt-0 last:pb-0 items-start">
                      <span className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0", colorDot)} />
                      <div className="min-w-0">
                        <div className="text-[13px] text-[var(--text-primary)] leading-snug">
                          {a.texto}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] tabular-nums mt-0.5">
                          {a.tempo}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
