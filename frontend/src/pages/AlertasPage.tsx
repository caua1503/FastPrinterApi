import type { Alerta } from "../types";
import { statusColors } from "../data/mockData";
import { cn } from "../lib/utils";
import { Card, CardHeader, CardTitle, CardContent } from "../components/ui/card";
import { EmptyState } from "../components/ui/EmptyState";

interface AlertasPageProps {
  alertas: Alerta[];
}

export function AlertasPage({ alertas }: AlertasPageProps) {
  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle>Central de alertas e notificações</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {alertas.length === 0 ? (
          <EmptyState message="Nenhum alerta ativo no sistema." />
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {alertas.map((a, idx) => {
              const colorDot = statusColors[a.tipo]?.dot || "bg-[var(--text-muted)]";
              return (
                <div
                  key={idx}
                  className="flex items-start gap-3.5 px-5 py-3.5 hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <span className={cn("w-2 h-2 rounded-full mt-1.5 shrink-0", colorDot)} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] text-[var(--text-primary)] leading-snug">
                      {a.texto}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums mt-1">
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
  );
}
