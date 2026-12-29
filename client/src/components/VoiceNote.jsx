import { PauseIcon, PlayIcon } from "./Icons.jsx";

const WAVE_BARS = [30, 56, 40, 78, 52, 92, 62, 38, 72, 96, 64, 44, 80, 54, 88, 46, 74, 36, 84, 58];

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * Slim matte brass/slate audio waveform bar inside each shopkeeper reply.
 */
export default function VoiceNote({
  clip,
  isActive,
  isPlaying,
  currentTime,
  duration,
  onToggle,
  onSeek,
  speakerName = "Ramu Kaka",
}) {
  const status = clip?.status ?? "idle";
  const progress = isActive && duration > 0 ? Math.min(currentTime / duration, 1) : 0;
  const canSeek = isActive && status === "ready" && duration > 0;

  let buttonLabel = `Play ${speakerName}'s voice`;
  if (status === "loading") buttonLabel = `Recording ${speakerName}'s voice`;
  else if (isPlaying) buttonLabel = `Pause ${speakerName}'s voice`;

  let timeLabel = "Listen";
  if (status === "loading") timeLabel = "Recording…";
  else if (status === "error") timeLabel = "Retry";
  else if (status === "ready") {
    if (isActive && duration > 0) timeLabel = `${formatTime(currentTime)} / ${formatTime(duration)}`;
    else if (isActive) timeLabel = "Starting…";
    else timeLabel = "Ready";
  }

  return (
    <div
      className="mt-3 flex items-center gap-3 rounded-full border border-[var(--hairline-soft)] bg-black/25 px-2.5 py-1.5"
      title={status === "error" && clip?.error?.hint ? clip.error.hint : undefined}
    >
      <button
        type="button"
        onClick={onToggle}
        disabled={status === "loading"}
        aria-label={buttonLabel}
        className="tactile-cta flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--accent-ink-on)] transition hover:scale-105 hover:brightness-110 disabled:cursor-wait disabled:opacity-80"
        style={{ backgroundColor: isPlaying ? "var(--accent-highlight)" : "var(--accent-primary)" }}
      >
        {status === "loading" ? (
          <span
            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black/25 border-t-black"
            aria-hidden="true"
          />
        ) : isPlaying ? (
          <PauseIcon className="h-3.5 w-3.5" />
        ) : (
          <PlayIcon className="h-3.5 w-3.5" />
        )}
      </button>

      <div className="relative flex h-6 min-w-0 flex-1 items-center justify-between gap-[2.5px]">
        {WAVE_BARS.map((height, index) => {
          const played = isActive && progress > 0 && index / (WAVE_BARS.length - 1) <= progress;
          const animation = isPlaying ? "animate-eq" : status === "loading" ? "animate-pulse" : "";
          return (
            <span
              key={index}
              aria-hidden="true"
              style={{
                height: `${height}%`,
                animationDelay: `${index * 55}ms`,
                backgroundColor: played
                  ? "var(--accent-highlight)"
                  : isPlaying
                    ? "rgba(227, 178, 102, 0.34)"
                    : "rgba(244, 236, 226, 0.22)",
              }}
              className={`h-full min-w-0 max-w-[2.5px] flex-1 rounded-full transition-colors ${animation}`}
            />
          );
        })}

        {canSeek && (
          <input
            type="range"
            min="0"
            max={duration}
            step="0.01"
            value={Math.min(currentTime, duration)}
            onChange={(event) => onSeek(Number(event.target.value))}
            aria-label={`Seek ${speakerName}'s voice note`}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        )}
      </div>

      <span className="shrink-0 pr-1.5 text-[10.5px] font-semibold tabular-nums text-[var(--ink-muted)]">
        {timeLabel}
      </span>
    </div>
  );
}
