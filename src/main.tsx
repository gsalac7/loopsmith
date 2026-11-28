import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Dev-only handle for automated browser tests.
if (import.meta.env.DEV) {
  import("./store/useStore").then(({ useStore }) => ((window as unknown as { __store: unknown }).__store = useStore));
}
