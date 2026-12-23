import type { SVGProps } from "react";

/**
 * Custom geometric cinema admission icon depicting two overlapping movie tickets
 * with subtle side notches and a small star punch-out.
 */
export default function MovieNightIcon({
  className = "w-4 h-4",
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {/* Back overlapping ticket peeking above and to the left */}
      <path d="M 4.5 13.1 L 4.1 11.7 A 1.46 1.46 0 0 0 3.3 8.9 L 2.9 7.5 A 1.75 1.75 0 0 1 4.15 5.35 L 15.5 2.45 A 1.75 1.75 0 0 1 17.6 3.7 L 17.95 5.05 A 1.45 1.45 0 0 0 18.65 7.85 L 19.25 10.2" />

      {/* Front horizontal cinema admission ticket with semicircular side notches */}
      <path d="M 6.25 10.2 H 19.75 A 1.75 1.75 0 0 1 21.5 11.95 V 13.95 A 1.75 1.75 0 0 0 21.5 17.45 V 19.45 A 1.75 1.75 0 0 1 19.75 21.2 H 6.25 A 1.75 1.75 0 0 1 4.5 19.45 V 17.45 A 1.75 1.75 0 0 0 4.5 13.95 V 11.95 A 1.75 1.75 0 0 1 6.25 10.2 Z" />

      {/* Small star punch-out centered in front ticket */}
      <path
        fill="currentColor"
        stroke="none"
        d="M 13 13.35 L 13.6 14.87 L 15.23 14.97 L 13.97 16.02 L 14.38 17.6 L 13 16.72 L 11.62 17.6 L 12.03 16.02 L 10.77 14.97 L 12.4 14.87 Z"
      />
    </svg>
  );
}
