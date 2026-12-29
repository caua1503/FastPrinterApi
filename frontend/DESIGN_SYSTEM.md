# FastPrinter — Minimal Enterprise Design System

Padrão visual do `frontend/` (React 19 + Tailwind CSS v4 + `lucide-react`, servido/empacotado pelo Bun), orientado a clareza operacional, 95% neutro, com cor reservada a status semânticos.

## 1. Temas (`data-theme` em `<html>`)

Persistido em `localStorage` (`fastprinter-theme`, padrão `soft-dark`) via `ThemeProvider` (`src/context/ThemeContext.tsx`) com script inline anti-FOUC em `src/index.html`. Modos: `white`, `soft-dark`, `dark`.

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
- `.t-text-swap`: troca de título no `Topbar` e feedbacks inline (`Salvo`, `Copiado`).
- `.t-number-pop`: atualização de valores em `KpiCard`.
- `.t-icon-swap`: troca de ícone em controles de estado (`ThemeSwitcher`, `CopyableText`, visibilidade de senha).
- `.t-dropdown`: abertura de popovers/menus (`transform-origin: top right`).
- `.t-press`: feedback tátil discreto (`scale(0.98)`) em botões e KPIs clicáveis.

Todas respeitam `@media (prefers-reduced-motion: reduce)` automaticamente.

## 3. Primitivos (`src/components/ui/`)

- `card.tsx`: `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter`.
- `button.tsx`: `Button` (`variant`: `primary` | `secondary` | `ghost` | `destructive`; `type="button"` por padrão; inclui `.t-press` e `focus-visible`).
- `input.tsx`: `Input` e `NativeSelect` estilizados com tokens de borda/foco.
- `StatusBadge.tsx`: `Badge` (`tone`: `neutral` | `ok` | `info` | `warn` | `danger`, prop `dot`), `StatusBadge` e `StatusDot` para `PrinterStatus`.
- `KpiCard.tsx`: KPI alinhado à esquerda com ponto opcional, valor `tabular-nums`, `.t-number-pop`, `footer` opcional (ex.: barra segmentada `h-1.5`) e `onClick` opcional para navegação.
- `CopyableText.tsx`: `CopyableText` e `CopyableIp` para cópia em 1 clique com `navigator.clipboard.writeText` + fallback obrigatório via `<textarea>` e `document.execCommand("copy")` (HTTP LAN), com feedback `.t-press` + `.t-icon-swap` (`Check` + `Copiado` por `1500ms`).
- `Tabs.tsx`: `UnderlineTabs` com fundo transparente, borda inferior ativa (`border-b-2 border-[var(--accent)]`) e contador `font-mono tabular-nums` opcional.
- `EmptyState.tsx`: estado vazio padronizado com `action` opcional (`Limpar filtros`, `Tentar novamente`).
- `Modal.tsx`: diálogo acessível via `createPortal(..., document.body)` (`z-50`), *bottom sheet* no mobile (`rounded-t-2xl`, `p-0`) e centralizado em `sm+` (`rounded-xl`, `p-4`), com 3 zonas fixas (header com título/descrição opcional/botão `X` `size-9`, body `overflow-y-auto overscroll-contain`, footer fixo com `safe-area-inset-bottom`), *focus trap*, restauração de foco, *scroll lock* e `Escape` respeitando `defaultPrevented`. Escala de `z-index`: `Sidebar drawer: z-40/z-50`, `Modal: z-50`, `AutocompleteInput` portal: `z-[60]`.
- `ThemeSwitcher.tsx`: seletor segmentado dos 3 temas (`role="radiogroup"`).

## 4. Padrões de Layout, Tabelas e Dashboard

- **Shell & Roteamento:** conteúdo em `max-w-6xl mx-auto px-3.5 py-4 sm:px-6 sm:py-6` dentro de container raiz `min-h-dvh overflow-x-clip`; `Sidebar` (`Drawer < md`, rail `68px` em `md–lg`, completa `224px` em `lg+`) com badge numérico de alertas pendentes (`AlertsCountContext`); `RouterContext` preserva query params leves (`/impressoras?atencao=1`, `/impressoras?departamento=3`).
- **Densidade de Tabelas:** células com `py-2.5`; `thead` em `text-xs font-medium text-[var(--text-muted)] border-b border-[var(--border)]`; linhas com `border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-hover)]`. Começar pela entidade principal (sem coluna `ID` na 1ª posição); usar `tabular-nums` em números, datas, horários e IPs. Em `Impressoras`, compactar a célula principal em 2 linhas (`nome` + `marca · modelo` + `CopyableIp`).
- **Toolbars, Abas e Estabilidade:** toolbar em linha única (`flex flex-wrap items-end justify-between gap-3`) com busca/filtros à esquerda e `Atualizar` + único CTA primário à direita (condicionado por RBAC). Manter dados visíveis durante buscas/revalidações (zero flicker) e diferenciar estado vazio inicial vs filtrado (`Limpar filtros`).
- **Widgets do Dashboard:** mini-toolbar operacional + 4 `KpiCard` clicáveis + grid principal (`lg:grid-cols-[1.4fr_1fr]` com abas sublinhadas de atividade recente e alertas acionáveis) + grid inferior (`lg:grid-cols-2` com previsões urgentes e distribuição por departamento/insumo em barras horizontais CSS puras `h-1.5`).
- **Acessibilidade e Feedback:** `type="button"` em todo botão não-submit, `aria-label` em controles só-ícone, `<label htmlFor>` em inputs, `Escape` + clique fora em menus/modais, e zero `window.alert()`/`window.confirm()`.

## 5. Responsividade

- **Mobile (`< md`, `< 768px`, alvo `360px–430px`):** `Sidebar` fixa sai do fluxo horizontal e abre como **Drawer lateral** (`w-[248px] max-w-[82vw]`, backdrop, `Escape`, retorno de foco e `aria-expanded` no botão hambúrguer da `Topbar`). `ThemeSwitcher` colapsa em um único botão cíclico (`size-8`) abaixo de `sm` e o badge `Preview` fica compacto. KPIs em `grid-cols-2`, toolbars empilhadas sem corte à direita e listagens em cards compactos (`md:hidden`, ou `sm:hidden` em `Departamentos`).
- **Tablet (`md` até `lg`, `768px–1023px`):** `Sidebar` fixa em rail (`w-[68px]`) com `title` e `aria-label` em todos os itens; tabelas densas (`hidden md:block`) com `overflow-x-auto`.
- **Desktop e Ultrawide (`lg+`, `>= 1024px` / `1920px+`):** `Sidebar` completa (`w-[224px]`), `ThemeSwitcher` segmentado em 3 opções, conteúdo centralizado em `max-w-6xl` e grids multi-coluna (`lg:grid-cols-4`, `lg:grid-cols-[1.4fr_1fr]`, `lg:grid-cols-2`).
- **Prevenção de Overflow Horizontal:** raiz e `body` com `overflow-x: clip`; proibido `min-w-[...]` ou `w-[...]` fixo sem prefixo responsivo (`sm:`/`md:`); dropdowns limitados por `max-w-[calc(100vw-1.5rem)]`; abas/filtros horizontais com `overflow-x-auto no-scrollbar`; modais via primitivo `Modal` (`createPortal` em `document.body`, `max-h-[90dvh]`, *bottom sheet* no mobile, header/footer fixos e campos `text-base sm:text-[13px]` para evitar zoom em iOS/Android).
