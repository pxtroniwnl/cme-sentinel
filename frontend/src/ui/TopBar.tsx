import type { ReactNode } from "react";
import { useT } from "../i18n";
import LanguageToggle from "./LanguageToggle";
import Logo from "./Logo";

export const REPO = "https://github.com/pxtroniwnl/cme-sentinel";

export default function TopBar({ children }: { children?: ReactNode }) {
  const t = useT();
  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label={`${t("appName")} — ${t("home")}`}>
        <Logo />
        <span className="wordmark">CME Sentinel</span>
      </a>
      <div className="topbar-end">
        {children}
        <a className="topbar-repo" href={REPO} target="_blank" rel="noreferrer">
          GitHub
        </a>
        <LanguageToggle />
      </div>
    </header>
  );
}
