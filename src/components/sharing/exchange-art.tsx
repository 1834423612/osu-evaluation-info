/** Correspondence and the receiving desk share the same ruled notebook. */
export function ExchangeArt({
  transfer = false,
  className,
}: {
  transfer?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 284 166"
      aria-hidden="true"
      fill="none"
      stroke="#392d40"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path
        d="M15 147h234m-217 6h155m12 0h33"
        stroke="#d6c6ae"
        strokeWidth="1.5"
      />
      <g transform="rotate(-6 124 101)">
        <path d="M43 55h152v87H43q-9 0-9-9V64q0-9 9-9Z" fill="#874361" />
        <path d="M41 61h150v76H41q-7 0-7-6V67q0-6 7-6Z" fill="#fffaea" />
        <path d="M52 133h135m-129-4h111" stroke="#b9a993" strokeWidth="1.4" />
        <path d="M43 45h152v81H44q-10 0-10 7V54q0-9 9-9Z" fill="#8bcaba" />
        <path d="M44 45h8v81h-8z" fill="#57ab98" strokeWidth="1.3" />
        <path d="M89 127v22l-8-6-8 6v-22Z" fill="#ba0c2f" />
        <path d="M78 130v9" stroke="#f5adb6" />
        <path d="M61 57h56v28H61z" fill="#fffdf8" strokeWidth="1.6" />
        <path d="M69 66h40m-40 8h26" strokeWidth="1.5" stroke="#857387" />
      </g>
      <g transform="rotate(7 151 73)">
        <path d="M95 23h101l12 11v91H95Z" fill="#fffaf0" />
        <path d="M196 23v12h12" fill="#f0dcc1" />
        <path d="M110 24v100" stroke="#e99898" strokeWidth="1.3" />
        {[45, 56, 67, 78, 89, 100, 111].map((y) => (
          <path
            key={y}
            d={`M96 ${y}h111`}
            stroke="#bfcecf"
            strokeWidth="1.25"
          />
        ))}
        <path
          d="M118 39h33m-33 12h60m-60 10h44"
          stroke="#74607e"
          strokeWidth="2.5"
        />
        <path
          d="M127 34V18c0-10 13-10 13 0v11c0 5-7 5-7 0V17"
          stroke="#ba0c2f"
          strokeWidth="2.6"
        />
      </g>
      {transfer ? (
        <>
          <g transform="rotate(8 200 94)">
            <rect x="161" y="49" width="61" height="96" rx="8" fill="#44334d" />
            <rect
              x="165"
              y="53"
              width="53"
              height="88"
              rx="5"
              fill="#fffcf3"
              strokeWidth="1.5"
            />
            <path d="M182 53h19v4h-19z" fill="#44334d" />
            <path d="M185 136h14" strokeWidth="2.5" />
            <path
              d="M191 74v29m-11-11 11 11 11-11M176 104v7h30v-7"
              stroke="#ba0c2f"
              strokeWidth="4"
            />
          </g>
          <path
            d="M62 104c21 36 49-18 32-18-20 0 2 42 56 6"
            strokeDasharray="4 5"
          />
          <path d="m142 91 9 1-3 9" />
        </>
      ) : (
        <>
          <g transform="rotate(-3 173 111)">
            <rect
              x="116"
              y="75"
              width="121"
              height="68"
              rx="3"
              fill="#f3bd56"
            />
            <path d="m116 140 57-44q4-4 9 0l55 44" fill="#ffd882" />
            <path d="m117 76 55 39q5 4 10 0l54-39Z" fill="#ffe7ac" />
            <circle cx="177" cy="113" r="12.5" fill="#ba0c2f" />
            <path d="M171 113h12m-6-6v12" stroke="#ffe3ba" strokeWidth="1.5" />
          </g>
        </>
      )}
      <path d="M184 30Q205 8 234 27" strokeDasharray="3 5" strokeWidth="1.5" />
      <path d="m224 21 44-10-22 33-4-13Z" fill="#fae6e5" />
      <path d="m242 31 26-20-31 16-3 10Z" fill="#ce5673" />
      <path
        d="M19 75v14m-6-7h12m222 19v14m-7-7h14M69 28v9m-4-5h8"
        stroke="#b47928"
        strokeWidth="2.5"
      />
    </svg>
  );
}
