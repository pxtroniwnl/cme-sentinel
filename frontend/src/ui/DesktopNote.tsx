import { useState } from "react";
import { useT } from "../i18n";

const KEY = "desktopNoteSeen";
const SMALL = "(max-width: 900px), (pointer: coarse)";

const seen = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export default function DesktopNote() {
  const t = useT();
  const [show, setShow] = useState(() => typeof matchMedia === "function" && matchMedia(SMALL).matches && !seen());
  if (!show) return null;
  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      return;
    }
  };
  return (
    <div className="desktop-note" role="status">
      <span>{t("desktopBanner")}</span>
      <button type="button" className="link" onClick={dismiss}>
        {t("dismiss")}
      </button>
    </div>
  );
}
