/** A desk calendar with punched rings and a ticking dial. */
export function CalendarArtwork() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 108 76"
      className="h-11 w-auto shrink-0 sm:h-16"
    >
      <g transform="rotate(-7 44 40)">
        <rect x="7" y="14" width="71" height="54" rx="5" fill="#5b477f" />
        <rect
          x="8"
          y="10"
          width="69"
          height="54"
          rx="4"
          fill="#fff3d8"
          stroke="#594770"
          strokeWidth="2"
        />
        <path d="M8 24V14q0-4 4-4h61q4 0 4 4v10z" fill="#ba0c2f" />
        {[18, 30, 42, 54, 66].map((x) => (
          <g key={x}>
            <circle cx={x} cy="16" r="3" fill="#701729" />
            <path
              d={`M${x} 16V5`}
              stroke="#403253"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d={`M${x} 15V6`}
              stroke="#fff5d6"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </g>
        ))}
        <path
          d="M14 30h56v28H14zM14 39h56M14 48h56M28 30v28M42 30v28M56 30v28"
          fill="none"
          stroke="#c8b698"
        />
        <path d="M29 31h12v7H29z" fill="#60bca7" />
        <path d="M43 40h12v7H43z" fill="#ba0c2f" />
        <path d="M15 49h12v8H15z" fill="#ffbb53" />
      </g>
      <g transform="translate(80 50)">
        <circle r="22" fill="#184849" />
        <circle cy="-2" r="21" fill="#94ddca" />
        <circle
          cy="-2"
          r="17"
          fill="#fffaf0"
          stroke="#266961"
          strokeWidth="1.5"
        />
        <path
          d="M0-16v2M0 10v2M-14-2h2m24 0h2M0-12v10l8 4"
          stroke="#282233"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <circle cy="-2" r="2.5" fill="#ba0c2f" />
      </g>
      <path
        d="M93 4q0 10 10 10-10 0-10 10 0-10-10-10 10 0 10-10"
        fill="#ffbd49"
      />
    </svg>
  );
}
