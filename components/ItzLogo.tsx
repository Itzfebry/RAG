import type { SVGProps } from "react";

type ItzLogoProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

/** Logo geometris ITZ AI (obsidian frame + monogram I/Z dengan aksen ice-blue). */
export default function ItzLogo({ size = 32, className = "", ...props }: ItzLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={props["aria-label"] ? undefined : true}
      {...props}
    >
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill="#0A0D16"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="2"
      />
      <path
        d="M18 20H46L26 44H46"
        stroke="#F8FAFC"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M18 32V44" stroke="#7DD3FC" strokeWidth="4" strokeLinecap="round" />
      <path d="M46 20V32" stroke="#7DD3FC" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
