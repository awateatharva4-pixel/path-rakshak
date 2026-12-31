import React, { Suspense, lazy } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { GuidedTutorial } from "./components/tutorial/GuidedTutorial";
import { LandingPage } from "./pages/LandingPage";
import { AppProvider } from "./state/AppContext";

const RecoveryConsolePage = lazy(() =>
  import("./pages/RecoveryConsolePage").then((m) => ({ default: m.RecoveryConsolePage }))
);
const FaultGuardPage = lazy(() =>
  import("./pages/FaultGuardPage").then((m) => ({ default: m.FaultGuardPage }))
);
const WomenSafetyPage = lazy(() =>
  import("./pages/WomenSafetyPage").then((m) => ({ default: m.WomenSafetyPage }))
);
const PlannerRoiPage = lazy(() =>
  import("./pages/PlannerRoiPage").then((m) => ({ default: m.PlannerRoiPage }))
);
const BenchmarksPage = lazy(() =>
  import("./pages/BenchmarksPage").then((m) => ({ default: m.BenchmarksPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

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

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("[PathRakshak] Uncaught render error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main style={{ padding: 24, minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ padding: 32, maxWidth: 500, width: "100%", textAlign: "center" }} className="card">
            <h1 className="serif-title" style={{ margin: "0 0 8px", fontSize: 24 }}>
              Something went wrong
            </h1>
            <p style={{ fontSize: 14, color: "var(--text-secondary)", margin: "0 0 18px" }}>
              We hit an unexpected display problem. Please reload the app or go back to the home screen.
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
              <a href="/" className="btn" style={{ textDecoration: "none" }}>
                Go Home
              </a>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.location.reload()}
              >
                Reload App
              </button>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

const RouteFallback: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    style={{
      padding: 32,
      textAlign: "center",
      fontSize: 14,
      color: "var(--text-secondary)",
    }}
  >
    Loading view…
  </div>
);

const NotFoundPage: React.FC = () => (
  <main style={{ padding: 48, textAlign: "center", maxWidth: 540, margin: "40px auto" }}>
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
  </main>
);

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AppProvider>
          <Suspense fallback={<RouteFallback />}>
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
          </Suspense>
          <GuidedTutorial />
        </AppProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
};

export default App;
