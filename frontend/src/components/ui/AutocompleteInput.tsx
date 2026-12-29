import * as React from "react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  filterAutocompleteOptions,
  getHighlightSegments,
  prepareAutocompleteOptions,
  type AutocompleteOption,
} from "../../lib/autocomplete";
import { cn } from "../../lib/utils";

export type { AutocompleteOption };

export interface AutocompleteInputProps {
  id?: string;
  options: AutocompleteOption[];
  value: string;
  onChange: (value: string) => void;
  onSelect?: (option: AutocompleteOption) => void;
  placeholder?: string;
  label?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
  clearable?: boolean;
  allowCreateHint?: boolean;
  showCount?: boolean;
  maxVisible?: number;
  emptyMessage?: string;
  leadingIcon?: React.ReactNode;
  className?: string;
  inputClassName?: string;
}

const inputBaseClasses =
  "h-9 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

export function AutocompleteInput({
  id,
  options,
  value,
  onChange,
  onSelect,
  placeholder,
  label,
  ariaLabel,
  disabled = false,
  required = false,
  clearable = false,
  allowCreateHint = false,
  showCount = false,
  maxVisible = 8,
  emptyMessage,
  leadingIcon,
  className,
  inputClassName,
}: AutocompleteInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;

  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLLIElement | null)[]>([]);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [dropdownRect, setDropdownRect] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    openUpward: boolean;
  } | null>(null);

  const prepared = useMemo(() => prepareAutocompleteOptions(options), [options]);
  const { items, hasExactMatch } = useMemo(
    () => filterAutocompleteOptions(prepared, value, maxVisible),
    [prepared, value, maxVisible]
  );

  const trimmedValue = value.trim();
  const showCreateHint = Boolean(
    allowCreateHint && trimmedValue.length > 0 && !hasExactMatch
  );
  const showEmpty = Boolean(emptyMessage && items.length === 0 && !showCreateHint);
  const hasDropdownContent = items.length > 0 || showCreateHint || showEmpty;
  const isDropdownVisible = isOpen && !disabled && hasDropdownContent;

  const resolvedActiveIndex =
    isDropdownVisible && activeIndex >= 0 && activeIndex < items.length
      ? activeIndex
      : -1;
  const activeOptionId =
    resolvedActiveIndex >= 0
      ? `${inputId}-option-${resolvedActiveIndex}`
      : undefined;

  const updateDropdownPosition = useCallback(() => {
    const el = inputRef.current;
    if (!el || typeof window === "undefined") return;

    const rect = el.getBoundingClientRect();
    const viewportPadding = 12;
    const gap = 6;
    const spaceBelow = window.innerHeight - rect.bottom - viewportPadding - gap;
    const spaceAbove = rect.top - viewportPadding - gap;
    const openUpward = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availableSpace = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(264, Math.floor(availableSpace)));
    const maxAllowedWidth = Math.max(160, window.innerWidth - viewportPadding * 2);
    const width = Math.min(Math.max(rect.width, 220), maxAllowedWidth);
    const left = Math.max(
      viewportPadding,
      Math.min(rect.left, window.innerWidth - viewportPadding - width)
    );

    setDropdownRect(
      openUpward
        ? {
            bottom: window.innerHeight - rect.top + gap,
            left,
            width,
            maxHeight,
            openUpward,
          }
        : {
            top: rect.bottom + gap,
            left,
            width,
            maxHeight,
            openUpward,
          }
    );
  }, []);

  useLayoutEffect(() => {
    if (!isDropdownVisible) {
      setDropdownRect(null);
      return;
    }
    updateDropdownPosition();
    window.addEventListener("resize", updateDropdownPosition);
    window.addEventListener("scroll", updateDropdownPosition, true);
    return () => {
      window.removeEventListener("resize", updateDropdownPosition);
      window.removeEventListener("scroll", updateDropdownPosition, true);
    };
  }, [isDropdownVisible, updateDropdownPosition]);

  useEffect(() => {
    if (!isDropdownVisible || resolvedActiveIndex < 0) return;
    optionRefs.current[resolvedActiveIndex]?.scrollIntoView({
      block: "nearest",
    });
  }, [isDropdownVisible, resolvedActiveIndex]);

  const showClearButton = Boolean(clearable && value.length > 0 && !disabled);

  const closeDropdown = () => {
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const selectOption = (option: AutocompleteOption) => {
    onChange(option.value);
    onSelect?.(option);
    closeDropdown();
  };

  const handleFocus = () => {
    if (disabled) return;
    setIsOpen(true);
  };

  const handleBlur = () => {
    closeDropdown();
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.value);
    if (!disabled) {
      setIsOpen(true);
    }
    setActiveIndex(-1);
  };

  const handleClear = () => {
    onChange("");
    setActiveIndex(-1);
    setIsOpen(true);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (event.key === "Escape") {
      if (isDropdownVisible) {
        event.preventDefault();
        event.stopPropagation();
        event.nativeEvent.stopPropagation();
        event.nativeEvent.stopImmediatePropagation?.();
        closeDropdown();
      } else if (isOpen) {
        closeDropdown();
      }
      return;
    }

    if (event.key === "Tab") {
      closeDropdown();
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      }
      if (items.length === 0) return;
      if (!isDropdownVisible || resolvedActiveIndex < 0) {
        setActiveIndex(0);
      } else {
        setActiveIndex((resolvedActiveIndex + 1) % items.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      }
      if (items.length === 0) return;
      if (!isDropdownVisible || resolvedActiveIndex < 0) {
        setActiveIndex(items.length - 1);
      } else {
        setActiveIndex((resolvedActiveIndex - 1 + items.length) % items.length);
      }
      return;
    }

    if (event.key === "Enter") {
      if (isDropdownVisible && resolvedActiveIndex >= 0) {
        const selected = items[resolvedActiveIndex];
        if (selected) {
          event.preventDefault();
          selectOption(selected.option);
        }
      }
    }
  };

  return (
    <div className={cn("relative", className)}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
        >
          {label}
        </label>
      )}

      <div className="relative flex items-center">
        {leadingIcon && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 flex items-center text-[var(--text-muted)]"
          >
            {leadingIcon}
          </span>
        )}

        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={isDropdownVisible}
          aria-controls={isDropdownVisible && items.length > 0 ? listboxId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          className={cn(
            inputBaseClasses,
            leadingIcon && "pl-9",
            showClearButton && "pr-8",
            inputClassName
          )}
        />

        {showClearButton && (
          <button
            type="button"
            aria-label="Limpar"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleClear}
            className="t-press absolute right-2 inline-flex size-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {isDropdownVisible &&
        dropdownRect &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            style={{
              position: "fixed",
              top: dropdownRect.top,
              bottom: dropdownRect.bottom,
              left: dropdownRect.left,
              width: dropdownRect.width,
              transformOrigin: dropdownRect.openUpward ? "bottom center" : "top center",
            }}
            className="t-dropdown z-[60] overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-surface)]"
          >
            {items.length > 0 ? (
              <ul
                id={listboxId}
                role="listbox"
                style={{ maxHeight: dropdownRect.maxHeight }}
                className="overflow-y-auto py-1"
              >
                {items.map((preparedItem, index) => {
                  const { option, displayLabel } = preparedItem;
                  const optionId = `${inputId}-option-${index}`;
                  const isActive = index === resolvedActiveIndex;
                  const segments = getHighlightSegments(displayLabel, value);
                  const hasMatch = segments.some((segment) => segment.match);

                  return (
                    <li
                      key={`${option.value}-${index}`}
                      ref={(el) => {
                        optionRefs.current[index] = el;
                      }}
                      id={optionId}
                      role="option"
                      aria-selected={isActive}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectOption(option)}
                      className={cn(
                        "flex items-center justify-between gap-2 px-3 py-2 cursor-pointer transition-colors",
                        isActive
                          ? "bg-[var(--bg-subtle)]"
                          : "hover:bg-[var(--bg-hover)]"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="truncate text-[13px]">
                            {segments.map((segment, segmentIndex) => (
                              <span
                                key={segmentIndex}
                                className={
                                  segment.match
                                    ? "font-semibold text-[var(--text-primary)]"
                                    : hasMatch
                                      ? "text-[var(--text-secondary)]"
                                      : "text-[var(--text-primary)]"
                                }
                              >
                                {segment.text}
                              </span>
                            ))}
                          </span>

                          {option.badge && (
                            <span className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                              {option.badge}
                            </span>
                          )}
                        </div>

                        {option.sublabel && (
                          <div className="truncate text-[11px] text-[var(--text-muted)]">
                            {option.sublabel}
                          </div>
                        )}
                      </div>

                      {showCount && typeof option.count === "number" && (
                        <span className="shrink-0 font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                          {option.count}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : showEmpty ? (
              <div
                role="status"
                className="px-3 py-2.5 text-xs text-[var(--text-muted)]"
              >
                {emptyMessage}
              </div>
            ) : null}

            {showCreateHint && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={closeDropdown}
                className="t-press flex w-full items-center gap-1 border-t border-[var(--border-subtle)] px-3 py-2 text-left text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]/40"
              >
                <span>Cadastrar novo:</span>
                <span className="truncate font-medium text-[var(--text-primary)]">
                  &quot;{trimmedValue}&quot;
                </span>
              </button>
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
