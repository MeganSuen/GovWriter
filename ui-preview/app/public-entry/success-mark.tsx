'use client'

import { useId, useLayoutEffect, useRef } from 'react'

/** v12 available success mark — SVG structure + mount-triggered 1s enter animation */
export function SuccessMark() {
  const uid = useId().replace(/:/g, '')
  const svgRef = useRef<SVGSVGElement>(null)

  useLayoutEffect(() => {
    const el = svgRef.current
    if (!el) return
    el.classList.remove('is-animating')
    void el.getBoundingClientRect()
    el.classList.add('is-animating')
  }, [])

  const filterId = `v9-success-green-${uid}`
  const outerMaskId = `v9-outer-halo-${uid}`
  const innerMaskId = `v9-inner-halo-${uid}`
  const coreClipId = `v9-success-core-${uid}`
  const underpaintId = `v9-check-underpaint-${uid}`
  const artId = `v9-success-art-${uid}`

  return (
    <svg
      ref={svgRef}
      className="success-mark"
      viewBox="0 0 153 153"
      width={153}
      height={153}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter id={filterId} colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values=".911111 0 .088889 0 0  .177778 0 .822222 0 0  .911111 0 .088889 0 0  0 0 0 1 0"
          />
        </filter>
        <mask id={outerMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="153" height="153">
          <rect width="153" height="153" fill="white" />
          <circle cx="77" cy="76.5" r="53.5" fill="black" />
        </mask>
        <mask id={innerMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="153" height="153">
          <circle cx="77" cy="76.5" r="53.5" fill="white" />
          <circle cx="77" cy="76.5" r="38" fill="black" />
        </mask>
        <clipPath id={coreClipId}>
          <circle cx="77" cy="76.5" r="38" />
        </clipPath>
        <linearGradient id={underpaintId} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#2ed32e" />
          <stop offset="1" stopColor="#2cd12c" />
        </linearGradient>
        <image
          id={artId}
          width="153"
          height="153"
          href="/public-entry/success-art.png"
          filter={`url(#${filterId})`}
        />
      </defs>
      <g className="success-halo success-halo-outer">
        <use href={`#${artId}`} mask={`url(#${outerMaskId})`} />
      </g>
      <g className="success-halo success-halo-inner">
        <use href={`#${artId}`} mask={`url(#${innerMaskId})`} />
      </g>
      <use href={`#${artId}`} clipPath={`url(#${coreClipId})`} />
      <path
        className="success-check-cover"
        d="M62 78 L71.5 87.2 L91 67"
        fill="none"
        stroke={`url(#${underpaintId})`}
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        className="success-check-draw"
        d="M62 78 L71.5 87.2 L91 67"
        fill="none"
        stroke="#fff"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
      />
    </svg>
  )
}
