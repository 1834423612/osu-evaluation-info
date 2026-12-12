/** A library pass, a brass key and a bound notebook. Decoration only. */
export function LibraryKey({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={className}
      viewBox="0 0 380 270"
      fill="none"
    >
      <g stroke="#ffebc8" opacity=".38">
        <ellipse
          cx="188"
          cy="144"
          rx="178"
          ry="85"
          transform="rotate(-16 188 144)"
          strokeDasharray="2 7"
        />
        <path d="M20 138 Q28 251 203 236 T361 85" />
        <path
          d="M32 86h12m-6 -6v12M336 175h16m-8 -8v16M286 29h10m-5 -5v10"
          strokeWidth="2"
        />
      </g>
      <path
        fill="#ffd381"
        d="M68 29q2 14 14 15-12 1-14 15-2-14-14-15 12-1 14-15ZM322 109q2 9 10 11-8 1-10 11-1-10-10-11 9-2 10-11Z"
      />
      <g transform="rotate(13 218 133)">
        <path d="M136 39h138q9 0 9 9v179H132V43Z" fill="#743144" />
        <rect x="129" y="31" width="150" height="190" rx="5" fill="#fff1d6" />
        <path d="M143 211h132m-132 4h132" stroke="#cd9671" />
        <rect x="123" y="24" width="157" height="184" rx="4" fill="#b30934" />
        <path d="M130 24h11v184h-11Z" fill="#ee4257" />
        <path d="M145 25v182M152 35h117v161H152z" stroke="#ec6a6d" />
        <path d="M238 24h19v54l-9-8-10 8Z" fill="#ffc16f" />
        <path d="M162 48h41m-41 6h28" stroke="#fff0dc" strokeWidth="2" />
        <path
          d="M279 129l-78 78m78-69-69 69m69-60-60 60m60-51-51 51m51-42-42 42m42-33-33 33m33-24-24 24"
          stroke="#ff8f87"
        />
      </g>
      <g transform="rotate(-11 152 143)">
        <path
          d="M44 100q0-8 8-8h190q8 0 8 8v116q0 9-8 9H52q-8 0-8-9Z"
          fill="#182436"
          opacity=".28"
          transform="translate(4 6)"
        />
        <rect x="44" y="92" width="206" height="132" rx="7" fill="#ffedc5" />
        <path
          d="M44 129v-30a7 7 0 0 1 7-7h192a7 7 0 0 1 7 7v30Z"
          fill="#96dfc9"
        />
        <path
          stroke="#226961"
          strokeWidth="3"
          d="M94 107h74m-74 6h50m69-2h21"
        />
        <path
          d="M64 101q8 0 13 4 5-4 13-4v15q-7 0-13 4-5-4-13-4Z"
          fill="#196459"
        />
        <path stroke="#96dfc9" d="M77 105v14" />
        <rect x="61" y="143" width="53" height="63" rx="3" fill="#f1c46a" />
        <circle cx="87.5" cy="163" r="12" fill="#4d3654" />
        <path d="M65 201q2-23 22.5-23t22.5 23Z" fill="#4d3654" />
        <path
          d="M129 149h65m-65 10h45m-45 10h60"
          stroke="#ab7360"
          strokeWidth="3"
        />
        {[4, 2, 5, 2, 2, 3, 1, 4, 5, 2, 3, 2, 5, 2, 3, 4, 2].map((w, i) => (
          <path
            key={i}
            stroke="#393044"
            strokeWidth={w}
            d={`M${130 + i * 6} 188v17`}
          />
        ))}
      </g>
      <g transform="rotate(33 269 156)">
        <path
          d="M258 136h21v93l-10 12-11-10v-15h-9v-12h9v-11h-11v-15h11Z"
          fill="#d58539"
          transform="translate(3 3)"
        />
        <path
          d="M258 136h21v93l-10 12-11-10v-15h-9v-12h9v-11h-11v-15h11Z"
          fill="#ffce69"
        />
        <path d="M269 152v74" stroke="#fff7bc" strokeWidth="3" />
        <path
          fillRule="evenodd"
          fill="#d98936"
          d="M269 78a40 40 0 1 0 0 80 40 40 0 1 0 0-80Zm0 18a13 13 0 1 1 0 26 13 13 0 1 1 0-26Z"
        />
        <path
          fillRule="evenodd"
          fill="#ffd46d"
          d="M269 73a40 40 0 1 0 0 80 40 40 0 1 0 0-80Zm0 20a13 13 0 1 1 0 26 13 13 0 1 1 0-26Z"
        />
        <circle stroke="#fff1ac" strokeWidth="2" cx="269" cy="113" r="34" />
        <path d="M260 131h18m-14 5h10" stroke="#ce802b" strokeWidth="2" />
      </g>
      <path
        d="M285 115c20 3 45-5 51-24a23 23 0 1 0-42-17"
        stroke="#f8eddb"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </svg>
  );
}
