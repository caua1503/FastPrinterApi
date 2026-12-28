import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { isPreviewMode } from "../config/env";
import { useAuth } from "../context/AuthContext";
import { initialSupplies, initialSupplyTypes } from "../data/mockData";
import { cn } from "../lib/utils";
import { ApiError } from "../services/api";
import {
  createSupply,
  createSupplyType,
  deleteSupply,
  deleteSupplyType,
  listSupplies,
  listSupplyTypes,
  updateSupply,
  updateSupplyType,
} from "../services/supplies";
import type { Supply, SupplyPayload, SupplyType, SupplyTypePayload } from "../types";
import { EmptyState } from "../components/ui/EmptyState";
import { Badge } from "../components/ui/StatusBadge";
import { UnderlineTabs, type TabItem } from "../components/ui/Tabs";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input, NativeSelect } from "../components/ui/input";

type TabKey = "supplies" | "types";

const TEXTAREA_CLASSES =
  "w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2 min-h-20 resize-y text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError && err.detail.trim()) {
    return err.detail;
  }
  return fallback;
}

interface ModalDialogProps {
  titleId: string;
  title: string;
  description?: string;
  disabled?: boolean;
  onClose: () => void;
  children: ReactNode;
}

function ModalDialog({
  titleId,
  title,
  description,
  disabled = false,
  onClose,
  children,
}: ModalDialogProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !disabled) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [disabled, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (!disabled && event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-[2px]"
    >
      <Card className="t-panel-reveal w-full max-w-lg max-h-[90dvh] flex flex-col bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl">
        <CardHeader className="shrink-0 flex-col items-start gap-1">
          <CardTitle id={titleId}>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent className="flex-1 min-h-0 overflow-y-auto">{children}</CardContent>
      </Card>
    </div>
  );
}

