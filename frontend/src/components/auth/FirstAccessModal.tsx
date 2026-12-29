import { useState, type FormEvent } from "react";
import { Check, Loader2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { cn } from "../../lib/utils";
import { ApiError } from "../../services/api";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Modal } from "../ui/Modal";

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

  const hasNewPassword = newPassword.length > 0;
  const hasMinLength = newPassword.length >= 6;
  const isDifferentFromCurrent =
    currentPassword.length > 0 ? newPassword !== currentPassword : true;
  const newPasswordTooShort = hasNewPassword && !hasMinLength;
  const newPasswordSameAsCurrent =
    hasNewPassword && currentPassword.length > 0 && newPassword === currentPassword;

  const hasConfirm = confirmPassword.length > 0;
  const passwordsMatch = confirmPassword === newPassword;
  const confirmMismatch = hasConfirm && !passwordsMatch;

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
    if (newPassword === currentPassword) {
      setError("A nova senha deve ser diferente da senha atual.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("A confirmação não confere com a nova senha.");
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
    <Modal
      size="sm"
      closable={Boolean(onClose)}
      closeDisabled={isSubmitting}
      onClose={onClose}
      title="Definir nova senha"
      description="Por segurança, atualize sua senha temporária antes de continuar."
      footer={
        <>
          {onClose ? (
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={onClose}
              className="w-full sm:w-auto"
            >
              Fechar
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => void logout()}
              className="w-full sm:w-auto"
            >
              Sair
            </Button>
          )}
          <Button
            type="submit"
            form="first-access-form"
            variant="primary"
            disabled={isSubmitting}
            className="w-full sm:w-auto"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Salvando...</span>
              </>
            ) : (
              "Salvar nova senha"
            )}
          </Button>
        </>
      }
    >
      <form id="first-access-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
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
            required
            disabled={isSubmitting}
            className="text-base sm:text-[13px]"
            value={currentPassword}
            onChange={(event) => {
              setCurrentPassword(event.target.value);
              if (error) setError(null);
            }}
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
            aria-invalid={newPasswordTooShort || newPasswordSameAsCurrent}
            aria-describedby="first-access-password-requirements"
            disabled={isSubmitting}
            className="text-base sm:text-[13px]"
            value={newPassword}
            onChange={(event) => {
              setNewPassword(event.target.value);
              if (error) setError(null);
            }}
          />
          <ul
            id="first-access-password-requirements"
            className="space-y-1 pt-0.5 text-xs"
          >
            <li
              className={cn(
                "flex items-center gap-1.5",
                hasMinLength
                  ? "text-[var(--status-ok)]"
                  : newPasswordTooShort
                    ? "text-[var(--status-danger)]"
                    : "text-[var(--text-muted)]"
              )}
            >
              <Check className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Pelo menos 6 caracteres</span>
            </li>
            <li
              className={cn(
                "flex items-center gap-1.5",
                newPasswordSameAsCurrent
                  ? "text-[var(--status-danger)]"
                  : hasNewPassword && currentPassword.length > 0 && isDifferentFromCurrent
                    ? "text-[var(--status-ok)]"
                    : "text-[var(--text-muted)]"
              )}
            >
              <Check className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Diferente da senha atual</span>
            </li>
          </ul>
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
            aria-invalid={confirmMismatch}
            aria-describedby="first-access-confirm-feedback"
            disabled={isSubmitting}
            className="text-base sm:text-[13px]"
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              if (error) setError(null);
            }}
          />
          <div id="first-access-confirm-feedback" className="min-h-4 text-xs" aria-live="polite">
            {confirmMismatch ? (
              <span className="text-[var(--status-danger)]">
                As senhas não conferem.
              </span>
            ) : hasConfirm && passwordsMatch && hasMinLength ? (
              <span className="text-[var(--status-ok)]">Senhas conferem.</span>
            ) : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}
