// The same weekly timetable sits behind the notebooks on the library and list pages.
export function TimetablePrint() {
  return (
    <svg aria-hidden viewBox="0 0 180 212" className="block w-full" fill="none">
      <rect x="2" y="15" width="176" height="194" rx="6" fill="#e8ccae" />
      <rect x="2" y="11" width="176" height="194" rx="6" fill="#fff1d8" />
      <path fill="#9074b9" d="M2 17q0-6 6-6h164q6 0 6 6v29H2Z" />
      {Array.from({ length: 7 }, (_, i) => (
        <g key={i} transform={`translate(${18 + i * 24} 0)`}>
          <circle cy="22" r="5" fill="#4a395f" />
          <rect x="-3" y="2" width="6" height="21" rx="3" fill="#ffedce" />
        </g>
      ))}
      <path
        d="M15 76h150M15 103h150M15 130h150M15 157h150M15 184h150M15 76v108M45 76v108M75 76v108M105 76v108M135 76v108M165 76v108"
        stroke="#c6ab96"
        strokeWidth="1.4"
      />
      <path
        d="M20 61h14m16 0h14m16 0h14m16 0h14m16 0h14"
        strokeWidth="5"
        strokeLinecap="round"
        stroke="#534356"
      />
      <path
        d="M18 79h24v48H18zM78 106h24v21H78zM138 133h24v48h-24z"
        fill="#ef7261"
      />
      <path d="M48 133h24v48H48zM108 79h24v48h-24z" fill="#4caca2" />
      <path d="M78 160h24v21H78zM138 79h24v21h-24z" fill="#f8b947" />
      <path
        d="M113 90h13m-13 6h8m22 48h13m-13 6h9"
        stroke="white"
        strokeWidth="2.6"
      />
    </svg>
  );
}

export function LibraryPrint() {
  return (
    <div
      className="pointer-events-none absolute right-0 bottom-0 aspect-[500/280] w-[50%] min-[460px]:w-[48%] sm:right-[3%] sm:max-w-[396px] lg:right-[6%] lg:max-w-[428px]"
      aria-hidden
    >
      <div className="absolute top-[12%] left-[60%] w-[36%] rotate-[13deg]">
        <TimetablePrint />
      </div>
      <svg
        className="absolute inset-0 w-full"
        viewBox="0 0 500 280"
        fill="none"
      >
        {/* A geometry notebook and a science journal, with their spines visible. */}
        <g transform="translate(0 93) rotate(-15)">
          <rect width="207" height="235" rx="4" fill="#fdbe66" />
          <path d="M14 0v235M16 0v235" stroke="#a6442e" strokeOpacity=".5" />
          <path
            d="M27 122 43 66l50 79-66-23Zm0-40 73 22m-61-7a27 27 0 1 0 54 0 27 27 0 1 0-54 0Z"
            stroke="#9f462e"
            strokeWidth="2.4"
          />
          <path stroke="#fff3cc" strokeWidth="4" d="M28 29h43m-43 9h30" />
        </g>
        <g transform="translate(57 45) rotate(-6)">
          <rect width="216" height="252" rx="4" fill="#9cdece" />
          <path d="M12 0v252M15 0v252" stroke="#257265" strokeOpacity=".5" />
          <path d="M28 35h36m-36 8h23" stroke="#28665e" strokeWidth="4" />
          <g stroke="#28665e" strokeWidth="2.2">
            {[-52, 0, 52].map((angle) => (
              <ellipse
                key={angle}
                cx="62"
                cy="122"
                rx="40"
                ry="15"
                transform={`rotate(${angle} 62 122)`}
              />
            ))}
          </g>
          <circle cx="62" cy="122" r="7" fill="#fff2c9" />
          <circle cx="25" cy="117" r="4" fill="#28665e" />
          <circle cx="64" cy="99" r="4" fill="#28665e" />
        </g>
        <g transform="translate(139 14) rotate(7)">
          <rect width="221" height="250" rx="5" fill="#a91134" />
          <rect x="6" y="6" width="211" height="239" rx="3" fill="#fff2da" />
          <path d="M15 239h198M15 242h198" stroke="#c78a6c" />
          <rect width="221" height="236" rx="4" fill="#ee4454" />
          <path fill="#bc1033" d="M0 4q0-4 4-4h15v236H4q-4 0-4-4Z" />
          <path
            d="M23 0v236M7 19h8M7 24h8M7 212h8M7 217h8"
            stroke="#ff977e"
            strokeWidth="2"
          />
          <rect
            x="37"
            y="20"
            width="168"
            height="196"
            rx="3"
            stroke="#ffa28a"
            strokeWidth="1.6"
          />
          <rect x="43" y="26" width="156" height="184" rx="2" fill="#bc1033" />
          <path fill="#ffc45c" d="M162 0h21v61l-10.5-8L162 61Z" />
          <g fill="#fff2db">
            <path d="M62 96q34 0 56 16v51q-26-14-56-14Zm118 0q-34 0-56 16v51q26-14 56-14Z" />
            <path d="M73 84q25 3 43 20-21-11-43-13Zm96 0q-25 3-43 20 21-11 43-13Z" />
            <path d="M121 46q1 24 22 26-21 1-22 25-2-24-22-25 20-2 22-26Z" />
            <circle cx="148" cy="61" r="3.6" />
            <circle cx="90" cy="70" r="2.5" />
          </g>
          <path d="M87 182h68m-55 8h42" stroke="#ff9c85" strokeWidth="3" />
        </g>
        <g transform="translate(440 125) rotate(26)">
          <rect x="1" width="18" height="131" rx="3" fill="#ffb945" />
          <path d="M1 131h18l-9 29Z" fill="#ffe6ba" />
          <path d="m7 150 3 10 3-10Z" fill="#513442" />
          <path d="M11 21h8v110h-8z" fill="#ea872a" />
          <rect x="1" width="18" height="17" rx="3" fill="#ff8573" />
          <path d="M0 13h20v10H0z" fill="#f8edd6" />
        </g>
      </svg>
    </div>
  );
}

