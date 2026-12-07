import type { CSSProperties } from "react";

/** "gimme-mwah" wordmark, shared by nav, footer and age gate. Inherits the text color. */
export function Wordmark({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg className={className} style={style} viewBox="0 0 520 94" fill="currentColor" aria-hidden="true">
      <text
        x="0"
        y="68"
        textLength="518"
        lengthAdjust="spacingAndGlyphs"
        style={{ font: "800 92px Manrope, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif", letterSpacing: "-0.04em" }}
      >
        gimme-mwah
      </text>
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <line x1="5" y1="5" x2="19" y2="19" />
      <line x1="19" y1="5" x2="5" y2="19" />
    </svg>
  );
}

export function CheckIcon({ size = 24, strokeWidth = 2, d = "m5 12 4 4L19 6" }: { size?: number; strokeWidth?: number; d?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
