import { useEffect, useRef, useState } from "react";

export type MascotMood =
  | "idle"
  | "reading"
  | "happy"
  | "thinking"
  | "concerned"
  | "celebrate";

interface CitoMascotSvgProps {
  mood?: MascotMood;
  className?: string;
  trackCursor?: boolean;
  hopKey?: number;
}

/**
 * Custom editorial SVG mascot ("Cito" — a warm-ink scholarly owl with reading spectacles)
 * with subtle blinking, reading-scan motion, celebration hops, and cursor-tracking eyes.
 */
export function CitoMascotSvg({
  mood = "idle",
  className = "h-8 w-8",
  trackCursor = false,
  hopKey = 0,
}: CitoMascotSvgProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [hopping, setHopping] = useState(false);

  // Trigger a crisp celebration hop whenever hopKey increments
  useEffect(() => {
    if (hopKey <= 0) return;
    setHopping(true);
    const t = window.setTimeout(() => setHopping(false), 700);
    return () => window.clearTimeout(t);
  }, [hopKey]);

  // Subtle cursor-tracking inside the reading spectacle lenses
  useEffect(() => {
    if (!trackCursor) {
      setGaze({ x: 0, y: 0 });
      return;
    }

    let rafId = 0;
    function handleMouseMove(e: MouseEvent) {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const el = svgRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = e.clientX - cx;
        const dy = e.clientY - cy;
        const dist = Math.hypot(dx, dy) || 1;
        const maxOffset = 1.65;
        const factor = Math.min(dist / 220, 1) * maxOffset;
        setGaze({
          x: Number(((dx / dist) * factor).toFixed(2)),
          y: Number(((dy / dist) * factor).toFixed(2)),
        });
      });
    }

    function handleMouseLeave() {
      setGaze({ x: 0, y: 0 });
    }

    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    document.addEventListener("mouseleave", handleMouseLeave);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseleave", handleMouseLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [trackCursor]);

  const headTilt =
    mood === "thinking"
      ? "rotate(-4 24 24)"
      : mood === "concerned"
        ? "rotate(2.5 24 24)"
        : undefined;

  const animClass = hopping
    ? "cito-hop"
    : trackCursor && mood !== "reading"
      ? "cito-float"
      : "";

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className} ${animClass}`}
      aria-hidden="true"
    >
      {/* Subtle warm badge backdrop */}
      <circle
        cx="24"
        cy="24"
        r="23"
        fill="#FAF6EE"
        stroke={mood === "celebrate" ? "#10B981" : "#E6DFD1"}
        strokeWidth="1.5"
      />

      <g transform={headTilt}>
        {/* Ear tufts */}
        <path d="M13 15L11 9.5L17.5 12.5" fill="#23211E" />
        <path d="M35 15L37 9.5L30.5 12.5" fill="#23211E" />

        {/* Owl body / head silhouette */}
        <rect x="11" y="12" width="26" height="27" rx="13" fill="#171614" />

        {/* Warm belly / book-page chest */}
        <path
          d="M16.5 31.5C16.5 28.5 19.8 27 24 27C28.2 27 31.5 28.5 31.5 31.5V36C31.5 37.5 28.2 39 24 39C19.8 39 16.5 37.5 16.5 36V31.5Z"
          fill="#FAF9F6"
        />
        {/* Tiny open-book spine detail on chest */}
        <path
          d="M24 28.5V37.5"
          stroke="#D6D3CC"
          strokeWidth="1.2"
          strokeLinecap="round"
        />

        {/* Round reading spectacles */}
        <circle
          cx="18.5"
          cy="22"
          r="5"
          fill="#FAF9F6"
          stroke="#D97706"
          strokeWidth="1.8"
        />
        <circle
          cx="29.5"
          cy="22"
          r="5"
          fill="#FAF9F6"
          stroke="#D97706"
          strokeWidth="1.8"
        />
        <path
          d="M23.5 22H24.5"
          stroke="#D97706"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Reactive eyes */}
        {mood === "happy" || mood === "celebrate" ? (
          <>
            <path
              d="M16.3 22.3C17 20.8 19.9 20.8 20.7 22.3"
              stroke="#171614"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <path
              d="M27.3 22.3C28 20.8 30.9 20.8 31.7 22.3"
              stroke="#171614"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </>
        ) : mood === "reading" ? (
          <g className="cito-scan">
            <circle cx="18.5" cy="22.4" r="1.65" fill="#171614" />
            <circle cx="29.5" cy="22.4" r="1.65" fill="#171614" />
            <circle cx="19.1" cy="21.7" r="0.5" fill="#FFFFFF" />
            <circle cx="30.1" cy="21.7" r="0.5" fill="#FFFFFF" />
          </g>
        ) : mood === "thinking" ? (
          <>
            <g className="cito-blink">
              <circle
                cx={18.8 + gaze.x * 0.7}
                cy={21.4 + gaze.y * 0.7}
                r="1.6"
                fill="#171614"
              />
              <circle
                cx={29.8 + gaze.x * 0.7}
                cy={21.4 + gaze.y * 0.7}
                r="1.6"
                fill="#171614"
              />
            </g>
            {/* Raised curious brow */}
            <path
              d="M15.2 16.5L20.5 15.5"
              stroke="#F59E0B"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        ) : mood === "concerned" ? (
          <>
            <g className="cito-blink">
              <circle
                cx={18.5 + gaze.x * 0.7}
                cy={22.3 + gaze.y * 0.7}
                r="1.65"
                fill="#171614"
              />
              <circle
                cx={29.5 + gaze.x * 0.7}
                cy={22.3 + gaze.y * 0.7}
                r="1.65"
                fill="#171614"
              />
            </g>
            {/* Gentle concerned brows */}
            <path
              d="M15.5 17.4L20.5 16.2"
              stroke="#EF4444"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <path
              d="M32.5 17.4L27.5 16.2"
              stroke="#EF4444"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </>
        ) : (
          <g className="cito-blink">
            <circle
              cx={18.5 + gaze.x}
              cy={22 + gaze.y}
              r="1.7"
              fill="#171614"
            />
            <circle
              cx={29.5 + gaze.x}
              cy={22 + gaze.y}
              r="1.7"
              fill="#171614"
            />
            <circle
              cx={19.1 + gaze.x}
              cy={21.3 + gaze.y}
              r="0.55"
              fill="#FFFFFF"
            />
            <circle
              cx={30.1 + gaze.x}
              cy={21.3 + gaze.y}
              r="0.55"
              fill="#FFFFFF"
            />
          </g>
        )}

        {/* Beak */}
        <path d="M22.2 25.5L24 28L25.8 25.5H22.2Z" fill="#D97706" />
      </g>

      {/* Celebration sparkles */}
      {mood === "celebrate" && (
        <>
          <path
            className="cito-sparkle"
            d="M39.5 7.5L40.4 10.1L43 11L40.4 11.9L39.5 14.5L38.6 11.9L36 11L38.6 10.1L39.5 7.5Z"
            fill="#10B981"
          />
          <path
            className="cito-sparkle"
            d="M8.5 11.5L9.1 13.3L11 13.9L9.1 14.5L8.5 16.3L7.9 14.5L6 13.9L7.9 13.3L8.5 11.5Z"
            fill="#F59E0B"
          />
        </>
      )}

      {/* Reading shimmer dot */}
      {mood === "reading" && (
        <circle
          cx="39"
          cy="11"
          r="2.4"
          fill="#D97706"
          className="cito-sparkle"
        />
      )}
    </svg>
  );
}
