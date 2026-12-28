import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../context/AuthContext";
import { ApiError } from "../../services/api";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";

export interface FirstAccessModalProps {
  onClose?: () => void;
  previewMode?: boolean;
}

export function FirstAccessModal({ onClose, previewMode = false }: FirstAccessModalProps) {
  const { completeFirstAccess, logout } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, isSubmitting]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Preencha todos os campos.");
      return;
    }
    if (newPassword.length < 6) {
      setError("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("A confirmação não confere com a nova senha.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("A nova senha deve ser diferente da senha atual.");
      return;
    }

    if (previewMode) {
      onClose?.();
      return;
    }

    setIsSubmitting(true);
    try {
      await completeFirstAccess(currentPassword, newPassword);
      onClose?.();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.detail
          : "Não foi possível atualizar a senha. Tente novamente."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-access-title"
      onClick={(event) => {
        if (onClose && !isSubmitting && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="flex-col items-start gap-1">
          <CardTitle id="first-access-title">Definir nova senha</CardTitle>
          <CardDescription>
            Por segurança, atualize sua senha temporária antes de continuar.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="first-access-current-password"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Senha atual
              </label>
              <Input
                id="first-access-current-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                required
                disabled={isSubmitting}
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="first-access-new-password"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Nova senha
              </label>
              <Input
                id="first-access-new-password"
                type="password"
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="first-access-confirm-password"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Confirmar nova senha
              </label>
              <Input
                id="first-access-confirm-password"
                type="password"
                autoComplete="new-password"
                required
                disabled={isSubmitting}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              {onClose ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSubmitting}
                  onClick={onClose}
                >
                  Fechar
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSubmitting}
                  onClick={() => void logout()}
                >
                  Sair
                </Button>
              )}
              <Button type="submit" variant="primary" disabled={isSubmitting}>
                {isSubmitting ? "Salvando..." : "Salvar nova senha"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
