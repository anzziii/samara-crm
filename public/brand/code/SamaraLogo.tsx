type SamaraLogoProps = {
  className?: string;
  title?: string;
  variant?: "full" | "wordmark" | "roofline" | "monogram";
  tone?: "primary" | "primary-dark" | "ink" | "secondary" | "white" | "cream";
};

const names = {
  full: "logo-full",
  wordmark: "logo-wordmark",
  roofline: "mark-roofline",
  monogram: "monogram-s",
} as const;

export function SamaraLogo({
  className,
  title = "Samara",
  variant = "full",
  tone = "primary",
}: SamaraLogoProps) {
  const src = `/brand/svg/color-variants/${names[variant]}-${tone}.svg`;
  return <img src={src} alt={title} className={className} />;
}

// For dynamic currentColor, import an adaptive SVG through SVGR and render it inline.
