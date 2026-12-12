/** A loose-leaf folder and the activity log, drawn on the same page grid. */
export function LibraryArt({ history = false }: { history?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="h-12 w-14 shrink-0 sm:h-[58px] sm:w-[67px]"
      viewBox="0 0 70 60"
      fill="none"
      stroke="#34283d"
      strokeWidth="1.55"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {history ? (
        <>
          <g transform="rotate(-8 27 30)">
            <rect x="7" y="7" width="43" height="48" rx="2" fill="#72bda8" />
            <rect x="11" y="5" width="43" height="47" rx="2" fill="#fff9eb" />
            <path d="M20 6v45" stroke="#ba0c2f" opacity=".5" />
            {[14, 22, 30, 38, 46].map((y) => (
              <path
                key={y}
                d={`M8 ${y}h6m10 0h22`}
                stroke="#695775"
                strokeWidth="1.3"
              />
            ))}
            <path d="M39 4h8v14l-4-3-4 3z" fill="#ba0c2f" />
          </g>
          <circle cx="48" cy="37" r="17" fill="#f3ca63" />
          <circle cx="48" cy="37" r="13.5" fill="#fffdf8" />
          <path d="M48 27v10l7 4" stroke="#ba0c2f" strokeWidth="2.5" />
          <path d="M38 37h1m18 0h1m-10 9v1" />
        </>
      ) : (
        <g transform="rotate(-6 35 32)">
          <path d="M5 52V11q0-3 3-3h15l6 6h30v38Z" fill="#de9343" />
          <path d="M14 34 17 4h33l6 6v32Z" fill="#fffdf8" />
          <path d="M21 11h18m-18 5h13" opacity=".6" />
          <path d="M24 34V13h37v31Z" fill="#8cc7b6" />
          <path d="M7 52 4 19h25l5 4h31l-5 30H9Z" fill="#ffd77d" />
          <path d="M12 26v21m5-2h15" stroke="#b07135" />
          <path d="M44 21h11v23l-5.5-5-5.5 5Z" fill="#ba0c2f" />
          <path d="M47 24v11" stroke="#ffb3b3" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
}
