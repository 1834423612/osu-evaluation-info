/** The printed endpaper and ribbon repeat on the board and on read-only copies. */
export function PlannerArtwork() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 110 76"
      className="h-11 w-auto shrink-0 sm:h-16"
    >
      <g transform="rotate(-12 38 44)">
        <rect x="11" y="11" width="49" height="59" rx="3" fill="#266961" />
        <rect x="14" y="10" width="46" height="57" rx="2" fill="#94ddca" />
        <path
          d="M20 11v55M25 19h22M25 23h11"
          stroke="#266961"
          strokeWidth="1.5"
        />
      </g>
      <g transform="rotate(8 57 36)">
        <rect x="29" y="8" width="49" height="61" rx="4" fill="#802038" />
        <path d="M34 62h43v5H34a2.5 2.5 0 0 1 0-5" fill="#fff4da" />
        <rect x="29" y="5" width="49" height="58" rx="3" fill="#ba0c2f" />
        <path d="M35 6v56M39 10h35v48H39z" fill="none" stroke="#ef6774" />
        <path d="M62 5v16l4-3 4 3V5" fill="#ffcb71" />
        <g
          fill="none"
          stroke="#fff4da"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M45 29l2 2 4-5m-6 12 2 2 4-5m3-6h12m-12 9h12M45 48h21" />
        </g>
      </g>
      <g transform="rotate(25 89 43)">
        <path d="M85 14h9v43l-4.5 13L85 57z" fill="#ffc566" />
        <path d="M90 14h4v43h-4" fill="#ed883d" />
        <path d="M85 57h9l-4.5 13" fill="#edd6b1" />
        <path d="M87.7 65h3.6l-1.8 5" fill="#31283b" />
        <path d="M85 14v-4q0-3 3-3h3q3 0 3 3v4" fill="#dc4760" />
        <path d="M85 14h9v4h-9z" fill="#4c425b" />
      </g>
    </svg>
  );
}

export function TermRibbon({ term }: { term: string }) {
  const autumn = term.startsWith("Autumn");
  const spring = term.startsWith("Spring");
  const summer = term.startsWith("Summer");
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 44"
      className="h-11 w-8 shrink-0 self-start"
    >
      <path
        d="M0 0h32v44L16 37 0 44z"
        fill={
          autumn
            ? "#8c3340"
            : spring
              ? "#165b57"
              : summer
                ? "#edb94f"
                : "#59478e"
        }
      />
      <path
        d="M3 0v39l13-6 13 6V0"
        fill="none"
        stroke="#fff8dc"
        opacity=".48"
      />
      <g
        fill="none"
        stroke={summer ? "#282233" : "#fff4da"}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
      >
        {autumn ? (
          <path d="M8 26l11-11M11 23c-5-11 8-8 13-14 0 11-3 18-13 14Zm5-5h5m-7 2v-4" />
        ) : spring ? (
          <path d="M16 27V17m0 2C9 19 7 15 7 11c7 0 9 2 9 8Zm0-2c0-5 3-8 9-8 0 5-2 8-9 8Zm-5 10h10" />
        ) : summer ? (
          <>
            <circle cx="16" cy="18" r="5" />
            <path d="M16 8v2m0 16v2M6 18h2m16 0h2M9 11l1.5 1.5m11 11L23 25M9 25l1.5-1.5m11-11L23 11" />
          </>
        ) : (
          <path d="M9 12h14v14H9zm4-3v6m6-6v6M9 18h14" />
        )}
      </g>
    </svg>
  );
}
