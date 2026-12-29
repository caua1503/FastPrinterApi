import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { apiBaseUrl, isPreviewMode } from "../config/env";
import { useAuth } from "../context/AuthContext";
import { useTheme, type Theme } from "../context/ThemeContext";
import { cn } from "../lib/utils";
import { ApiError, changePasswordRequest } from "../services/api";
import type { UserRole } from "../types";
import { CopyableText } from "../components/ui/CopyableText";
import { Badge, type StatusTone } from "../components/ui/StatusBadge";
import { UnderlineTabs } from "../components/ui/Tabs";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input } from "../components/ui/input";

type ConfigTab = "geral" | "conta" | "sistema";

const PREFS_STORAGE_KEY = "fastprinter-preferences";

interface LocalPreferences {
  refillPct: number;
  trashPct: number;
}

const DEFAULT_PREFS: LocalPreferences = {
  refillPct: 20,
  trashPct: 85,
};

const THEME_OPTIONS: ReadonlyArray<{ id: Theme; label: string }> = [
  { id: "white", label: "White" },
  { id: "soft-dark", label: "Soft Dark" },
  { id: "dark", label: "Dark" },
];

const THEME_LABELS: Record<Theme, string> = {
  white: "White",
  "soft-dark": "Soft Dark",
  dark: "Dark",
};

const ROLE_LABELS: Record<UserRole, { label: string; tone: StatusTone }> = {
  admin: { label: "Administrador", tone: "info" },
  member: { label: "Membro", tone: "ok" },
  guest: { label: "Convidado", tone: "neutral" },
};

function readPreferences(): LocalPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<LocalPreferences> & { threshold?: unknown };
    const candidateRefill =
      typeof parsed.refillPct === "number"
        ? parsed.refillPct
        : typeof parsed.threshold === "number"
          ? parsed.threshold
          : DEFAULT_PREFS.refillPct;
    const refillPct =
      Number.isFinite(candidateRefill) && candidateRefill >= 5 && candidateRefill <= 50
        ? candidateRefill
        : DEFAULT_PREFS.refillPct;
    const trashPct =
      typeof parsed.trashPct === "number" &&
      Number.isFinite(parsed.trashPct) &&
      parsed.trashPct >= 50 &&
      parsed.trashPct <= 99
        ? parsed.trashPct
        : DEFAULT_PREFS.trashPct;
    return { refillPct, trashPct };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writePreferences(prefs: LocalPreferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
}

