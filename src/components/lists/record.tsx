import { useId } from "react";

// The label and reflected light rotate with the disc. The grooves stay fixed.
export function RecordDisc() {
  const light = useId();
  return (
    <svg aria-hidden viewBox="0 0 200 200" className="block size-full">
      <defs>
        <radialGradient id={light}>
          <stop stopColor="#161620" />
          <stop offset=".6" stopColor="#292834" />
          <stop offset="1" stopColor="#101016" />
        </radialGradient>
      </defs>
      <circle
        cx="100"
        cy="100"
        r="99"
        fill={`url(#${light})`}
        stroke="#514d56"
      />
      <g fill="none" stroke="#f5e8dd" strokeOpacity=".21">
        {Array.from({ length: 28 }, (_, i) => (
          <circle
            key={i}
            cx="100"
            cy="100"
            r={43 + 1.95 * i}
            strokeWidth={i % 7 === 0 ? 0.95 : 0.33}
          />
        ))}
      </g>
      <g className="origin-center group-hover/disc:rotate-[24deg] motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out">
        <path
          d="M100 100 172 35Q189 54 196 84ZM100 100 28 165Q11 146 4 116Z"
          fill="#faf2df"
          opacity=".09"
        />
        <path
          d="M100 100 181 46Q186 51 190 64ZM100 100 19 154Q14 149 10 136Z"
          fill="#fff7f4"
          opacity=".1"
        />
        <circle cx="100" cy="100" r="38" fill="#ffb962" />
        <path d="M62 100A38 38 0 0 1 138 100Z" fill="#f45549" />
        <circle
          cx="100"
          cy="100"
          r="29"
          fill="none"
          stroke="#692d3b"
          strokeWidth=".6"
        />
        <circle cx="100" cy="100" r="5" fill="#282331" />
      </g>
    </svg>
  );
}

// Three die-cut sleeves, drawn in two inks per sleeve like a printed record jacket.
export function LibraryPrint() {
  return (
    <div
      className="pointer-events-none absolute -right-[12%] -bottom-1 h-[87%] w-[60%] min-[440px]:-right-[4%] min-[440px]:w-[51%] sm:right-[3%] sm:h-full sm:w-[47%] lg:right-[7%] lg:max-w-[432px]"
      aria-hidden
    >
      <div className="absolute right-0 bottom-[-10%] aspect-square w-[53%]">
        <RecordDisc />
      </div>
      <svg
        className="absolute inset-x-0 bottom-0 w-full"
        viewBox="0 0 500 274"
        fill="none"
      >
        <g transform="translate(0 94) rotate(-15)">
          <rect width="207" height="230" fill="#fdbe66" />
          <g stroke="#af4236" strokeWidth="3">
            {Array.from({ length: 12 }, (_, i) => (
              <circle key={i} cx="94" cy="108" r={7 + 7 * i} />
            ))}
          </g>
          <path fill="#2a222f" d="M7 8h18v4H7zM7 15h30v2H7z" />
        </g>
        <g transform="translate(62 45) rotate(-6)">
          <rect width="216" height="246" fill="#98dbce" />
          <path fill="#23665d" d="M0 167 106 0h90L33 246H0Z" />
          <path
            fill="#23665d"
            d="M0 48 32 0h18L0 77Zm0 51 64-99h14L0 119Zm0 33L86 0h8L0 146Z"
          />
          <circle cx="45" cy="55" r="24" fill="#fff1ce" />
        </g>
        <g transform="translate(124 13) rotate(8)">
          <rect width="235" height="250" fill="#bc1538" />
          <path fill="#ed4251" d="M0 0h235v235H0z" />
          <circle cx="118" cy="117" r="99" fill="#bd0d32" />
          <circle cx="118" cy="117" r="91" fill="none" stroke="#fc7965" />
          <g fill="#fff2db">
            <path d="M52 90q39 0 63 18v57q-29-16-63-16Zm132 0q-39 0-63 18v57q29-16 63-16Z" />
            <path d="M65 77q28 3 48 22-24-13-48-15Zm106 0q-28 3-48 22 24-13 48-15Z" />
            <path d="M118 38q1 27 25 29-24 1-25 29-2-28-25-29 23-2 25-29Z" />
            <circle cx="149" cy="53" r="4" />
            <circle cx="84" cy="65" r="2" />
          </g>
          <path d="M9 0v235M12 0v235" stroke="#6a1331" opacity=".35" />
          <path
            d="M205 12h17m-17 4h13m-13 4h17"
            stroke="#fff1db"
            strokeWidth="2"
          />
          <path d="M93 185h50" stroke="#ed7c72" strokeWidth="3" />
        </g>
      </svg>
    </div>
  );
}

export function SleevePrint({ icon }: { icon: string }) {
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
      <path d="M0 0h10v200H0z" fill="black" fillOpacity=".075" stroke="none" />
      <path d="M10 0v200M12 0v200" opacity=".24" />
      <g strokeWidth="1.2" opacity=".36">
        {Array.from({ length: 13 }, (_, i) => {
          const r = 61 + 6 * i;
          if (motif === 0)
            return (
              <circle
                key={i}
                cx="104"
                cy="100"
                r={r}
                strokeWidth={i % 4 === 1 ? 3 : 1.2}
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
      <path d="M21 15h22m-22 4h12" strokeWidth="2.2" />
      <path
        fill="currentColor"
        stroke="none"
        d="M178 161q0 16 13 16-13 0-13 16 0-16-13-16 13 0 13-16Z"
      />
    </svg>
  );
}
