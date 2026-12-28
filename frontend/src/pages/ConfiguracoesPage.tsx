import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Input, NativeSelect } from "../components/ui/input";

export function ConfiguracoesPage() {
  const [username, setUsername] = useState("admin");
  const [email, setEmail] = useState("admin@empresa.com");
  const [threshold, setThreshold] = useState(20);
  const [frequency, setFrequency] = useState("Tempo real");
  const [saved, setSaved] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleSave = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (timerRef.current) clearTimeout(timerRef.current);
    setSaved(true);
    timerRef.current = setTimeout(() => setSaved(false), 3000);
  };

  return (
    <Card className="max-w-xl">
      <CardContent className="p-6">
        <form onSubmit={handleSave} className="space-y-6">
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] pb-2.5 border-b border-[var(--border-subtle)] text-left">
              Perfil
            </h2>
            <div className="space-y-3.5 max-w-sm">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="config-username"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  Nome de usuário
                </label>
                <Input
                  id="config-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="config-email"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  E-mail
                </label>
                <Input
                  id="config-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] pb-2.5 border-b border-[var(--border-subtle)] text-left">
              Notificações
            </h2>
            <div className="space-y-3.5 max-w-sm">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="config-threshold"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  Alertar quando nível de insumo for menor que (%)
                </label>
                <Input
                  id="config-threshold"
                  type="number"
                  min={1}
                  max={100}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="tabular-nums"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="config-frequency"
                  className="text-xs font-medium text-[var(--text-secondary)]"
                >
                  Frequência de verificação
                </label>
                <NativeSelect
                  id="config-frequency"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                >
                  <option value="Tempo real">Tempo real</option>
                  <option value="A cada hora">A cada hora</option>
                  <option value="Diariamente">Diariamente</option>
                </NativeSelect>
              </div>
            </div>
          </section>

          <div className="pt-2 flex items-center gap-3">
            <Button type="submit">Salvar alterações</Button>
            {saved && (
              <span
                role="status"
                className="text-xs font-medium text-[var(--status-ok)] t-text-swap"
              >
                Alterações salvas com sucesso!
              </span>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
