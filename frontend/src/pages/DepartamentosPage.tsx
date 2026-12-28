import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useAuth } from "../context/AuthContext";
import { useRouter } from "../context/RouterContext";
import { initialDepartments, initialPrintersApi } from "../data/mockData";
import { cn } from "../lib/utils";
import { ApiError } from "../services/api";
import {
  createDepartment,
  deleteDepartment,
  listDepartments,
  updateDepartment,
} from "../services/departments";
import { listPrinters } from "../services/printers";
import type { Department, DepartmentPayload, PrinterApi } from "../types";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { EmptyState } from "../components/ui/EmptyState";
import { Input } from "../components/ui/input";

const DUPLICATE_NAME_MESSAGE = "Já existe um departamento com este nome.";

function formatLinkedPrintersError(detail: string): string {
  const match = /\((\d+)\)/.exec(detail);
  if (match?.[1]) {
    const count = Number(match[1]);
    return count === 1
      ? "Não é possível excluir: este departamento possui 1 impressora vinculada."
      : `Não é possível excluir: este departamento possui ${count} impressoras vinculadas.`;
  }
  return "Não é possível excluir: este departamento possui impressoras vinculadas.";
}

function DepartmentsSkeleton() {
  return (
    <Card aria-busy="true" aria-label="Carregando departamentos">
      <CardContent className="p-0">
        <div className="divide-y divide-[var(--border-subtle)]">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 px-4 sm:px-5 py-2.5">
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="h-4 w-32 sm:w-40 rounded bg-[var(--bg-subtle)] animate-pulse" />
                <div className="h-3 w-full max-w-[16rem] rounded bg-[var(--bg-subtle)] animate-pulse" />
              </div>
              <div className="h-4 w-20 sm:w-28 shrink-0 rounded bg-[var(--bg-subtle)] animate-pulse" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

interface DepartmentFormModalProps {
  department: Department | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: DepartmentPayload) => void;
}

function DepartmentFormModal({
  department,
  submitting,
  error,
  onClose,
  onSubmit,
}: DepartmentFormModalProps) {
  const [name, setName] = useState(department?.name ?? "");
  const [description, setDescription] = useState(department?.description ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const activeError = validationError ?? error;
  const isEditing = department !== null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError("Informe o nome do departamento.");
      return;
    }
    setValidationError(null);
    const trimmedDescription = description.trim();
    onSubmit({
      name: trimmedName,
      description: trimmedDescription || null,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="department-form-title"
      onClick={(event) => {
        if (!submitting && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-md max-h-[90dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="shrink-0 flex-col items-start gap-1">
          <CardTitle id="department-form-title">
            {isEditing ? "Editar departamento" : "Novo departamento"}
          </CardTitle>
          <CardDescription>
            {isEditing
              ? "Atualize os dados do departamento selecionado."
              : "Cadastre um departamento para vincular impressoras."}
          </CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0" noValidate>
          <CardContent className="flex-1 min-h-0 overflow-y-auto space-y-4">
            {activeError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {activeError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="department-name"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Nome
              </label>
              <Input
                id="department-name"
                type="text"
                autoFocus
                required
                disabled={submitting}
                placeholder="Ex.: Financeiro"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (validationError) setValidationError(null);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="department-description"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Descrição
              </label>
              <textarea
                id="department-description"
                rows={3}
                disabled={submitting}
                placeholder="Localização ou observação opcional"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none resize-y focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>
          </CardContent>

          <CardFooter className="shrink-0 flex-col-reverse items-stretch sm:flex-row sm:items-center sm:justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={onClose}
              className="w-full sm:w-auto"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="w-full sm:w-auto"
            >
              {submitting ? "Salvando..." : isEditing ? "Salvar alterações" : "Criar departamento"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}

interface DeleteDepartmentModalProps {
  department: Department;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

function DeleteDepartmentModal({
  department,
  deleting,
  error,
  onClose,
  onConfirm,
}: DeleteDepartmentModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, deleting]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="department-delete-title"
      onClick={(event) => {
        if (!deleting && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-md max-h-[90dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="shrink-0 flex-col items-start gap-1">
          <CardTitle id="department-delete-title">Excluir departamento</CardTitle>
          <CardDescription>
            Tem certeza que deseja excluir{" "}
            <span className="font-medium text-[var(--text-primary)]">{department.name}</span>? Esta
            ação não pode ser desfeita.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex-1 min-h-0 overflow-y-auto space-y-4">
          {error && (
            <div
              role="alert"
              className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={deleting}
              onClick={onClose}
              className="w-full sm:w-auto"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={onConfirm}
              className="w-full sm:w-auto"
            >
              {deleting ? "Excluindo..." : "Excluir"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function DepartamentosPage() {
  const { hasRole } = useAuth();
  const { navigateToPage } = useRouter();
  const canManage = hasRole("member");

  const [departments, setDepartments] = useState<Department[]>(() =>
    isPreviewMode ? initialDepartments : []
  );
  const [printers, setPrinters] = useState<PrinterApi[]>(() =>
    isPreviewMode ? initialPrintersApi : []
  );
  const [printersLoaded, setPrintersLoaded] = useState(isPreviewMode);
  const [hasLoaded, setHasLoaded] = useState(isPreviewMode);
  const [loading, setLoading] = useState(!isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deletingDepartment, setDeletingDepartment] = useState<Department | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadDepartments = useCallback(async (isInitial: boolean) => {
    if (isPreviewMode) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setLoadError(null);

    try {
      const [departmentsResult, printersResult] = await Promise.allSettled([
        listDepartments(controller.signal),
        listPrinters(undefined, controller.signal),
      ]);

      if (controller.signal.aborted) {
        return;
      }

      if (departmentsResult.status === "fulfilled") {
        setDepartments(departmentsResult.value);
        setHasLoaded(true);
      } else {
        const err = departmentsResult.reason;
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          const message =
            err instanceof ApiError && err.detail.trim()
              ? err.detail
              : "Não foi possível carregar os departamentos.";
          setLoadError(message);
        }
      }

      if (printersResult.status === "fulfilled") {
        setPrinters(printersResult.value);
        setPrintersLoaded(true);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isPreviewMode) {
      void loadDepartments(true);
    }
    return () => {
      abortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, [loadDepartments]);

  const handleRefresh = () => {
    setNotice(null);
    setConflictError(null);
    if (isPreviewMode) {
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
      setRefreshing(true);
      previewTimerRef.current = setTimeout(() => {
        setRefreshing(false);
      }, 300);
      return;
    }

    void loadDepartments(!hasLoaded);
  };

  const printerCountByDeptId = useMemo(() => {
    const counts = new Map<number, number>();
    for (const printer of printers) {
      const deptId = printer.department_id.id;
      counts.set(deptId, (counts.get(deptId) ?? 0) + 1);
    }
    return counts;
  }, [printers]);

  const filteredDepartments = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return departments;
    return departments.filter(
      (dept) =>
        dept.name.toLowerCase().includes(term) ||
        (dept.description?.toLowerCase().includes(term) ?? false)
    );
  }, [departments, searchTerm]);

  const totalCountLabel = useMemo(() => {
    const total = departments.length;
    const filtered = filteredDepartments.length;
    if (searchTerm.trim() && filtered !== total) {
      return `${filtered} de ${total} ${total === 1 ? "departamento" : "departamentos"}`;
    }
    return `${total} ${total === 1 ? "departamento" : "departamentos"}`;
  }, [departments.length, filteredDepartments.length, searchTerm]);

  function openCreateModal() {
    setNotice(null);
    setConflictError(null);
    setEditingDepartment(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEditModal(department: Department) {
    setNotice(null);
    setConflictError(null);
    setEditingDepartment(department);
    setFormError(null);
    setFormOpen(true);
  }

  function closeFormModal() {
    if (submitting) return;
    setFormOpen(false);
    setEditingDepartment(null);
    setFormError(null);
  }

  function openDeleteModal(department: Department) {
    setNotice(null);
    setConflictError(null);
    setDeletingDepartment(department);
    setDeleteError(null);
  }

  function closeDeleteModal() {
    if (deleting) return;
    setDeletingDepartment(null);
    setDeleteError(null);
  }

  async function handleFormSubmit(payload: DepartmentPayload) {
    setFormError(null);

    if (isPreviewMode) {
      const normalized = payload.name.toLowerCase();
      const duplicate = departments.some(
        (dept) =>
          dept.name.trim().toLowerCase() === normalized &&
          dept.id !== editingDepartment?.id
      );
      if (duplicate) {
        setFormError(DUPLICATE_NAME_MESSAGE);
        return;
      }

      if (editingDepartment) {
        setDepartments((prev) =>
          prev.map((dept) =>
            dept.id === editingDepartment.id ? { ...dept, ...payload } : dept
          )
        );
      } else {
        const nextId = departments.reduce((max, dept) => Math.max(max, dept.id), 0) + 1;
        setDepartments((prev) => [...prev, { id: nextId, ...payload }]);
      }
      setFormOpen(false);
      setEditingDepartment(null);
      return;
    }

    setSubmitting(true);
    try {
      if (editingDepartment) {
        const updated = await updateDepartment(editingDepartment.id, payload);
        setDepartments((prev) =>
          prev.map((dept) => (dept.id === updated.id ? updated : dept))
        );
      } else {
        const created = await createDepartment(payload);
        setDepartments((prev) => [...prev, created]);
      }
      setFormOpen(false);
      setEditingDepartment(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setFormError(DUPLICATE_NAME_MESSAGE);
        } else if (err.status === 404) {
          setFormOpen(false);
          setEditingDepartment(null);
          setNotice("Departamento não encontrado. A lista foi atualizada.");
          void loadDepartments(false);
        } else {
          setFormError(
            err.detail.trim() || "Não foi possível salvar o departamento. Tente novamente."
          );
        }
      } else {
        setFormError("Não foi possível salvar o departamento. Tente novamente.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingDepartment) return;
    setDeleteError(null);
    setConflictError(null);

    if (isPreviewMode) {
      const linkedCount = printerCountByDeptId?.get(deletingDepartment.id) ?? 0;
      if (linkedCount > 0) {
        const message = `Não é possível excluir "${deletingDepartment.name}" pois existem ${linkedCount} impressora${linkedCount === 1 ? "" : "s"} vinculada${linkedCount === 1 ? "" : "s"}.`;
        setDeleteError(message);
        setConflictError(message);
        return;
      }
      setDepartments((prev) => prev.filter((dept) => dept.id !== deletingDepartment.id));
      setDeletingDepartment(null);
      return;
    }

    setDeleting(true);
    try {
      await deleteDepartment(deletingDepartment.id);
      setDepartments((prev) => prev.filter((dept) => dept.id !== deletingDepartment.id));
      setDeletingDepartment(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409 || err.status === 400) {
          const message = formatLinkedPrintersError(err.detail);
          setDeleteError(message);
          setConflictError(message);
        } else if (err.status === 404) {
          setDeletingDepartment(null);
          setNotice("Registro não encontrado. A lista foi atualizada.");
          void loadDepartments(false);
        } else {
          setDeleteError(
            err.detail.trim() || "Não foi possível excluir o departamento. Tente novamente."
          );
        }
      } else {
        setDeleteError("Não foi possível excluir o departamento. Tente novamente.");
      }
    } finally {
      setDeleting(false);
    }
  }

  const isInitialLoading = !isPreviewMode && loading && !hasLoaded;
  const hasSearchFilter = searchTerm.trim() !== "";

  return (
    <div className="space-y-5 min-w-0">
      {conflictError && (
        <div
          role="alert"
          className="t-text-swap flex items-center justify-between gap-3 rounded-[10px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-[13px] text-[var(--status-danger)]"
        >
          <span>
            <strong>409 Conflito:</strong> {conflictError}
          </span>
          <button
            type="button"
            onClick={() => setConflictError(null)}
            aria-label="Fechar aviso"
            className="t-press inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-inherit hover:bg-[var(--bg-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
          >
            ✕
          </button>
        </div>
      )}

      <div className="flex flex-col items-stretch sm:flex-row sm:items-end sm:justify-between gap-2.5">
        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 min-w-0 w-full sm:flex-1">
          <div className="space-y-1 min-w-0 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] sm:max-w-[300px]">
            <label
              htmlFor="department-search"
              className="block text-[11px] font-medium text-[var(--text-muted)]"
            >
              Buscar
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                aria-hidden="true"
              />
              <Input
                id="department-search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Nome do departamento..."
                aria-label="Buscar departamento"
                className="pl-9"
              />
            </div>
          </div>

          {(isPreviewMode || hasLoaded) && (
            <span className="text-xs text-[var(--text-muted)] tabular-nums sm:pb-2 whitespace-nowrap">
              {totalCountLabel}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
          <Button
            type="button"
            variant="secondary"
            onClick={handleRefresh}
            disabled={refreshing || isInitialLoading}
            className="flex-1 sm:flex-initial"
          >
            <RefreshCw className={cn("w-4 h-4", refreshing && "animate-spin")} aria-hidden="true" />
            <span>Atualizar</span>
          </Button>

          {canManage && (
            <Button
              type="button"
              variant="primary"
              onClick={openCreateModal}
              className="flex-1 sm:flex-initial"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Novo departamento</span>
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="t-text-swap flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--status-warn-bg)] px-4 py-3 text-xs font-medium text-[var(--status-warn)]"
        >
          <span>{notice}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setNotice(null)}>
            Dispensar
          </Button>
        </div>
      )}

      {isInitialLoading ? (
        <DepartmentsSkeleton />
      ) : (
        <>
          {!isPreviewMode && loadError && (
            <Card>
              <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Não foi possível carregar os departamentos
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">{loadError}</p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadDepartments(!hasLoaded)}
                >
                  Tentar novamente
                </Button>
              </CardContent>
            </Card>
          )}

          {(isPreviewMode || hasLoaded) && (
            <Card>
              <CardContent className="p-0">
                {filteredDepartments.length === 0 ? (
                  <EmptyState
                    message={
                      hasSearchFilter
                        ? `Nenhum departamento encontrado para "${searchTerm.trim()}".`
                        : "Nenhum departamento cadastrado."
                    }
                    description={
                      hasSearchFilter
                        ? "Tente buscar por outro nome ou limpe o filtro atual."
                        : canManage
                          ? "Cadastre o primeiro departamento para organizar suas impressoras."
                          : undefined
                    }
                    action={
                      hasSearchFilter ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setSearchTerm("")}
                        >
                          Limpar filtros
                        </Button>
                      ) : canManage ? (
                        <Button type="button" variant="primary" size="sm" onClick={openCreateModal}>
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>Novo departamento</span>
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <>
                    <div className="sm:hidden divide-y divide-[var(--border-subtle)]">
                      {filteredDepartments.map((dept) => {
                        const printerCount = printerCountByDeptId.get(dept.id) ?? 0;

                        return (
                          <div key={dept.id} className="p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-medium text-[13px] text-[var(--text-primary)] break-words">
                                  {dept.name}
                                </div>
                                {dept.description?.trim() && (
                                  <div className="text-xs text-[var(--text-muted)] mt-0.5 break-words">
                                    {dept.description.trim()}
                                  </div>
                                )}
                              </div>

                              {canManage && (
                                <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Editar departamento ${dept.name}`}
                                    title="Editar"
                                    onClick={() => openEditModal(dept)}
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Excluir departamento ${dept.name}`}
                                    title="Excluir"
                                    className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                    onClick={() => openDeleteModal(dept)}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </Button>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  navigateToPage("impressoras", {
                                    query: { departamento: dept.id },
                                  })
                                }
                                aria-label={`Ver impressoras do departamento ${dept.name}`}
                                className="t-press inline-flex items-center whitespace-nowrap text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] px-1.5 py-1 -ml-1.5 rounded-md tabular-nums cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                              >
                                {printersLoaded ? `${printerCount} impressora(s) →` : "—"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full text-[13px] border-collapse">
                        <thead>
                          <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                            <th className="text-left py-2.5 pl-5 pr-3 font-medium">Departamento</th>
                            <th
                              className={cn(
                                "text-left py-2.5 font-medium",
                                canManage ? "px-3" : "pl-3 pr-5"
                              )}
                            >
                              Impressoras
                            </th>
                            {canManage && (
                              <th className="text-right py-2.5 pl-3 pr-5 font-medium w-28">Ações</th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDepartments.map((dept) => {
                            const printerCount = printerCountByDeptId.get(dept.id) ?? 0;

                            return (
                              <tr
                                key={dept.id}
                                className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                              >
                                <td className="py-2.5 pl-5 pr-3">
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {dept.name}
                                  </div>
                                  {dept.description?.trim() && (
                                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                                      {dept.description.trim()}
                                    </div>
                                  )}
                                </td>
                                <td className={cn("py-2.5", canManage ? "px-3" : "pl-3 pr-5")}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigateToPage("impressoras", {
                                        query: { departamento: dept.id },
                                      })
                                    }
                                    aria-label={`Ver impressoras do departamento ${dept.name}`}
                                    className="t-press inline-flex items-center whitespace-nowrap text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] px-1.5 py-1 rounded-md tabular-nums cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                                  >
                                    {printersLoaded ? `${printerCount} impressora(s) →` : "—"}
                                  </button>
                                </td>
                                {canManage && (
                                  <td className="py-2.5 pl-3 pr-5">
                                    <div className="flex items-center justify-end gap-1">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Editar departamento ${dept.name}`}
                                        title="Editar"
                                        onClick={() => openEditModal(dept)}
                                      >
                                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        aria-label={`Excluir departamento ${dept.name}`}
                                        title="Excluir"
                                        className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                        onClick={() => openDeleteModal(dept)}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                      </Button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {formOpen && (
        <DepartmentFormModal
          key={editingDepartment?.id ?? "new"}
          department={editingDepartment}
          submitting={submitting}
          error={formError}
          onClose={closeFormModal}
          onSubmit={(payload) => void handleFormSubmit(payload)}
        />
      )}

      {deletingDepartment && (
        <DeleteDepartmentModal
          department={deletingDepartment}
          deleting={deleting}
          error={deleteError}
          onClose={closeDeleteModal}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
