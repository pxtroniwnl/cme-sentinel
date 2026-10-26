export default function TypeIcon({ type }: { type: string }) {
  const common = { width: 14, height: 14, viewBox: "0 0 14 14", fill: "none", stroke: "currentColor", strokeWidth: 1.2, "aria-hidden": true } as const;
  if (type === "R/B")
    return (
      <svg {...common}>
        <path d="M7 1.5c1.8 1.4 2.4 3.4 2.4 5.6v3.4H4.6V7.1c0-2.2.6-4.2 2.4-5.6Z" />
        <path d="M4.6 8.5 3 10.5v2h1.6M9.4 8.5l1.6 2v2H9.4" />
      </svg>
    );
  if (type === "DEB")
    return (
      <svg {...common}>
        <path d="m3 4 3-1.5 2 2.5-1 3-3.5.5Z" />
        <path d="m9.5 8 2 1-.5 2.5-2-.5Z" />
      </svg>
    );
  return (
    <svg {...common}>
      <rect x="5" y="5" width="4" height="4" />
      <path d="M1 4.5h3v5H1zM10 4.5h3v5h-3zM4 7h1M9 7h1M7 5V3" />
    </svg>
  );
}
