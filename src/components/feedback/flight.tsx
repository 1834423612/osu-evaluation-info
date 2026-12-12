import { useId } from "react";

// One folded wing is also used as the delivery mark in the receipt.
export function FeedbackFlight({ className }: { className: string }) {
  const id = useId();
  return (
    <svg
      viewBox="0 0 420 312"
      aria-hidden="true"
      className={className}
      fill="none"
    >
      <defs>
        <linearGradient id={id + "body"} x1="0" y1="0" x2=".7" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".8" stopColor="#d5e7ff" />
        </linearGradient>
        <linearGradient id={id + "page"} x1="0" y1="0" x2=".5" y2="1">
          <stop stopColor="#427ee4" />
          <stop offset="1" stopColor="#18346a" />
        </linearGradient>
        <linearGradient id={id + "wing"} x1=".8" y1=".1" x2="0" y2=".9">
          <stop stopColor="#54e5ee" />
          <stop offset="1" stopColor="#0887d6" />
        </linearGradient>
        <radialGradient id={id + "sky"}>
          <stop stopColor="#157fc4" stopOpacity=".6" />
          <stop offset="1" stopColor="#247ef3" stopOpacity="0" />
        </radialGradient>
        <pattern
          id={id + "mesh"}
          width="15"
          height="15"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="7" cy="7" r="1" fill="#8cc3fe" opacity=".4" />
        </pattern>
      </defs>
      <ellipse
        cx="220"
        cy="164"
        rx="206"
        ry="144"
        fill={"url(#" + id + "sky)"}
      />
      <path
        d="M23 70H258V244H23zM259 126H397V266H259z"
        fill={"url(#" + id + "mesh)"}
      />
      <g stroke="#75d8f4" strokeOpacity=".23">
        <ellipse
          transform="rotate(-20 221 163)"
          cx="221"
          cy="163"
          rx="188"
          ry="90"
        />
        <ellipse
          transform="rotate(-20 221 163)"
          cx="221"
          cy="163"
          rx="159"
          ry="72"
        />
      </g>
      <path
        d="M-2 274C60 289 72 203 122 221C161 235 130 262 114 236C94 201 127 160 264 130"
        stroke="#6cf5f0"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="5 7"
      />
      <g transform="translate(56 88) rotate(-10)">
        <rect
          x="-5"
          y="18"
          width="204"
          height="144"
          rx="9"
          fill="#080f27"
          opacity=".3"
        />
        <rect
          width="204"
          height="144"
          rx="9"
          fill={"url(#" + id + "page)"}
          stroke="#87b8ff"
          strokeWidth="1.5"
        />
        <path d="M0 25H204" stroke="#98c8ff" opacity=".6" />
        {[14, 24, 34].map((x) => (
          <circle key={x} cx={x} cy="13" r="2.6" fill="#c5e4ff" />
        ))}
        <path
          d="M15 43H89"
          stroke="#fff"
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M16 58H136M16 69H113"
          stroke="#abcfff"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M15 88H98V121H15z"
          fill="#162d67"
          stroke="#45fff3"
          strokeWidth="1.6"
        />
        <path
          d="M27 104H76"
          stroke="#72fff0"
          strokeWidth="4"
          strokeLinecap="round"
        />
        {[
          [15, 88],
          [98, 88],
          [15, 121],
          [98, 121],
        ].map(([x, y]) => (
          <rect
            key={x + "-" + y}
            x={x - 3}
            y={y - 3}
            width="6"
            height="6"
            fill="#fff"
            stroke="#36deec"
          />
        ))}
        <path
          d="M113 92h56m-56 11h38m-38 11h46"
          stroke="#7da8e2"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <g transform="translate(161 177) rotate(-15)">
        <path
          d="M0 0L7 43L16 32L25 52L34 48L25 28L40 28Z"
          fill="#081837"
          stroke="#fff"
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
      </g>
      <path
        d="M165 117L378 34L314 180L282 157L254 184L240 146Z"
        fill="#0a214c"
        opacity=".4"
      />
      <path d="M158 106L373 23L249 138Z" fill="#fff" />
      <path d="M249 138L255 178L373 23Z" fill="#6d96f5" />
      <path d="M255 178L278 148L373 23L260 133Z" fill="#244d9b" />
      <path d="M228 129L373 23L249 138Z" fill={"url(#" + id + "wing)"} />
      <path d="M260 133L373 23L316 177Z" fill={"url(#" + id + "body)"} />
      <path d="M260 133L373 23L288 143Z" fill="#cfe7ff" />
      <path
        d="M302 206L329 196M289 222L345 202M83 51L119 38M106 31L133 21"
        stroke="#acecfb"
        strokeWidth="2"
        strokeLinecap="round"
        opacity=".78"
      />
      <g fill="#78fcf1">
        <path d="M66 143q0 13 13 13-13 0-13 13 0-13-13-13 13 0 13-13M259 30q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9M354 114q0 13 13 13-13 0-13 13 0-13-13-13 13 0 13-13" />
        <circle cx="384" cy="63" r="3" />
        <circle cx="224" cy="254" r="3" />
      </g>
    </svg>
  );
}
