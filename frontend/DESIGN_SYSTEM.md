# FastPrinter — Minimal Enterprise Design System

Padrão visual do `frontend/` (React 19 + Tailwind CSS v4 + `lucide-react`), orientado a clareza operacional, 95% neutro, com cor reservada a status semânticos.

## 1. Temas (`data-theme` em `<html>`)

Persistido em `localStorage` (`fastprinter-theme`, padrão `white`) via `ThemeProvider` (`src/context/ThemeContext.tsx`) com script inline anti-FOUC em `src/index.html`. Modos: `white`, `soft-dark`, `dark`.

| Categoria | Tokens (`src/index.css`) |
|---|---|
| Superfícies | `--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--bg-hover`, `--bg-active` |
| Bordas | `--border` (divisores/cards/inputs), `--border-subtle` (linhas de tabela/listas) |
| Texto | `--text-primary`, `--text-secondary`, `--text-muted` |
| Ação primária | `--accent`, `--accent-fg` |
| Status | `--status-ok`, `--status-info`, `--status-warn`, `--status-danger` e respectivos `*-bg` translúcidos |

Nunca usar cores hex fixas ou classes Tailwind dependentes de tema claro (`bg-white`, `text-slate-*`, `bg-emerald-50`).

## 2. Micro-transições (`src/index.css`)

Tokens: `--t-duration-fast` (140ms), `--t-duration-base` (220ms), `--t-duration-slow` (300ms), `--t-ease-out`, `--t-distance` (6px), `--t-blur` (3px).

- `.t-panel-reveal`: entrada de página/painel na navegação.
- `.t-text-swap`: troca de título no `Topbar` e feedbacks inline.
- `.t-number-pop`: atualização de valores em `KpiCard`.
- `.t-icon-swap`: troca de ícone em controles de estado (`ThemeSwitcher`).
- `.t-dropdown`: abertura de popovers/menus (`transform-origin: top right`).
- `.t-press`: feedback tátil discreto (`scale(0.98)`) em botões.

Todas respeitam `@media (prefers-reduced-motion: reduce)` automaticamente.

## 3. Primitivos (`src/components/ui/`)

- `card.tsx`: `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter`.
- `button.tsx`: `Button` (`variant`: `primary` | `secondary` | `ghost` | `destructive`; `type="button"` por padrão; inclui `.t-press` e `focus-visible`).
- `input.tsx`: `Input` e `NativeSelect` estilizados com tokens de borda/foco.
- `StatusBadge.tsx`: `Badge` (`tone`: `neutral` | `ok` | `info` | `warn` | `danger`, prop `dot`), `StatusBadge` e `StatusDot` para `PrinterStatus`.
- `KpiCard.tsx`: KPI alinhado à esquerda com ponto opcional, valor `tabular-nums` e `.t-number-pop`.
- `EmptyState.tsx`: estado vazio padronizado para listas, grids e tabelas.
- `ThemeSwitcher.tsx`: seletor segmentado dos 3 temas (`role="radiogroup"`).

## 4. Regras para novas telas (Login, Departamentos, Usuários, API Keys)

- **Layout:** conteúdo sempre dentro de `max-w-6xl mx-auto px-6 py-6`; cards com `1px` `border-[var(--border)]`, `rounded-xl`, sem sombras pesadas ou faixas coloridas no topo.
- **Tipografia:** títulos sempre à esquerda em *sentence case*; números, datas, horários e percentuais sempre com `tabular-nums`.
- **Tabelas:** `thead` com `text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]`; linhas com `border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)]`; IDs discretos em `font-mono text-xs text-[var(--text-muted)]`.
- **Toolbars e formulários:** busca/filtros à esquerda, CTA primário único à direita; sempre associar `<label htmlFor>` aos inputs.
- **Acessibilidade:** `type="button"` em todo botão não-submit, `aria-label` em controles só-ícone e buscas, `focus-visible` visível e fechamento por `Escape` + clique fora em menus/modais.
