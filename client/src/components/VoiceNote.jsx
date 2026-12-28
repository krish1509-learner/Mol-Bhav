import { PauseIcon, PlayIcon } from "./Icons.jsx";

// Fixed waveform heights (%) so the picture never jumps between renders.
const WAVE_BARS = [34, 58, 44, 76, 52, 90, 62, 42, 70, 96, 64, 46, 80, 56, 88, 50, 72, 38, 84, 60];

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/**
 * One shopkeeper voice bar inside a message bubble.
 * The App owns fetching, the single <audio> element and playback state;
 * this component only draws the controls.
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
  const status = clip?.status ?? "idle"; // idle | loading | ready | error
  const progress = isActive && duration > 0 ? Math.min(currentTime / duration, 1) : 0;
  const canSeek = isActive && status === "ready" && duration > 0;

  let buttonLabel = `Play ${speakerName}'s voice`;
  if (status === "loading") buttonLabel = `Recording ${speakerName}'s voice`;
  else if (isPlaying) buttonLabel = `Pause ${speakerName}'s voice`;

  let timeLabel = "Hear it";
  if (status === "loading") timeLabel = "Recording…";
  else if (status === "error") timeLabel = "Voice failed";
  else if (status === "ready") {
    if (isActive && duration > 0) timeLabel = `${formatTime(currentTime)} / ${formatTime(duration)}`;
    else if (isActive) timeLabel = "Starting…";
    else timeLabel = "Ready";
  }

  return (
    <div
      className="mt-3.5 rounded-2xl border border-line/70 bg-paper/80 px-3 py-2.5 sm:px-4"
      title={status === "error" && clip?.error?.hint ? clip.error.hint : undefined}
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={onToggle}
          disabled={status === "loading"}
          aria-label={buttonLabel}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-forest text-paper shadow-[0_8px_16px_-8px_rgba(23,63,43,0.9)] transition hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest disabled:cursor-wait disabled:opacity-90"
        >
          {status === "loading" ? (
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-paper/35 border-t-paper"
              aria-hidden="true"
            />
          ) : isPlaying ? (
            <PauseIcon />
          ) : (
            <PlayIcon />
          )}
        </button>

        <div className="relative flex h-9 min-w-0 flex-1 items-center justify-between gap-[3px] rounded-lg has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-marigold has-[:focus-visible]:ring-offset-2">
          {WAVE_BARS.map((height, index) => {
            const played = isActive && progress > 0 && index / (WAVE_BARS.length - 1) <= progress;
            const barTone = played ? "bg-forest" : status === "ready" ? "bg-forest/35" : "bg-forest/20";
            const animation = isPlaying ? "animate-eq" : status === "loading" ? "animate-pulse" : "";
            return (
              <span
                key={index}
                aria-hidden="true"
                style={{ height: `${height}%`, animationDelay: `${index * 55}ms` }}
                className={`h-full min-w-0 max-w-[3px] flex-1 rounded-full transition-colors duration-150 ${barTone} ${animation}`}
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

        <span className="shrink-0 whitespace-nowrap text-[11px] font-bold tabular-nums text-ink-soft">
          {timeLabel}
        </span>
      </div>

      {status === "error" && clip?.error && (
        <p className="mt-2 border-t border-dashed border-line pt-2 text-[11px] font-semibold leading-snug text-chili-deep">
          {clip.error.message} Tap play to try again.
        </p>
      )}
    </div>
  );
}
