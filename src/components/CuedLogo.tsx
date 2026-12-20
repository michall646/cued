export function CuedLogo({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M 5 5 H 11 V 19 H 5 A 3 3 0 0 1 2 16 V 8 A 3 3 0 0 1 5 5 Z"
        fill="currentColor"
      />
      <path
        d="M 14 6 H 19 A 2 2 0 0 1 21 8 V 16 A 2 2 0 0 1 19 18 H 14 Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        opacity="0.65"
      />
    </svg>
  )
}
