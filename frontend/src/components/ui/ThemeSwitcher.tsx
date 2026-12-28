import React from "react";
import { Sun, Contrast, Moon } from "lucide-react";
import { useTheme, type Theme } from "../../context/ThemeContext";
import { cn } from "../../lib/utils";

const options: { value: Theme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "white", label: "White", icon: Sun },
  { value: "soft-dark", label: "Soft Dark", icon: Contrast },
  { value: "dark", label: "Dark", icon: Moon },
];

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Tema da interface"
      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]"
    >
      {options.map((opt) => {
        const active = theme === opt.value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`Tema ${opt.label}`}
            title={opt.label}
            onClick={() => setTheme(opt.value)}
            className={cn(
              "t-press inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
              active
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent"
            )}
          >
            <Icon className={cn("w-3.5 h-3.5 shrink-0", active && "t-icon-swap")} />
            <span className="max-sm:hidden">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
