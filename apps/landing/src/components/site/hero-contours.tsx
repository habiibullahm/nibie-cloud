/**
 * Abstract flowing contour backdrop derived from the Nibie Cloud Updraft mark.
 * Pure SVG + CSS: monochrome-first with restrained identity-blue updraft currents,
 * a quiet center behind the headline, and soft edge fading into the product preview.
 */
const MONOCHROME_CONTOURS = [
  { d: "M-120 148 C 120 42, 340 52, 560 228 C 720 356, 860 392, 1080 318 C 1260 258, 1390 142, 1560 92", opacity: 0.06 },
  { d: "M-120 184 C 130 78, 355 88, 575 256 C 730 374, 875 408, 1095 336 C 1275 278, 1405 170, 1560 124", opacity: 0.085 },
  { d: "M-120 222 C 142 118, 370 128, 590 286 C 742 394, 890 424, 1110 356 C 1290 298, 1418 202, 1560 158", opacity: 0.11 },
  { d: "M-120 264 C 156 162, 386 172, 606 318 C 756 416, 906 442, 1126 378 C 1304 324, 1430 236, 1560 196", opacity: 0.13 },
  { d: "M-120 308 C 170 210, 404 220, 622 350 C 770 438, 922 462, 1142 402 C 1318 352, 1442 274, 1560 238", opacity: 0.11 },
  { d: "M-120 354 C 186 262, 422 270, 640 384 C 786 462, 938 484, 1158 428 C 1332 384, 1454 316, 1560 284", opacity: 0.085 },
  { d: "M-120 404 C 204 316, 442 324, 658 420 C 802 488, 954 508, 1174 456 C 1346 416, 1466 360, 1560 332", opacity: 0.065 },
  { d: "M-120 456 C 224 374, 464 382, 678 458 C 820 516, 972 534, 1190 486 C 1360 452, 1476 406, 1560 382", opacity: 0.05 },
] as const

const UPDRAFT_ACCENTS = [
  { d: "M-100 492 C 130 472, 320 416, 515 352 C 685 296, 825 314, 1020 374 C 1210 432, 1380 416, 1540 348", opacity: 0.16 },
  { d: "M-100 526 C 145 504, 338 446, 534 382 C 700 328, 842 344, 1036 402 C 1224 458, 1392 446, 1540 384", opacity: 0.24 },
  { d: "M-100 562 C 160 538, 356 478, 554 414 C 716 362, 860 376, 1054 432 C 1238 486, 1404 478, 1540 422", opacity: 0.19 },
  { d: "M-100 600 C 176 574, 376 514, 574 448 C 734 398, 878 410, 1072 464 C 1254 516, 1416 510, 1540 462", opacity: 0.12 },
] as const

export function HeroContours() {
  return (
    <div
      aria-hidden="true"
      className="hero-contours pointer-events-none absolute inset-x-0 top-0 h-[760px] select-none overflow-hidden text-foreground"
    >
      <svg
        focusable="false"
        viewBox="0 0 1440 760"
        preserveAspectRatio="xMidYMin slice"
        className="size-full"
        fill="none"
      >
        <defs>
          <linearGradient id="hc-edge-x" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="14%" stopColor="white" stopOpacity="1" />
            <stop offset="86%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hc-edge-y" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="12%" stopColor="white" stopOpacity="1" />
            <stop offset="72%" stopColor="white" stopOpacity="0.92" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="hc-quiet-center" cx="50%" cy="32%" r="38%" fx="50%" fy="32%">
            <stop offset="0%" stopColor="black" stopOpacity="0.82" />
            <stop offset="60%" stopColor="black" stopOpacity="0.46" />
            <stop offset="100%" stopColor="black" stopOpacity="0" />
          </radialGradient>
          <mask id="hc-contour-mask">
            <rect width="1440" height="760" fill="url(#hc-edge-y)" />
            <rect width="1440" height="760" fill="url(#hc-edge-x)" style={{ mixBlendMode: "multiply" }} />
            <ellipse cx="720" cy="245" rx="480" ry="230" fill="url(#hc-quiet-center)" />
          </mask>
          <radialGradient id="hc-updraft-mist" cx="50%" cy="61%" r="42%">
            <stop offset="0%" stopColor="var(--hc-identity-cloud)" stopOpacity="0.09" />
            <stop offset="52%" stopColor="var(--hc-identity-cloud)" stopOpacity="0.035" />
            <stop offset="100%" stopColor="var(--hc-identity-cloud)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1440" height="760" fill="url(#hc-updraft-mist)" />

        <g mask="url(#hc-contour-mask)">
          <g className="hero-contour-a">
            {MONOCHROME_CONTOURS.map(({ d, opacity }) => (
              <path
                key={d}
                d={d}
                stroke="currentColor"
                strokeOpacity={opacity}
                strokeWidth="1"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
          <g className="hero-contour-b">
            <UpdraftLines />
          </g>
        </g>
      </svg>
    </div>
  )
}

function UpdraftLines() {
  return UPDRAFT_ACCENTS.map(({ d, opacity }) => (
    <path key={d} d={d} stroke="var(--hc-identity-cloud)" strokeOpacity={opacity}
      strokeWidth="1.15" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
  ))
}

/** A crop of the same currents that pass behind the dashboard. */
export function UpdraftEdge() {
  return (
    <svg aria-hidden="true" focusable="false" className="updraft-edge" fill="none"
      viewBox="0 280 1440 340" preserveAspectRatio="none">
      <UpdraftLines />
    </svg>
  )
}
