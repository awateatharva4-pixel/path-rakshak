import React from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { BenchmarksPage } from "./pages/BenchmarksPage";
import { FaultGuardPage } from "./pages/FaultGuardPage";
import { LandingPage } from "./pages/LandingPage";
import { PlannerRoiPage } from "./pages/PlannerRoiPage";
import { RecoveryConsolePage } from "./pages/RecoveryConsolePage";
import { SettingsPage } from "./pages/SettingsPage";
import { WomenSafetyPage } from "./pages/WomenSafetyPage";
import { AppProvider } from "./state/AppContext";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || "Unexpected rendering error." };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 40, maxWidth: 520, margin: "40px auto", textAlign: "center" }} className="card">
          <h1 className="serif-title" style={{ margin: "0 0 8px", fontSize: 24 }}>
            Something went wrong
          </h1>
          <p style={{ fontSize: 14, color: "var(--text-secondary)", margin: "0 0 16px" }}>
            {this.state.message}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.location.reload()}
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const NotFoundPage: React.FC = () => (
  <div style={{ padding: 48, textAlign: "center", maxWidth: 540, margin: "40px auto" }}>
    <h1 className="serif-title" style={{ fontSize: 28, margin: "0 0 8px" }}>
      We couldn&apos;t find that page
    </h1>
    <p style={{ fontSize: 14, color: "var(--text-secondary)", margin: "0 0 20px" }}>
      That link does not exist here. Let&apos;s take you back to the home screen or live map.
    </p>
    <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
      <Link to="/" className="btn" style={{ textDecoration: "none" }}>
        Home
      </Link>
      <Link to="/console" className="btn btn-primary" style={{ textDecoration: "none" }}>
        Open Map
      </Link>
    </div>
  </div>
);

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route element={<AppShell />}>
              <Route path="/console" element={<RecoveryConsolePage />} />
              <Route path="/reports" element={<FaultGuardPage />} />
              <Route path="/safety" element={<WomenSafetyPage />} />
              <Route path="/planner" element={<PlannerRoiPage />} />
              <Route path="/benchmarks" element={<BenchmarksPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
};

export default App;