function SuprimentosSkeleton() {
  return (
    <div className="space-y-4 min-w-0" aria-busy="true" aria-label="Carregando suprimentos">
      <div className="h-9 w-full max-w-72 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="h-9 w-full sm:w-64 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        <div className="flex items-center gap-2">
          <div className="h-9 flex-1 sm:flex-initial sm:w-24 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
          <div className="h-9 flex-1 sm:flex-initial sm:w-36 rounded-lg bg-[var(--bg-subtle)] animate-pulse" />
        </div>
      </div>
      <Card>
        <CardContent className="space-y-3 py-5">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="h-4 w-full rounded bg-[var(--bg-subtle)] animate-pulse" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export function SuprimentosPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole("member");

  const [activeTab, setActiveTab] = useState<TabKey>("supplies");
  const [supplies, setSupplies] = useState<Supply[]>(() =>
    isPreviewMode ? initialSupplies : []
  );
  const [supplyTypes, setSupplyTypes] = useState<SupplyType[]>(() =>
    isPreviewMode ? initialSupplyTypes : []
  );

  const [loading, setLoading] = useState(!isPreviewMode);
  const [hasLoaded, setHasLoaded] = useState(isPreviewMode);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [supplySearch, setSupplySearch] = useState("");
  const [supplyTypeFilter, setSupplyTypeFilter] = useState("");
  const [typeSearch, setTypeSearch] = useState("");

  const [supplyModalOpen, setSupplyModalOpen] = useState(false);
  const [editingSupply, setEditingSupply] = useState<Supply | null>(null);
  const [supplyName, setSupplyName] = useState("");
  const [supplyTypeId, setSupplyTypeId] = useState("");
  const [supplyBrand, setSupplyBrand] = useState("");
  const [supplyDescription, setSupplyDescription] = useState("");
  const [supplyFormError, setSupplyFormError] = useState<string | null>(null);
  const [supplySubmitting, setSupplySubmitting] = useState(false);

  const [deletingSupply, setDeletingSupply] = useState<Supply | null>(null);
  const [deleteSupplyError, setDeleteSupplyError] = useState<string | null>(null);
  const [deleteSupplySubmitting, setDeleteSupplySubmitting] = useState(false);

  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<SupplyType | null>(null);
  const [typeName, setTypeName] = useState("");
  const [typeFormError, setTypeFormError] = useState<string | null>(null);
  const [typeSubmitting, setTypeSubmitting] = useState(false);

  const [deletingType, setDeletingType] = useState<SupplyType | null>(null);
  const [deleteTypeError, setDeleteTypeError] = useState<string | null>(null);
  const [deleteTypeSubmitting, setDeleteTypeSubmitting] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(async (isInitial: boolean) => {
    if (isPreviewMode) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError(null);

    try {
      const [loadedSupplies, loadedTypes] = await Promise.all([
        listSupplies(controller.signal),
        listSupplyTypes(controller.signal),
      ]);
      if (!controller.signal.aborted) {
        setSupplies(loadedSupplies);
        setSupplyTypes(loadedTypes);
        setHasLoaded(true);
      }
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return;
      }
      setError(getErrorMessage(err, "Não foi possível carregar os suprimentos."));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isPreviewMode) {
      void loadData(true);
    }
    return () => {
      abortRef.current?.abort();
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, [loadData]);

  const handleRefresh = () => {
    setNotice(null);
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
    void loadData(!hasLoaded);
  };

  const typeById = useMemo(() => {
    const map = new Map<number, SupplyType>();
    for (const type of supplyTypes) {
      map.set(type.id, type);
    }
    return map;
  }, [supplyTypes]);

  const supplyCountByTypeId = useMemo(() => {
    const counts = new Map<number, number>();
    for (const supply of supplies) {
      counts.set(supply.supply_type_id, (counts.get(supply.supply_type_id) ?? 0) + 1);
    }
    return counts;
  }, [supplies]);

  const filteredSupplies = useMemo(() => {
    const term = supplySearch.toLowerCase().trim();
    const parsedTypeFilter = supplyTypeFilter ? Number(supplyTypeFilter) : null;
    return supplies.filter((supply) => {
      if (parsedTypeFilter !== null && supply.supply_type_id !== parsedTypeFilter) {
        return false;
      }
      if (!term) return true;
      const typeName = typeById.get(supply.supply_type_id)?.name ?? "";
      return (
        supply.name.toLowerCase().includes(term) ||
        supply.brand.toLowerCase().includes(term) ||
        typeName.toLowerCase().includes(term) ||
        (supply.description ?? "").toLowerCase().includes(term)
      );
    });
  }, [supplies, supplySearch, supplyTypeFilter, typeById]);

  const filteredSupplyTypes = useMemo(() => {
    const term = typeSearch.toLowerCase().trim();
    if (!term) return supplyTypes;
    return supplyTypes.filter((type) => type.name.toLowerCase().includes(term));
  }, [supplyTypes, typeSearch]);

  const tabItems = useMemo<TabItem<TabKey>[]>(
    () => [
      { value: "supplies", label: "Suprimentos", count: supplies.length },
      { value: "types", label: "Tipos de suprimento", count: supplyTypes.length },
    ],
    [supplies.length, supplyTypes.length]
  );

  const clearSupplyFilters = () => {
    setSupplySearch("");
    setSupplyTypeFilter("");
  };

  const openCreateSupplyModal = () => {
    setNotice(null);
    setEditingSupply(null);
    setSupplyName("");
    setSupplyTypeId(supplyTypes[0] ? String(supplyTypes[0].id) : "");
    setSupplyBrand("");
    setSupplyDescription("");
    setSupplyFormError(null);
    setSupplyModalOpen(true);
  };

  const openEditSupplyModal = (supply: Supply) => {
    setNotice(null);
    setEditingSupply(supply);
    setSupplyName(supply.name);
    const hasExistingType = supplyTypes.some((t) => t.id === supply.supply_type_id);
    setSupplyTypeId(
      hasExistingType
        ? String(supply.supply_type_id)
        : supplyTypes[0]
          ? String(supplyTypes[0].id)
          : ""
    );
    setSupplyBrand(supply.brand);
    setSupplyDescription(supply.description ?? "");
    setSupplyFormError(null);
    setSupplyModalOpen(true);
  };

  const closeSupplyModal = () => {
    if (supplySubmitting) return;
    setSupplyModalOpen(false);
    setEditingSupply(null);
    setSupplyFormError(null);
  };

  const handleSupplySubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSupplyFormError(null);

    if (supplyTypes.length === 0) {
      setSupplyFormError("Cadastre um tipo de suprimento antes de salvar.");
      return;
    }

    const trimmedName = supplyName.trim();
    const trimmedBrand = supplyBrand.trim();
    const trimmedDescription = supplyDescription.trim();
    const parsedTypeId = Number(supplyTypeId);

    if (!trimmedName) {
      setSupplyFormError("Informe o nome do suprimento.");
      return;
    }
    if (!Number.isInteger(parsedTypeId) || parsedTypeId <= 0) {
      setSupplyFormError("Selecione um tipo de suprimento válido.");
      return;
    }
    if (!trimmedBrand) {
      setSupplyFormError("Informe a marca do suprimento.");
      return;
    }

    const payload: SupplyPayload = {
      name: trimmedName,
      supply_type_id: parsedTypeId,
      brand: trimmedBrand,
      description: trimmedDescription ? trimmedDescription : null,
    };

    if (isPreviewMode) {
      if (editingSupply) {
        setSupplies((prev) =>
          prev.map((item) =>
            item.id === editingSupply.id ? { ...item, ...payload } : item
          )
        );
      } else {
        setSupplies((prev) => {
          const nextId = prev.reduce((max, item) => Math.max(max, item.id), 0) + 1;
          return [...prev, { id: nextId, ...payload }];
        });
      }
      setSupplyModalOpen(false);
      setEditingSupply(null);
      return;
    }

    setSupplySubmitting(true);
    try {
      if (editingSupply) {
        const updated = await updateSupply(editingSupply.id, payload);
        setSupplies((prev) =>
          prev.map((item) => (item.id === editingSupply.id ? updated : item))
        );
      } else {
        const created = await createSupply(payload);
        setSupplies((prev) => [...prev, created]);
      }
      setSupplyModalOpen(false);
      setEditingSupply(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setSupplyModalOpen(false);
        setEditingSupply(null);
        setNotice("Suprimento não encontrado no servidor; a lista foi atualizada.");
        void loadData(false);
        return;
      }
      if (err instanceof ApiError && err.status === 409) {
        setSupplyFormError(
          err.detail.trim() ? err.detail : "Já existe um suprimento com estes dados."
        );
        return;
      }
      setSupplyFormError(getErrorMessage(err, "Não foi possível salvar o suprimento."));
    } finally {
      setSupplySubmitting(false);
    }
  };

  const openDeleteSupplyModal = (supply: Supply) => {
    setNotice(null);
    setDeletingSupply(supply);
    setDeleteSupplyError(null);
  };

  const closeDeleteSupplyModal = () => {
    if (deleteSupplySubmitting) return;
    setDeletingSupply(null);
    setDeleteSupplyError(null);
  };

  const handleConfirmDeleteSupply = async () => {
    if (!deletingSupply) return;

    if (isPreviewMode) {
      setSupplies((prev) => prev.filter((item) => item.id !== deletingSupply.id));
      setDeletingSupply(null);
      return;
    }

    setDeleteSupplySubmitting(true);
    setDeleteSupplyError(null);
    try {
      await deleteSupply(deletingSupply.id);
      setSupplies((prev) => prev.filter((item) => item.id !== deletingSupply.id));
      setDeletingSupply(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 400) {
          setDeleteSupplyError(
            "Não é possível excluir: este suprimento possui impressoras vinculadas."
          );
          return;
        }
        if (err.status === 404) {
          setDeletingSupply(null);
          setNotice("Suprimento não encontrado no servidor; a lista foi atualizada.");
          void loadData(false);
          return;
        }
        if (err.status === 409) {
          setDeleteSupplyError(
            err.detail.trim()
              ? err.detail
              : "Conflito ao excluir o suprimento. Atualize a lista e tente novamente."
          );
          return;
        }
      }
      setDeleteSupplyError(getErrorMessage(err, "Não foi possível excluir o suprimento."));
    } finally {
      setDeleteSupplySubmitting(false);
    }
  };

  const openCreateTypeModal = () => {
    setNotice(null);
    setEditingType(null);
    setTypeName("");
    setTypeFormError(null);
    setTypeModalOpen(true);
  };

  const openEditTypeModal = (supplyType: SupplyType) => {
    setNotice(null);
    setEditingType(supplyType);
    setTypeName(supplyType.name);
    setTypeFormError(null);
    setTypeModalOpen(true);
  };

  const closeTypeModal = () => {
    if (typeSubmitting) return;
    setTypeModalOpen(false);
    setEditingType(null);
    setTypeFormError(null);
  };

  const handleTypeSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTypeFormError(null);

    const trimmedName = typeName.trim();
    if (!trimmedName) {
      setTypeFormError("Informe o nome do tipo de suprimento.");
      return;
    }

    const payload: SupplyTypePayload = { name: trimmedName };

    if (isPreviewMode) {
      if (editingType) {
        setSupplyTypes((prev) =>
          prev.map((item) =>
            item.id === editingType.id ? { ...item, ...payload } : item
          )
        );
      } else {
        setSupplyTypes((prev) => {
          const nextId = prev.reduce((max, item) => Math.max(max, item.id), 0) + 1;
          return [...prev, { id: nextId, ...payload }];
        });
      }
      setTypeModalOpen(false);
      setEditingType(null);
      return;
    }

    setTypeSubmitting(true);
    try {
      if (editingType) {
        const updated = await updateSupplyType(editingType.id, payload);
        setSupplyTypes((prev) =>
          prev.map((item) => (item.id === editingType.id ? updated : item))
        );
      } else {
        const created = await createSupplyType(payload);
        setSupplyTypes((prev) => [...prev, created]);
      }
      setTypeModalOpen(false);
      setEditingType(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setTypeModalOpen(false);
        setEditingType(null);
        setNotice("Tipo de suprimento não encontrado no servidor; a lista foi atualizada.");
        void loadData(false);
        return;
      }
      if (err instanceof ApiError && err.status === 409) {
        setTypeFormError(
          err.detail.trim() ? err.detail : "Já existe um tipo de suprimento com este nome."
        );
        return;
      }
      setTypeFormError(
        getErrorMessage(err, "Não foi possível salvar o tipo de suprimento.")
      );
    } finally {
      setTypeSubmitting(false);
    }
  };

  const openDeleteTypeModal = (supplyType: SupplyType) => {
    setNotice(null);
    setDeletingType(supplyType);
    setDeleteTypeError(null);
  };

  const closeDeleteTypeModal = () => {
    if (deleteTypeSubmitting) return;
    setDeletingType(null);
    setDeleteTypeError(null);
  };

  const handleConfirmDeleteType = async () => {
    if (!deletingType) return;

    if (isPreviewMode) {
      const hasLinkedSupplies = supplies.some(
        (supply) => supply.supply_type_id === deletingType.id
      );
      if (hasLinkedSupplies) {
        setDeleteTypeError(
          "Não é possível excluir: existem suprimentos vinculados a este tipo."
        );
        return;
      }
      setSupplyTypes((prev) => prev.filter((item) => item.id !== deletingType.id));
      if (supplyTypeFilter === String(deletingType.id)) {
        setSupplyTypeFilter("");
      }
      setDeletingType(null);
      return;
    }

    setDeleteTypeSubmitting(true);
    setDeleteTypeError(null);
    try {
      await deleteSupplyType(deletingType.id);
      setSupplyTypes((prev) => prev.filter((item) => item.id !== deletingType.id));
      if (supplyTypeFilter === String(deletingType.id)) {
        setSupplyTypeFilter("");
      }
      setDeletingType(null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 400) {
          setDeleteTypeError(
            "Não é possível excluir: existem suprimentos vinculados a este tipo."
          );
          return;
        }
        if (err.status === 404) {
          setDeletingType(null);
          setNotice("Tipo de suprimento não encontrado no servidor; a lista foi atualizada.");
          void loadData(false);
          return;
        }
        if (err.status === 409) {
          setDeleteTypeError(
            err.detail.trim()
              ? err.detail
              : "Conflito ao excluir o tipo de suprimento. Atualize a lista e tente novamente."
          );
          return;
        }
      }
      setDeleteTypeError(
        getErrorMessage(err, "Não foi possível excluir o tipo de suprimento.")
      );
    } finally {
      setDeleteTypeSubmitting(false);
    }
  };

  const isInitialLoading = !isPreviewMode && loading && !hasLoaded;
  const hasSupplyFilters = supplySearch.trim() !== "" || supplyTypeFilter !== "";
  const hasTypeFilters = typeSearch.trim() !== "";

  if (isInitialLoading) {
    return <SuprimentosSkeleton />;
  }

  return (
    <div className="space-y-5 min-w-0">
      {!isPreviewMode && error && (
        <Card>
          <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4">
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Não foi possível carregar os suprimentos
              </p>
              <p className="text-xs text-[var(--text-secondary)]">{error}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadData(!hasLoaded)}
            >
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      )}

      {notice && (
        <div
          role="status"
          className="t-text-swap flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]"
        >
          <span>{notice}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setNotice(null)}>
            Dispensar
          </Button>
        </div>
      )}

      {(isPreviewMode || hasLoaded) && (
        <>
          <UnderlineTabs
            items={tabItems}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Seções de suprimentos"
          />

          <div className="flex flex-col items-stretch sm:flex-row sm:items-end sm:justify-between gap-2.5">
            <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 min-w-0 w-full sm:flex-1">
              <div className="space-y-1 min-w-0 w-full sm:w-auto sm:flex-1 sm:min-w-[200px] sm:max-w-[300px]">
                <label
                  htmlFor="supply-search"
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
                    id="supply-search"
                    value={activeTab === "supplies" ? supplySearch : typeSearch}
                    onChange={(event) =>
                      activeTab === "supplies"
                        ? setSupplySearch(event.target.value)
                        : setTypeSearch(event.target.value)
                    }
                    placeholder={
                      activeTab === "supplies" ? "Buscar suprimento..." : "Buscar tipo..."
                    }
                    aria-label={
                      activeTab === "supplies"
                        ? "Buscar suprimento"
                        : "Buscar tipo de suprimento"
                    }
                    className="pl-9"
                  />
                </div>
              </div>

              {activeTab === "supplies" && (
                <div className="space-y-1 min-w-0 w-full sm:w-48">
                  <label
                    htmlFor="supply-type-filter"
                    className="block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    Tipo
                  </label>
                  <NativeSelect
                    id="supply-type-filter"
                    value={supplyTypeFilter}
                    onChange={(event) => setSupplyTypeFilter(event.target.value)}
                    aria-label="Filtrar por tipo de suprimento"
                  >
                    <option value="">Todos</option>
                    {supplyTypes.map((type) => (
                      <option key={type.id} value={String(type.id)}>
                        {type.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0">
              <Button
                type="button"
                variant="secondary"
                onClick={handleRefresh}
                disabled={refreshing}
                className="flex-1 sm:flex-initial"
              >
                <RefreshCw
                  className={cn("w-4 h-4", refreshing && "animate-spin")}
                  aria-hidden="true"
                />
                <span>Atualizar</span>
              </Button>
              {canManage &&
                (activeTab === "supplies" ? (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={openCreateSupplyModal}
                    className="flex-1 sm:flex-initial"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Novo suprimento</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={openCreateTypeModal}
                    className="flex-1 sm:flex-initial"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Novo tipo</span>
                  </Button>
                ))}
            </div>
          </div>

          {activeTab === "supplies" ? (
            <div role="tabpanel" aria-label="Suprimentos">
              <Card>
                <CardContent className="p-0">
                  {filteredSupplies.length === 0 ? (
                    <EmptyState
                      message={
                        hasSupplyFilters
                          ? "Nenhum suprimento encontrado para os filtros aplicados."
                          : "Nenhum suprimento cadastrado."
                      }
                      description={
                        hasSupplyFilters
                          ? "Tente ajustar a busca ou limpar o filtro de tipo."
                          : canManage
                            ? "Cadastre o primeiro suprimento para vinculá-lo às impressoras."
                            : undefined
                      }
                      action={
                        hasSupplyFilters ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={clearSupplyFilters}
                          >
                            Limpar filtros
                          </Button>
                        ) : canManage ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={openCreateSupplyModal}
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                            <span>Novo suprimento</span>
                          </Button>
                        ) : undefined
                      }
                    />
                  ) : (
                    <>
                      <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                        {filteredSupplies.map((supply) => {
                          const typeName =
                            typeById.get(supply.supply_type_id)?.name ??
                            `Tipo #${supply.supply_type_id}`;

                          return (
                            <div key={supply.id} className="p-4 space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="font-medium text-[13px] text-[var(--text-primary)] break-words">
                                    {supply.name}
                                  </div>
                                  {supply.description?.trim() && (
                                    <div className="text-xs text-[var(--text-muted)] mt-0.5 break-words">
                                      {supply.description.trim()}
                                    </div>
                                  )}
                                </div>
                                {canManage && (
                                  <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-1">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`Editar ${supply.name}`}
                                      title="Editar"
                                      onClick={() => openEditSupplyModal(supply)}
                                    >
                                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`Excluir ${supply.name}`}
                                      title="Excluir"
                                      className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                      onClick={() => openDeleteSupplyModal(supply)}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    </Button>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                                <Badge tone="neutral">{typeName}</Badge>
                                <span className="truncate">{supply.brand}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-[13px] border-collapse">
                          <thead>
                            <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                              <th className="text-left py-2.5 pl-5 pr-3 font-medium">Suprimento</th>
                              <th className="text-left py-2.5 px-3 font-medium">Tipo</th>
                              <th
                                className={cn(
                                  "text-left py-2.5 font-medium",
                                  canManage ? "px-3" : "pl-3 pr-5"
                                )}
                              >
                                Marca
                              </th>
                              {canManage && (
                                <th className="text-right py-2.5 pl-3 pr-5 font-medium w-28">
                                  Ações
                                </th>
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {filteredSupplies.map((supply) => {
                              const typeName =
                                typeById.get(supply.supply_type_id)?.name ??
                                `Tipo #${supply.supply_type_id}`;

                              return (
                                <tr
                                  key={supply.id}
                                  className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                                >
                                  <td className="py-2.5 pl-5 pr-3">
                                    <div className="font-medium text-[var(--text-primary)]">
                                      {supply.name}
                                    </div>
                                    {supply.description?.trim() && (
                                      <div className="text-xs text-[var(--text-muted)] mt-0.5">
                                        {supply.description.trim()}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <Badge tone="neutral">{typeName}</Badge>
                                  </td>
                                  <td
                                    className={cn(
                                      "py-2.5 text-[var(--text-secondary)]",
                                      canManage ? "px-3" : "pl-3 pr-5"
                                    )}
                                  >
                                    {supply.brand}
                                  </td>
                                  {canManage && (
                                    <td className="py-2.5 pl-3 pr-5">
                                      <div className="flex items-center justify-end gap-1">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          aria-label={`Editar ${supply.name}`}
                                          title="Editar"
                                          onClick={() => openEditSupplyModal(supply)}
                                        >
                                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          aria-label={`Excluir ${supply.name}`}
                                          title="Excluir"
                                          className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                          onClick={() => openDeleteSupplyModal(supply)}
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
            </div>
          ) : (
            <div role="tabpanel" aria-label="Tipos de suprimento">
              <Card>
                <CardContent className="p-0">
                  {filteredSupplyTypes.length === 0 ? (
                    <EmptyState
                      message={
                        hasTypeFilters
                          ? `Nenhum tipo encontrado para "${typeSearch.trim()}".`
                          : "Nenhum tipo de suprimento cadastrado."
                      }
                      description={
                        hasTypeFilters
                          ? "Tente buscar por outro termo ou limpe o filtro."
                          : canManage
                            ? "Cadastre um tipo para categorizar os suprimentos."
                            : undefined
                      }
                      action={
                        hasTypeFilters ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setTypeSearch("")}
                          >
                            Limpar filtros
                          </Button>
                        ) : canManage ? (
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={openCreateTypeModal}
                          >
                            <Plus className="w-4 h-4" aria-hidden="true" />
                            <span>Novo tipo</span>
                          </Button>
                        ) : undefined
                      }
                    />
                  ) : (
                    <>
                      <div className="md:hidden divide-y divide-[var(--border-subtle)]">
                        {filteredSupplyTypes.map((supplyType) => {
                          const linkedCount = supplyCountByTypeId.get(supplyType.id) ?? 0;

                          return (
                            <div
                              key={supplyType.id}
                              className="p-4 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="font-medium text-[13px] text-[var(--text-primary)] break-words">
                                  {supplyType.name}
                                </div>
                                <div className="text-xs text-[var(--text-muted)] tabular-nums">
                                  {linkedCount}{" "}
                                  {linkedCount === 1
                                    ? "suprimento vinculado"
                                    : "suprimentos vinculados"}
                                </div>
                              </div>
                              {canManage && (
                                <div className="flex items-center gap-1 shrink-0 -mr-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Editar ${supplyType.name}`}
                                    title="Editar"
                                    onClick={() => openEditTypeModal(supplyType)}
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Excluir ${supplyType.name}`}
                                    title="Excluir"
                                    className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                    onClick={() => openDeleteTypeModal(supplyType)}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </Button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-[13px] border-collapse">
                          <thead>
                            <tr className="text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]">
                              <th className="text-left py-2.5 pl-5 pr-3 font-medium">Tipo</th>
                              <th
                                className={cn(
                                  "text-left py-2.5 font-medium",
                                  canManage ? "px-3" : "pl-3 pr-5"
                                )}
                              >
                                Suprimentos vinculados
                              </th>
                              {canManage && (
                                <th className="text-right py-2.5 pl-3 pr-5 font-medium w-28">
                                  Ações
                                </th>
                              )}
                            </tr>
                          </thead>
                          <tbody>
                            {filteredSupplyTypes.map((supplyType) => {
                              const linkedCount = supplyCountByTypeId.get(supplyType.id) ?? 0;

                              return (
                                <tr
                                  key={supplyType.id}
                                  className="border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)] transition-colors"
                                >
                                  <td className="py-2.5 pl-5 pr-3 font-medium text-[var(--text-primary)]">
                                    {supplyType.name}
                                  </td>
                                  <td
                                    className={cn(
                                      "py-2.5 text-[var(--text-secondary)] tabular-nums",
                                      canManage ? "px-3" : "pl-3 pr-5"
                                    )}
                                  >
                                    {linkedCount}
                                  </td>
                                  {canManage && (
                                    <td className="py-2.5 pl-3 pr-5">
                                      <div className="flex items-center justify-end gap-1">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          aria-label={`Editar ${supplyType.name}`}
                                          title="Editar"
                                          onClick={() => openEditTypeModal(supplyType)}
                                        >
                                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon-sm"
                                          aria-label={`Excluir ${supplyType.name}`}
                                          title="Excluir"
                                          className="hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]"
                                          onClick={() => openDeleteTypeModal(supplyType)}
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
            </div>
          )}
        </>
      )}

      {supplyModalOpen && (
        <ModalDialog
          titleId="supply-modal-title"
          title={editingSupply ? "Editar suprimento" : "Novo suprimento"}
          description="Preencha os dados do suprimento para identificação nas impressoras."
          disabled={supplySubmitting}
          onClose={closeSupplyModal}
        >
          <form onSubmit={handleSupplySubmit} className="space-y-4" noValidate>
            {supplyFormError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {supplyFormError}
              </div>
            )}

            {supplyTypes.length === 0 && (
              <div
                role="status"
                className="rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-warn-bg)] text-[var(--status-warn)]"
              >
                Nenhum tipo de suprimento cadastrado. Cadastre um tipo na aba "Tipos de
                suprimento" antes de continuar.
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="supply-name"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Nome
              </label>
              <Input
                id="supply-name"
                type="text"
                autoFocus
                required
                disabled={supplySubmitting}
                value={supplyName}
                onChange={(event) => setSupplyName(event.target.value)}
                placeholder="Ex.: CF258A Preto"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="supply-type"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Tipo de suprimento
              </label>
              <NativeSelect
                id="supply-type"
                required
                disabled={supplySubmitting || supplyTypes.length === 0}
                value={supplyTypeId}
                onChange={(event) => setSupplyTypeId(event.target.value)}
              >
                {supplyTypes.length === 0 ? (
                  <option value="">Nenhum tipo cadastrado</option>
                ) : (
                  supplyTypes.map((type) => (
                    <option key={type.id} value={String(type.id)}>
                      {type.name}
                    </option>
                  ))
                )}
              </NativeSelect>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="supply-brand"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Marca
              </label>
              <Input
                id="supply-brand"
                type="text"
                required
                disabled={supplySubmitting}
                value={supplyBrand}
                onChange={(event) => setSupplyBrand(event.target.value)}
                placeholder="Ex.: HP"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="supply-description"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Descrição
              </label>
              <textarea
                id="supply-description"
                disabled={supplySubmitting}
                value={supplyDescription}
                onChange={(event) => setSupplyDescription(event.target.value)}
                placeholder="Opcional: rendimento ou observações"
                className={TEXTAREA_CLASSES}
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={supplySubmitting}
                onClick={closeSupplyModal}
                className="w-full sm:w-auto"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={supplySubmitting || supplyTypes.length === 0}
                className="w-full sm:w-auto"
              >
                {supplySubmitting ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </form>
        </ModalDialog>
      )}

      {deletingSupply && (
        <ModalDialog
          titleId="delete-supply-modal-title"
          title="Excluir suprimento"
          description={`Tem certeza que deseja excluir "${deletingSupply.name}"? Esta ação não pode ser desfeita.`}
          disabled={deleteSupplySubmitting}
          onClose={closeDeleteSupplyModal}
        >
          <div className="space-y-4">
            {deleteSupplyError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {deleteSupplyError}
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={deleteSupplySubmitting}
                onClick={closeDeleteSupplyModal}
                className="w-full sm:w-auto"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteSupplySubmitting}
                onClick={() => void handleConfirmDeleteSupply()}
                className="w-full sm:w-auto"
              >
                {deleteSupplySubmitting ? "Excluindo..." : "Excluir"}
              </Button>
            </div>
          </div>
        </ModalDialog>
      )}

      {typeModalOpen && (
        <ModalDialog
          titleId="type-modal-title"
          title={editingType ? "Editar tipo de suprimento" : "Novo tipo de suprimento"}
          description="Defina o nome da categoria utilizada pelos suprimentos."
          disabled={typeSubmitting}
          onClose={closeTypeModal}
        >
          <form onSubmit={handleTypeSubmit} className="space-y-4" noValidate>
            {typeFormError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {typeFormError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="supply-type-name"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Nome
              </label>
              <Input
                id="supply-type-name"
                type="text"
                autoFocus
                required
                disabled={typeSubmitting}
                value={typeName}
                onChange={(event) => setTypeName(event.target.value)}
                placeholder="Ex.: Toner"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={typeSubmitting}
                onClick={closeTypeModal}
                className="w-full sm:w-auto"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={typeSubmitting}
                className="w-full sm:w-auto"
              >
                {typeSubmitting ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </form>
        </ModalDialog>
      )}

      {deletingType && (
        <ModalDialog
          titleId="delete-type-modal-title"
          title="Excluir tipo de suprimento"
          description={`Tem certeza que deseja excluir "${deletingType.name}"? Esta ação não pode ser desfeita.`}
          disabled={deleteTypeSubmitting}
          onClose={closeDeleteTypeModal}
        >
          <div className="space-y-4">
            {deleteTypeError && (
              <div
                role="alert"
                className="t-text-swap rounded-lg px-3 py-2 text-xs font-medium bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              >
                {deleteTypeError}
              </div>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={deleteTypeSubmitting}
                onClick={closeDeleteTypeModal}
                className="w-full sm:w-auto"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteTypeSubmitting}
                onClick={() => void handleConfirmDeleteType()}
                className="w-full sm:w-auto"
              >
                {deleteTypeSubmitting ? "Excluindo..." : "Excluir"}
              </Button>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
