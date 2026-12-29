import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Printer } from "lucide-react";
import { FirstAccessModal } from "../components/auth/FirstAccessModal";
import { Button } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Badge } from "../components/ui/StatusBadge";
import { ThemeSwitcher } from "../components/ui/ThemeSwitcher";
import { useAuth } from "../context/AuthContext";
import { sanitizeInternalRedirect, useRouter } from "../context/RouterContext";
import { ApiError } from "../services/api";

export function LoginPage() {
  const { login, isPreview } = useAuth();
  const { navigate, searchParams } = useRouter();
  const redirectTarget = sanitizeInternalRedirect(searchParams.get("redirect"));

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPreviewFirstAccess, setShowPreviewFirstAccess] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError("Informe usuário e senha para entrar.");
      return;
    }

    setIsSubmitting(true);
    try {
      const authUser = await login(trimmedUsername, password, remember);
      if (!authUser.first_access) {
        navigate(redirectTarget ?? "/", { replace: true });
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Não foi possível entrar. Verifique suas credenciais e tente novamente."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen min-h-dvh overflow-x-clip flex flex-col items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 pt-16 pb-6 sm:py-6">
      <div className="fixed top-4 right-4 sm:top-5 sm:right-5 z-10">
        <ThemeSwitcher />
      </div>

      <div className="w-full max-w-sm t-panel-reveal">
        <Card className="bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="flex w-7 h-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]"
                >
                  <Printer className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="text-left">
                  <h1 className="text-[15px] font-semibold leading-tight tracking-tight text-[var(--text-primary)]">
                    FastPrinter
                  </h1>
                  <p className="text-xs text-[var(--text-muted)]">
                    Acesso ao painel de gestão
                  </p>
                </div>
              </div>

              {isPreview && (
                <Badge tone="warn" dot className="shrink-0">
                  Modo preview
                </Badge>
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="min-h-9 flex items-center" aria-live="polite">
                {error ? (
                  <div
                    role="alert"
                    className="t-text-swap w-full rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                  >
                    {error}
                  </div>
                ) : null}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="login-username"
                  className="block text-[11px] font-medium text-[var(--text-muted)]"
                >
                  Usuário
                </label>
                <Input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  required
                  disabled={isSubmitting}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="seu.usuario"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="login-password"
                  className="block text-[11px] font-medium text-[var(--text-muted)]"
                >
                  Senha
                </label>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    disabled={isSubmitting}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    aria-pressed={showPassword}
                    disabled={isSubmitting}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                  >
                    {showPassword ? (
                      <EyeOff key="hide" className="size-4 t-icon-swap" aria-hidden="true" />
                    ) : (
                      <Eye key="show" className="size-4 t-icon-swap" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="login-remember"
                  type="checkbox"
                  checked={remember}
                  disabled={isSubmitting}
                  onChange={(event) => setRemember(event.target.checked)}
                  className="size-4 rounded border border-[var(--border)] bg-[var(--bg-surface)] accent-[var(--accent)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                />
                <label
                  htmlFor="login-remember"
                  className="text-xs text-[var(--text-secondary)] cursor-pointer select-none"
                >
                  Manter sessão conectada
                </label>
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="w-full"
              >
                {isSubmitting ? "Entrando..." : "Entrar"}
              </Button>
            </form>

            {isPreview && (
              <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => navigate("/")}
                >
                  Voltar ao painel
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowPreviewFirstAccess(true)}
                >
                  Simular 1º acesso
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {isPreview && showPreviewFirstAccess && (
        <FirstAccessModal
          previewMode
          onClose={() => setShowPreviewFirstAccess(false)}
        />
      )}
    </div>
  );
}