export function ConfiguracoesPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();

  const [activeTab, setActiveTab] = useState<ConfigTab>("geral");

  const [prefs, setPrefs] = useState<LocalPreferences>(readPreferences);
  const [prefsSaved, setPrefsSaved] = useState(false);
  const prefsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const themeRadioRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (prefsTimerRef.current) {
        clearTimeout(prefsTimerRef.current);
      }
    };
  }, []);

  const handleSavePreferences = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clampedRefill = Math.min(50, Math.max(5, Number(prefs.refillPct) || DEFAULT_PREFS.refillPct));
    const clampedTrash = Math.min(99, Math.max(50, Number(prefs.trashPct) || DEFAULT_PREFS.trashPct));
    const nextPrefs: LocalPreferences = {
      refillPct: clampedRefill,
      trashPct: clampedTrash,
    };
    setPrefs(nextPrefs);
    writePreferences(nextPrefs);

    if (prefsTimerRef.current) clearTimeout(prefsTimerRef.current);
    setPrefsSaved(true);
    prefsTimerRef.current = setTimeout(() => setPrefsSaved(false), 2500);
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError("Preencha todos os campos de senha.");
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("A nova senha deve ser diferente da senha atual.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("A confirmação não confere com a nova senha.");
      return;
    }

    if (isPreviewMode) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Senha atualizada (simulação de preview).");
      return;
    }

    setPasswordSubmitting(true);
    try {
      await changePasswordRequest(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Senha alterada com sucesso.");
    } catch (err) {
      setPasswordError(
        err instanceof ApiError && err.detail.trim()
          ? err.detail
          : "Não foi possível alterar a senha. Verifique a senha atual e tente novamente."
      );
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const resolvedApiUrl =
    apiBaseUrl || (typeof window !== "undefined" ? window.location.origin : "—");
  const roleInfo = user ? ROLE_LABELS[user.role] : ROLE_LABELS.guest;
  const confirmMismatch =
    Boolean(confirmPassword) && Boolean(newPassword) && confirmPassword !== newPassword;

  return (
    <div className="space-y-5 max-w-3xl">
      <UnderlineTabs
        ariaLabel="Seções de configurações"
        value={activeTab}
        onChange={setActiveTab}
        items={[
          { value: "geral", label: "Geral & Aparência" },
          { value: "conta", label: "Conta & Segurança" },
          { value: "sistema", label: "Sistema & Integrações" },
        ]}
      />

      {activeTab === "geral" && (
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex-col items-start gap-0.5">
              <CardTitle>Aparência</CardTitle>
              <CardDescription>
                Escolha o tema da interface. A preferência é aplicada imediatamente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div
                role="radiogroup"
                aria-label="Selecionar tema da interface"
                className="grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                {THEME_OPTIONS.map((option, index) => {
                  const isSelected = theme === option.id;
                  return (
                    <button
                      key={option.id}
                      ref={(el) => {
                        themeRadioRefs.current[index] = el;
                      }}
                      type="button"
                      role="radio"
                      tabIndex={isSelected ? 0 : -1}
                      aria-checked={isSelected}
                      onClick={() => setTheme(option.id)}
                      onKeyDown={(event) => {
                        let nextIndex: number | null = null;
                        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
                          nextIndex = (index + 1) % THEME_OPTIONS.length;
                        } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
                          nextIndex = (index - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length;
                        }
                        if (nextIndex === null) return;
                        event.preventDefault();
                        const nextOption = THEME_OPTIONS[nextIndex];
                        if (nextOption) {
                          setTheme(nextOption.id);
                          themeRadioRefs.current[nextIndex]?.focus();
                        }
                      }}
                      className={cn(
                        "t-press w-full rounded-[10px] border bg-[var(--bg-surface)] p-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                        isSelected
                          ? "border-[var(--accent)] ring-1 ring-[var(--accent)]"
                          : "border-[var(--border)] hover:border-[var(--text-muted)]/60"
                      )}
                    >
                      <div
                        data-theme={option.id}
                        className="h-[42px] rounded-md border border-[var(--border)] bg-[var(--bg-canvas)] mb-2 p-1.5 flex gap-1.5"
                        aria-hidden="true"
                      >
                        <span className="w-[28%] rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
                        <span className="flex-1 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)]" />
                      </div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">
                        {option.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-col items-start gap-0.5">
              <CardTitle>Limites de alerta</CardTitle>
              <CardDescription>
                Configurações salvas localmente neste navegador.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSavePreferences} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="config-refill-pct"
                      className="text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Alerta de suprimento baixo (%)
                    </label>
                    <Input
                      id="config-refill-pct"
                      type="number"
                      min={5}
                      max={50}
                      value={prefs.refillPct}
                      onChange={(event) =>
                        setPrefs((prev) => ({
                          ...prev,
                          refillPct: Number(event.target.value),
                        }))
                      }
                      className="tabular-nums"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label
                      htmlFor="config-trash-pct"
                      className="text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Alerta de lixeira cheia (%)
                    </label>
                    <Input
                      id="config-trash-pct"
                      type="number"
                      min={50}
                      max={99}
                      value={prefs.trashPct}
                      onChange={(event) =>
                        setPrefs((prev) => ({
                          ...prev,
                          trashPct: Number(event.target.value),
                        }))
                      }
                      className="tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                  <span
                    role="status"
                    className="text-xs font-medium text-[var(--status-ok)] t-text-swap"
                  >
                    {prefsSaved ? "Salvo localmente." : ""}
                  </span>
                  <Button type="submit" variant="primary" className="w-full sm:w-auto">
                    Salvar preferências
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "conta" && (
        <div className="space-y-5">
          <Card>
            <CardHeader className="flex-wrap">
              <div className="min-w-0 space-y-0.5">
                <CardTitle>Perfil</CardTitle>
                <CardDescription>Informações da sessão autenticada</CardDescription>
              </div>
              <Badge tone={roleInfo.tone} dot className="shrink-0">
                {roleInfo.label}
              </Badge>
            </CardHeader>
            <CardContent>
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {user?.name ?? "Usuário"}
                </p>
                <p className="text-xs font-mono text-[var(--text-muted)]">
                  {user ? `@${user.login}` : "—"}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-col items-start gap-0.5">
              <CardTitle>Alterar senha</CardTitle>
              <CardDescription>
                Informe sua senha atual e defina uma nova senha com no mínimo 6 caracteres.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
                {passwordError && (
                  <div
                    role="alert"
                    className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                  >
                    {passwordError}
                  </div>
                )}

                {passwordSuccess && (
                  <div
                    role="status"
                    className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-ok-bg)] text-[var(--status-ok)]"
                  >
                    {passwordSuccess}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="config-current-password"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Senha atual
                  </label>
                  <div className="relative">
                    <Input
                      id="config-current-password"
                      type={showCurrentPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      disabled={passwordSubmitting}
                      value={currentPassword}
                      onChange={(event) => {
                        setCurrentPassword(event.target.value);
                        if (passwordError) setPasswordError(null);
                        if (passwordSuccess) setPasswordSuccess(null);
                      }}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      aria-label={
                        showCurrentPassword ? "Ocultar senha atual" : "Mostrar senha atual"
                      }
                      aria-pressed={showCurrentPassword}
                      disabled={passwordSubmitting}
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="config-new-password"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Nova senha
                    </label>
                    <div className="relative">
                      <Input
                        id="config-new-password"
                        type={showNewPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        disabled={passwordSubmitting}
                        value={newPassword}
                        onChange={(event) => {
                          setNewPassword(event.target.value);
                          if (passwordError) setPasswordError(null);
                          if (passwordSuccess) setPasswordSuccess(null);
                        }}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        aria-label={showNewPassword ? "Ocultar nova senha" : "Mostrar nova senha"}
                        aria-pressed={showNewPassword}
                        disabled={passwordSubmitting}
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="config-confirm-password"
                      className="block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Confirmar nova senha
                    </label>
                    <div className="relative">
                      <Input
                        id="config-confirm-password"
                        type={showConfirmPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        disabled={passwordSubmitting}
                        value={confirmPassword}
                        onChange={(event) => {
                          setConfirmPassword(event.target.value);
                          if (passwordError) setPasswordError(null);
                          if (passwordSuccess) setPasswordSuccess(null);
                        }}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        aria-label={
                          showConfirmPassword
                            ? "Ocultar confirmação de senha"
                            : "Mostrar confirmação de senha"
                        }
                        aria-pressed={showConfirmPassword}
                        disabled={passwordSubmitting}
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex size-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {confirmMismatch && (
                      <p role="status" className="text-xs text-[var(--status-danger)] t-text-swap">
                        As senhas digitadas não coincidem.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end pt-1">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={passwordSubmitting}
                    aria-busy={passwordSubmitting}
                    className="w-full sm:w-auto"
                  >
                    {passwordSubmitting ? "Atualizando..." : "Atualizar senha"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "sistema" && (
        <Card>
          <CardHeader className="flex-col items-start gap-0.5">
            <CardTitle>Ambiente e integração</CardTitle>
            <CardDescription>
              Parâmetros operacionais da aplicação e endpoints ativos.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-[var(--border-subtle)] text-[13px]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Modo de operação
                </span>
                <Badge tone={isPreviewMode ? "warn" : "ok"} dot>
                  {isPreviewMode ? "Preview (dados locais)" : "Produção (API)"}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5 min-w-0">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  URL base da API
                </span>
                <CopyableText value={resolvedApiUrl} label="URL base da API" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5 min-w-0">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Login ativo
                </span>
                {user ? (
                  <CopyableText value={user.login} label="Login do usuário" />
                ) : (
                  <span className="text-xs text-[var(--text-muted)]">—</span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Tema da interface
                </span>
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  {THEME_LABELS[theme]}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
