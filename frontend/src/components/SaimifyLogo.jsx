export default function SaimifyLogo({ size = 40, className = '', variant = 'icon', ...props }) {
  const svgSize = typeof size === 'number' ? `${size}` : size
  const isLockup = variant === 'lockup'

  return (
    <svg
      className={`saimify-logo ${className}`.trim()}
      role="img"
      aria-label="Saimify"
      viewBox="0 0 64 64"
      width={svgSize}
      height={svgSize}
      {...props}
    >
      {/* The tile is the lamp: it takes the colour of the song that plays. */}
      <rect x="6" y="6" width="52" height="52" rx="16" fill="var(--glow)" />
      <g fill="var(--bg)">
        <rect x="19.5" y="22" width="7" height="20" rx="3.5" />
        <rect x="28.5" y="16" width="7" height="32" rx="3.5" />
        <rect x="37.5" y="25" width="7" height="14" rx="3.5" />
      </g>
      {isLockup ? (
        <text x="76" y="40" fontSize="24" fontWeight="700" fill="currentColor">
          Saimify
        </text>
      ) : null}
    </svg>
  )
}
