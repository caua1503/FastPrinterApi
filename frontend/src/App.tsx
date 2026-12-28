import React, { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import {
  initialPrinters,
  initialRecargas,
  initialManutencoes,
  initialAlertas,
} from "./data/mockData";
import { ThemeProvider } from "./context/ThemeContext";
import { RouterProvider, LOGIN_PATH, getRouteByPath, useRouter } from "./context/RouterContext";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { Sidebar } from "./components/layout/Sidebar";
import { Topbar } from "./components/layout/Topbar";
import { Card, CardContent } from "./components/ui/card";
import { Button } from "./components/ui/button";
import { FirstAccessModal } from "./components/auth/FirstAccessModal";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ImpressorasPage } from "./pages/ImpressorasPage";
import { DepartamentosPage } from "./pages/DepartamentosPage";
import { SuprimentosPage } from "./pages/SuprimentosPage";
import { ManutencoesPage } from "./pages/ManutencoesPage";
import { RecargasPage } from "./pages/RecargasPage";
import { AlertasPage } from "./pages/AlertasPage";
import { RelatoriosPage } from "./pages/RelatoriosPage";
import { ConfiguracoesPage } from "./pages/ConfiguracoesPage";
import "./index.css";

function AppShell() {
  const { pathname, navigate, navigateToPage } = useRouter();
  const { user, isAuthenticated, isLoading, isPreview, hasRole } = useAuth();
  const [printers] = useState(initialPrinters);
  const [recargas] = useState(initialRecargas);
  const [manutencoes] = useState(initialManutencoes);
  const [alertas] = useState(initialAlertas);

  const isLoginRoute = pathname === LOGIN_PATH;
  const matchedRoute = getRouteByPath(pathname);

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      if (!isLoginRoute) {
        navigate(LOGIN_PATH, { replace: true });
      }
      return;
    }

    if (isLoginRoute && !isPreview && !user?.first_access) {
      navigate("/", { replace: true });
      return;
    }

    if (!isLoginRoute && !matchedRoute) {
      navigate("/", { replace: true });
    }
  }, [isLoading, isAuthenticated, isLoginRoute, isPreview, matchedRoute, user?.first_access, navigate]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-muted)] text-xs font-sans antialiased">
        Carregando sessão...
      </div>
    );
  }

  if (!isAuthenticated || (isLoginRoute && isPreview)) {
    return <LoginPage />;
  }

  // Block app shell & API calls until mandatory first-access password change is completed.
  if (user?.first_access) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased">
        <FirstAccessModal />
      </div>
    );
  }

  const activeRoute = matchedRoute ?? getRouteByPath("/")!;
  const activePage = activeRoute.page;
  const canAccessRoute = hasRole(activeRoute.minRole);

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased">
      <Sidebar activePage={activePage} onSelectPage={navigateToPage} />

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar activePage={activePage} onSelectPage={navigateToPage} />

        <main className="flex-1 overflow-y-auto">
          <div key={activePage} className="t-panel-reveal max-w-6xl mx-auto px-6 py-6">
            {!canAccessRoute ? (
              <Card>
                <CardContent className="py-10 flex flex-col items-center text-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-[var(--status-warn-bg)] text-[var(--status-warn)] flex items-center justify-center">
                    <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      Acesso restrito
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)] max-w-sm">
                      Seu perfil atual não possui permissão para acessar esta tela.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => navigateToPage("dashboard")}
                  >
                    Voltar para visão geral
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <>
                {activePage === "dashboard" && (
                  <DashboardPage
                    printers={printers}
                    recargas={recargas}
                    alertas={alertas}
                  />
                )}

                {activePage === "impressoras" && (
                  <ImpressorasPage printers={printers} />
                )}

                {activePage === "departamentos" && <DepartamentosPage />}

                {activePage === "suprimentos" && <SuprimentosPage />}

                {activePage === "manutencoes" && (
                  <ManutencoesPage manutencoes={manutencoes} />
                )}

                {activePage === "recargas" && (
                  <RecargasPage recargas={recargas} />
                )}

                {activePage === "alertas" && (
                  <AlertasPage alertas={alertas} />
                )}

                {activePage === "relatorios" && (
                  <RelatoriosPage
                    printers={printers}
                    recargas={recargas}
                    manutencoes={manutencoes}
                  />
                )}

                {activePage === "configuracoes" && <ConfiguracoesPage />}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <RouterProvider>
        <AuthProvider>
          <AppShell />
        </AuthProvider>
      </RouterProvider>
    </ThemeProvider>
  );
}

export default App;
