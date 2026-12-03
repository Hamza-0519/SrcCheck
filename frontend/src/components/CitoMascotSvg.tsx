export type MascotMood =
  | "idle"
  | "happy"
  | "thinking"
  | "concerned"
  | "celebrate";

interface CitoMascotSvgProps {
  mood?: MascotMood;
  className?: string;
}

/**
 * Custom editorial SVG mascot ("Cito" — a warm-ink scholarly owl with reading spectacles)
 * whose facial expression subtly reacts to the currently inspected citation.
 */
export function CitoMascotSvg({
  mood = "idle",
  className = "h-8 w-8",
}: CitoMascotSvgProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle warm badge backdrop */}
      <circle cx="24" cy="24" r="23" fill="#FAF6EE" stroke="#E6DFD1" strokeWidth="1.5" />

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
      <path d="M24 28.5V37.5" stroke="#D6D3CC" strokeWidth="1.2" strokeLinecap="round" />

      {/* Round reading spectacles */}
      <circle cx="18.5" cy="22" r="5" fill="#FAF9F6" stroke="#D97706" strokeWidth="1.8" />
      <circle cx="29.5" cy="22" r="5" fill="#FAF9F6" stroke="#D97706" strokeWidth="1.8" />
      <path d="M23.5 22H24.5" stroke="#D97706" strokeWidth="1.8" strokeLinecap="round" />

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
      ) : mood === "thinking" ? (
        <>
          <circle cx="19.3" cy="21.4" r="1.6" fill="#171614" />
          <circle cx="30.3" cy="21.4" r="1.6" fill="#171614" />
          {/* Slightly raised left brow */}
          <path d="M15.2 16.6L20.5 15.6" stroke="#F59E0B" strokeWidth="1.5" strokeLinecap="round" />
        </>
      ) : mood === "concerned" ? (
        <>
          <circle cx="18.5" cy="22.4" r="1.6" fill="#171614" />
          <circle cx="29.5" cy="22.4" r="1.6" fill="#171614" />
          {/* Gentle concerned brows */}
          <path d="M15.5 17.4L20.5 16.2" stroke="#EF4444" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M32.5 17.4L27.5 16.2" stroke="#EF4444" strokeWidth="1.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="18.5" cy="22" r="1.7" fill="#171614" />
          <circle cx="29.5" cy="22" r="1.7" fill="#171614" />
          <circle cx="19.1" cy="21.3" r="0.55" fill="#FFFFFF" />
          <circle cx="30.1" cy="21.3" r="0.55" fill="#FFFFFF" />
        </>
      )}

      {/* Beak */}
      <path d="M22.2 25.5L24 28L25.8 25.5H22.2Z" fill="#D97706" />

      {/* Celebration sparkle */}
      {mood === "celebrate" && (
        <path
          d="M39.5 8L40.4 10.6L43 11.5L40.4 12.4L39.5 15L38.6 12.4L36 11.5L38.6 10.6L39.5 8Z"
          fill="#10B981"
        />
      )}
    </svg>
  );
}
