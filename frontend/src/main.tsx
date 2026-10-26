import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/dm-mono/400.css";
import "@fontsource/dm-mono/500.css";
import "./styles.css";
import { LangProvider } from "./i18n";
import { routeOf } from "./lib/route";
import Landing from "./landing/Landing";

const App = lazy(() => import("./App"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LangProvider>
      {routeOf(location.pathname) === "visor" ? (
        <Suspense fallback={<div className="booting" />}>
          <App />
        </Suspense>
      ) : (
        <Landing />
      )}
    </LangProvider>
  </StrictMode>,
);
