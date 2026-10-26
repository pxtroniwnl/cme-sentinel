import { useEffect, useRef } from "react";
import { createViewer } from "./globe/createViewer";

export default function App() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewer = createViewer(ref.current!);
    return () => viewer.destroy();
  }, []);

  return <div id="globe" ref={ref} />;
}