export function NotebookPrint({ icon }: { icon: string }) {
  // Resolve a stable motif from the selected icon, without any tracking or account data.
  const motif =
    Array.from(icon).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
  return (
    <svg
      aria-hidden
      viewBox="0 0 200 200"
      className="absolute inset-0 size-full"
      fill="none"
      stroke="currentColor"
    >
      <path d="M0 0h12v200H0z" fill="black" fillOpacity=".14" stroke="none" />
      <path d="M12 0v200M15 0v200" opacity=".24" />
      <g strokeWidth="1.2" opacity=".36">
        {Array.from({ length: 13 }, (_, i) => {
          const r = 61 + 6 * i;
          if (motif === 0)
            return (
              <path
                key={i}
                d={`M14 ${55 - i * 6} Q100 ${-40 + i * 4} 200 ${55 - i * 6} M14 ${145 + i * 6} Q100 ${240 - i * 4} 200 ${145 + i * 6}`}
              />
            );
          if (motif === 1)
            return (
              <path
                key={i}
                transform={`translate(0 ${i * 4})`}
                d="M10 36Q48 -29 107 0T208 5M10 150Q70 124 117 152T210 120"
              />
            );
          if (motif === 2)
            return (
              <path
                key={i}
                d={`M11 ${123 + i * 8}L${88 - i * 4} 202 M${122 + i * 7} -2L202 ${78 - i * 4}`}
                strokeWidth="2.4"
              />
            );
          return (
            <rect
              key={i}
              x={104 - r}
              y={100 - r}
              width={2 * r}
              height={2 * r}
              transform={`rotate(${i * 6} 104 100)`}
            />
          );
        })}
      </g>
      <path d="M23 18h22m-22 5h12" strokeWidth="2.2" />
      <path
        fill="currentColor"
        opacity=".93"
        stroke="none"
        d="M161 0h16v32l-8-6-8 6Z"
      />
      <path fill="black" fillOpacity=".13" stroke="none" d="M5 192h195v8H5Z" />
      <path
        d="M12 194H198v4H12q-3-2 0-4Z"
        fill="#fff6e6"
        fillOpacity=".88"
        stroke="none"
      />
      <path
        stroke="none"
        d="M15 192h185v1H15z"
        fill="black"
        fillOpacity=".16"
      />
    </svg>
  );
}
