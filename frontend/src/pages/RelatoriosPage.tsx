import type { Printer, Recarga, Manutencao, PrinterStatus } from "../types";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { KpiCard } from "../components/ui/KpiCard";
import { StatusBadge } from "../components/ui/StatusBadge";

interface RelatoriosPageProps {
  printers: Printer[];
  recargas: Recarga[];
  manutencoes: Manutencao[];
}

export function RelatoriosPage({ printers, recargas, manutencoes }: RelatoriosPageProps) {
  const countStatus = (status: PrinterStatus) =>
    printers.filter((p) => p.status === status).length;

  const kpis = [
    { label: "Total de impressoras", value: printers.length },
    { label: "Recargas no mês", value: recargas.length },
    { label: "Manutenções no mês", value: manutencoes.length },
  ];

  const statuses: PrinterStatus[] = ["excelente", "bom", "ruim", "critico"];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="grid grid-cols-3 max-md:grid-cols-1 gap-4">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} label={kpi.label} value={kpi.value} />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Resumo por status</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="text-left py-2.5 px-5 font-medium">Status</th>
                  <th className="text-left py-2.5 px-5 font-medium">Quantidade</th>
                </tr>
              </thead>
              <tbody>
                {statuses.map((status) => (
                  <tr
                    key={status}
                    className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                  >
                    <td className="py-2.5 px-5">
                      <StatusBadge status={status} />
                    </td>
                    <td className="py-2.5 px-5 tabular-nums font-medium text-[var(--text-primary)]">
                      {countStatus(status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
