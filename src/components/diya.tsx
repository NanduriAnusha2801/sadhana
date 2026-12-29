/** A clay lamp, lit when the day's practice is complete. */
export function Diya({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 110" className={className} aria-hidden>
      <defs>
        <radialGradient id="diya-glow">
          <stop offset="0" stopColor="#ffb347" stopOpacity=".6" />
          <stop offset="1" stopColor="#ffb347" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="diya-clay" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#b9582a" />
          <stop offset="1" stopColor="#6b2612" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="42" r="42" fill="url(#diya-glow)" />
      <g className="flame">
        <path d="M60 12c11 16 15 25 15 34a15 15 0 0 1-30 0c0-9 4-18 15-34Z" fill="#f08a2c" />
        <path d="M60 30c6 9 8 13 8 18a8 8 0 0 1-16 0c0-5 2-9 8-18Z" fill="#ffe29a" />
      </g>
      <path d="M12 62c14 6 82 6 96 0-2 24-22 38-48 38S14 86 12 62Z" fill="url(#diya-clay)" />
      <ellipse cx="60" cy="62" rx="48" ry="7" fill="#8a3b1b" />
      <ellipse cx="60" cy="62" rx="40" ry="4.5" fill="#4a1a0b" />
      <path d="M24 78c20 8 52 8 72 0" stroke="#e0b25a" strokeWidth="1.6" strokeDasharray="1 5" strokeLinecap="round" fill="none" />
    </svg>
  );
}
