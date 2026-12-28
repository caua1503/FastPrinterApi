import React, { useState } from "react";
import type { PageKey } from "./types";
import {
  initialPrinters,
  initialRecargas,
  initialManutencoes,
  initialAlertas,
} from "./data/mockData";
import { ThemeProvider } from "./context/ThemeContext";
import { Sidebar } from "./components/layout/Sidebar";
import { Topbar } from "./components/layout/Topbar";
import { DashboardPage } from "./pages/DashboardPage";
import { ImpressorasPage } from "./pages/ImpressorasPage";
import { ManutencoesPage } from "./pages/ManutencoesPage";
import { RecargasPage } from "./pages/RecargasPage";
import { AlertasPage } from "./pages/AlertasPage";
import { RelatoriosPage } from "./pages/RelatoriosPage";
import { ConfiguracoesPage } from "./pages/ConfiguracoesPage";
import "./index.css";

export function App() {
  const [activePage, setActivePage] = useState<PageKey>("dashboard");
  const [printers] = useState(initialPrinters);
  const [recargas] = useState(initialRecargas);
  const [manutencoes] = useState(initialManutencoes);
  const [alertas] = useState(initialAlertas);

  return (
    <ThemeProvider>
      <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased">
        <Sidebar activePage={activePage} onSelectPage={setActivePage} />

        <div className="flex-1 flex flex-col min-w-0">
          <Topbar activePage={activePage} onSelectPage={setActivePage} />

          <main className="flex-1 overflow-y-auto">
            <div key={activePage} className="t-panel-reveal max-w-6xl mx-auto px-6 py-6">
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
            </div>
          </main>
        </div>
      </div>
    </ThemeProvider>
  );
}

export default App;
