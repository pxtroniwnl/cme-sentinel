export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="7" cy="16" r="4.5" fill="currentColor" stroke="none" />
      <path d="M12.8 9.1a9 9 0 0 1 0 13.8" strokeWidth="1.8" strokeLinecap="round" />
      <ellipse cx="24" cy="16" rx="5.2" ry="2.2" strokeWidth="1.2" transform="rotate(-24 24 16)" />
      <circle cx="24" cy="16" r="1.9" fill="currentColor" stroke="none" />
    </svg>
  );
}
