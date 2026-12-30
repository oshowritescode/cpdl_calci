interface CpdlEmblemProps {
  className?: string;
}

/**
 * CPDL emblem: red circle with a white lightning bolt and eight outward arrows.
 * Red parts use `currentColor` so the mark works on light and dark surfaces.
 */
export function CpdlEmblem({ className }: CpdlEmblemProps) {
  const arrowAngles = [0, 45, 90, 135, 180, 225, 270, 315];

  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <g
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {arrowAngles.map((angle) => (
          <g key={angle} transform={`rotate(${angle} 32 32)`}>
            <path d="M32 15.5V5.2" />
            <path d="M28.3 9.2 32 5.2l3.7 4" />
          </g>
        ))}
      </g>
      <circle cx="32" cy="32" r="13.5" fill="currentColor" />
      <path
        d="M34.5 19.5 25.5 33.5h5.5L29.5 44.5 38.5 30h-5.5l1.5-10.5Z"
        fill="#ffffff"
      />
    </svg>
  );
}
