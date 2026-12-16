/** A small print of the two studios' shared landscape, in the active palette. */
export function Landscape() {
  return (
    <svg className="landscape" viewBox="0 0 760 820" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="dusk" x2="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".58" stopColor="#ffddac" />
          <stop offset="1" stopColor="#f28d77" />
        </linearGradient>
        <linearGradient id="shade" x2="0" y2="1">
          <stop stopColor="var(--mountain)" />
          <stop offset="1" stopColor="#311728" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency=".63" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <g id="tree">
          <path d="M0 0V-70" stroke="currentColor" strokeWidth="4" />
          <path
            fill="currentColor"
            d="M0-183Q-6-172-7-142L-10-131L-9-126Q-19-92-15-68L-17-57Q-20-17 0-14Q20-18 16-57L15-71Q19-91 10-121L11-126Q6-136 6-150Z"
          />
          <path d="M-1-172Q-10-73-5-26Q-19-45-9-105Z" fill="#f3a478" opacity=".24" />
        </g>
        <path id="bird" d="M0 0Q12-1 19 9Q24-4 37-6Q26-1 19 14Q13 4 0 0" fill="#6a3744" />
        <g id="shrub" fill="currentColor">
          <circle cy="-16" r="22" />
          <circle cx="-18" cy="-7" r="15" />
          <circle cx="18" cy="-5" r="17" />
        </g>
        <g id="vine" fill="currentColor">
          <path d="M0 0Q36-115 14-255" stroke="currentColor" strokeWidth="3" fill="none" />
          {Array.from({ length: 7 }, (_, i) => (
            <path
              key={i}
              transform={`translate(${i < 2 ? 11 : 20} ${-i * 30 - 32}) scale(${(i % 2 ? 1 : -1) * (1 - i * 0.077)} ${1 - i * 0.08})`}
              d="M0 0Q0-37 65-63Q45-17 0 0"
            />
          ))}
        </g>
      </defs>
      <path fill="url(#dusk)" d="M0 0h760v820H0z" />
      <circle cx="460" cy="319" r="106" fill="#fff3ce" />
      <circle cx="460" cy="319" r="128" fill="none" stroke="#fff1d6" opacity=".54" />
      <use href="#bird" transform="translate(244 234) rotate(8)" />
      <use href="#bird" transform="translate(296 205) scale(.7)" />
      <use href="#bird" transform="translate(196 213) scale(.54)" />
      <path
        d="M0 354L104 319L149 334L197 323L326 388L386 369L410 372L549 312L572 320L677 270L760 286V820H0"
        fill="var(--mountain)"
        opacity=".23"
      />
      <path
        d="M0 306L122 363L163 365L336 442L499 386L536 395L760 330V820H0"
        fill="var(--mountain)"
        opacity=".42"
      />
      <path d="M0 492Q273 365 548 474L760 403V820H0" fill="var(--mountain)" opacity=".65" />
      <g color="var(--mountain)">
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <use
            key={i}
            href="#tree"
            transform={`translate(${140 + i * 21} ${439 + i * 1.2}) scale(${0.22 + (i % 3) * 0.04})`}
          />
        ))}
        <use href="#tree" transform="translate(606 445) scale(.66)" />
        <use href="#tree" transform="translate(638 437) scale(.85)" />
        <use href="#tree" transform="translate(427 470) scale(.41)" />
      </g>
      <g transform="translate(454 390)">
        <path d="M0 64V12H110V64M52 12V-18H88V12" fill="#ffdcab" />
        <path d="M-8 14L10 -3H104L124 14M45-17L70-32L95-17M88-17V0H78V-17M99 14H118V65H99" fill="#8b4050" />
        {[10, 28, 50, 72, 89].map((x) => (
          <path key={x} d={`M${x} 35v-9a3 3 0 0 1 6 0v9Z`} fill="#7d3446" />
        ))}
        <path d="M44 64V50a9 9 0 0 1 18 0V64M65 0v-8a3 3 0 0 1 6 0v8" fill="#7d3446" />
      </g>
      <path fill="url(#shade)" d="M0 575Q296 465 760 415V820H0Z" />
      <path
        d="M507 451C249 519 713 472 569 547S229 610 491 820H279C128 603 524 563 553 534S261 520 500 452"
        fill="#fbb28f"
      />
      <path d="M0 407Q250 480 401 588Q172 695 110 820H0" fill="url(#shade)" />
      <g color="#5b283e">
        <use href="#tree" transform="translate(174 507) scale(1.2)" />
        <use href="#tree" transform="translate(221 517) scale(.85)" />
        <use href="#tree" transform="translate(256 533) scale(.64)" />
        <use href="#tree" transform="translate(690 484) scale(1.32)" />
        {Array.from({ length: 18 }, (_, i) => (
          <use
            key={i}
            href="#shrub"
            transform={`translate(${i * 24} ${449 + i * 9}) scale(${1.1 - (i % 4) * 0.12})`}
          />
        ))}
      </g>
      <path fill="#3c1b31" d="M0 509Q125 545 321 703Q584 628 760 467V820H0" />
      <g color="#301628">
        {Array.from({ length: 11 }, (_, i) => (
          <use
            key={i}
            href="#vine"
            transform={`translate(${i * 78} 824) rotate(${i * 5 - 25}) scale(${0.6 + Math.abs(i - 5) * 0.22})`}
          />
        ))}
      </g>
      <path d="M0 0H760V820H0Z" filter="url(#grain)" opacity=".19" style={{ mixBlendMode: "multiply" }} />
    </svg>
  );
}
