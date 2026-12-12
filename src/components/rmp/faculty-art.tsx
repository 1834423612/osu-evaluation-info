import { profileInitials } from "@/lib/rmp/display";
import { cn } from "@/lib/utils";

/** A stack of file cards, one stamped with a mortarboard, seen through a reading glass. */
export function FacultyArtwork() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 480 216"
      fill="none"
      className="pointer-events-none absolute right-[-2%] bottom-0 h-full w-[37%] max-sm:top-1 max-sm:right-0 max-sm:h-auto max-sm:w-[34%] lg:right-[1%]"
      preserveAspectRatio="xMidYMax meet"
    >
      <g stroke="#93decb" strokeWidth=".9" opacity=".5">
        <path d="M4 164Q93 187 181 86T387 65Q423 98 475 59M2 181Q93 195 178 108T390 84Q425 113 478 85" />
        <ellipse
          cx="217"
          cy="135"
          rx="220"
          ry="64"
          transform="rotate(-19 217 135)"
          strokeDasharray="3 6"
        />
      </g>
      <g fill="#ffde91">
        <path d="M74 37q0 16 16 16-16 0-16 16 0-16-16-16 16 0 16-16M407 110q0 10 10 10-10 0-10 10 0-10-10-10 10 0 10-10M45 126q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9" />
        <circle cx="386" cy="20" r="3" />
        <circle cx="34" cy="84" r="2" />
        <circle cx="432" cy="158" r="3" />
      </g>
      <g transform="rotate(-17 167 162)">
        <path
          d="M91 64q-5 0-5 5v161h188V85q0-5-5-5h-95l-13-16Z"
          fill="#efa535"
        />
        <rect x="86" y="83" width="188" height="147" rx="5" fill="#ffc66e" />
        <path d="M98 86v143m5-143v143" stroke="#b17233" />
        <circle cx="134" cy="117" r="10" fill="#ffeed0" />
        <path
          d="M116 143q1-15 18-15t18 15Zm2 15h46m-46 8h36"
          stroke="#ffeed0"
          strokeWidth="4"
          fill="#ffeed0"
        />
      </g>
      <g transform="rotate(13 314 133)">
        <path
          d="M199 56q-5 0-5 5v172h188V40q0-5-5-5h-60l-12 21Z"
          fill="#6dc4b3"
        />
        <rect x="194" y="59" width="188" height="174" rx="5" fill="#9de4cf" />
        <path
          d="M320 45h45m-56 34h60m-60 8h50m-50 8h59"
          stroke="#26695e"
          strokeWidth="3"
        />
        <path
          d="M337 109h32v51h-32zM337 126h32m-32 17h32m-15-34v51"
          stroke="#459f89"
        />
      </g>
      <g transform="rotate(-6 225 128)">
        <rect x="142" y="36" width="185" height="209" rx="8" fill="#98213c" />
        <rect x="146" y="30" width="185" height="207" rx="7" fill="#f24a57" />
        <rect
          x="156"
          y="40"
          width="165"
          height="180"
          rx="3"
          stroke="#ffb882"
          strokeWidth="2"
        />
        <rect x="165" y="50" width="147" height="183" rx="4" fill="#fff3d7" />
        <path
          d="M183 154h114m-114 13h78m-78 13h111m-111 13h100"
          stroke="#b7a689"
          strokeWidth="5"
        />
        <path d="M184 153h39" stroke="#194f50" strokeWidth="6" />
        <path d="M209 97v26q29 21 58 0V97" fill="#227970" />
        <path d="m184 93 53-21 54 21-54 23Z" fill="#282233" />
        <path d="m237 92-39 4v23" stroke="#e7982b" strokeWidth="3" />
        <path d="m198 113-5 17h10Z" fill="#e7982b" />
        <circle cx="237" cy="92" r="4" fill="#ffc766" />
        <path d="M277 29h21v42l-10-8-11 8z" fill="#ffc257" />
        <g transform="rotate(-13 191 40)" strokeLinecap="round" strokeWidth="4">
          <path
            d="M190 30v30a6 6 0 0 1-12 0V25a10 10 0 0 1 20 0v5"
            stroke="#413149"
            opacity=".25"
            transform="translate(2 3)"
          />
          <path
            d="M190 30v30a6 6 0 0 1-12 0V25a10 10 0 0 1 20 0v5"
            stroke="#ffe9b7"
          />
        </g>
      </g>
      <g transform="rotate(-43 315 151)">
        <path d="M315 184v30" stroke="#242233" strokeWidth="13" />
        <rect x="303" y="198" width="24" height="65" rx="9" fill="#432d46" />
        <path d="M303 208h24m-24 6h24" stroke="#ffca70" strokeWidth="3" />
        <circle cx="312" cy="153" r="45" fill="#282233" opacity=".35" />
        <circle cx="315" cy="151" r="45" fill="#ffbc56" />
        <circle
          cx="315"
          cy="151"
          r="38"
          fill="#fff5da"
          stroke="#9d602e"
          strokeWidth="2"
        />
        <path
          d="m315 126 8 16 17 3-12 12 3 18-16-9-16 9 3-18-12-12 17-3z"
          fill="#d62b47"
        />
        <path
          d="M282 151a33 33 0 0 1 19-30"
          stroke="white"
          strokeWidth="5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function FacultyMonogram({
  name,
  id,
  large = false,
}: {
  name: string;
  id: string;
  large?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-palette={Number(id.slice(-3)) % 5}
      className={cn(
        "relative isolate grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#b4ebdb] font-semibold text-[#104f48] data-[palette=1]:bg-[#e6d8fb] data-[palette=1]:text-[#543775] data-[palette=2]:bg-[#ffdf9b] data-[palette=2]:text-[#684218] data-[palette=3]:bg-[#ffd5c7] data-[palette=3]:text-[#87314a] data-[palette=4]:bg-[#c7e3f8] data-[palette=4]:text-[#22516b]",
        large
          ? "size-15 text-section-title sm:size-21 sm:text-page-title"
          : "size-11 text-card-title",
      )}
    >
      <svg
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
        className="absolute inset-0 -z-10 size-full opacity-35"
      >
        <circle cx="24" cy="24" r="21.5" strokeWidth=".85" />
        <path
          d="M10 10Q24 18 38 10M10 38Q24 30 38 38M13 8Q24 15 35 8M13 40Q24 33 35 40"
          strokeWidth=".7"
        />
      </svg>
      {profileInitials(name)}
    </span>
  );
}
