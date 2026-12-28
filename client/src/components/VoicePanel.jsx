import { CheckIcon, CloseIcon, MicIcon, RetryIcon } from "./Icons.jsx";

const EQ_BARS = [12, 18, 10, 20, 14, 8];

function formatTimer(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `0:${String(whole).padStart(2, "0")}`;
}

function languageLabel(code) {
  if (code === "mr-IN") return "Marathi heard";
  if (code === "hi-IN") return "Hindi heard";
  if (!code) return "Auto-detected";
  return `${code} heard`;
}

/**
 * The strip above the composer that shows what the microphone is doing:
 * waiting for permission, recording, transcribing, or the transcript to check.
 * It returns null in the idle state (unless there is a small microphone note).
 */
export default function VoicePanel({
  status,
  seconds,
  result,
  error,
  notice,
  maxSeconds = 29,
  amounts = [],
  amountsArePrices = false,
  onRetry,
  onDismiss,
  onCancel,
}) {
  if (status === "requesting") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-3.5 flex animate-pop items-center gap-3 rounded-2xl border border-marigold/70 bg-marigold-soft/55 px-3.5 py-3 sm:px-4"
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-forest text-marigold"
          aria-hidden="true"
        >
          <MicIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug text-forest">Waiting for the microphone…</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
            If your browser asks for permission, choose Allow — keep holding the mic button.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 rounded-full border border-forest/15 bg-card/80 px-3 py-1.5 text-xs font-bold text-forest transition hover:border-forest/35 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          Cancel
        </button>
      </div>
    );
  }

  if (status === "recording") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-3.5 flex animate-pop flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-chili/30 bg-chili/[0.06] px-3.5 py-3 sm:flex-nowrap sm:px-4"
      >
        <span
          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-chili text-white"
          aria-hidden="true"
        >
          <span className="absolute inset-0 animate-halo rounded-full border-2 border-chili" />
          <MicIcon className="relative h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-bold leading-snug text-chili-deep">Listening…</p>
            <span className="rounded-full bg-white/85 px-2 py-0.5 text-[11px] font-bold tabular-nums text-chili-deep">
              {formatTimer(seconds)} / {formatTimer(maxSeconds)}
            </span>
            <span className="flex items-end gap-[3px]" aria-hidden="true">
              {EQ_BARS.map((height, index) => (
                <span
                  key={index}
                  className="w-[3px] origin-bottom animate-eq rounded-full bg-chili"
                  style={{ height: `${height}px`, animationDelay: `${index * 110}ms` }}
                />
              ))}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            Speak Marathi, Hindi or Hinglish — then let go of the mic to see the words.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel recording"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-chili/25 bg-card/85 px-3 py-1.5 text-xs font-bold text-chili-deep transition hover:border-chili/50 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-chili"
        >
          <CloseIcon className="h-3.5 w-3.5" />
          Cancel
        </button>
      </div>
    );
  }

  if (status === "transcribing") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-3.5 flex animate-pop items-center gap-3 rounded-2xl border border-leaf/25 bg-leaf/[0.07] px-3.5 py-3 sm:px-4"
      >
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-leaf/15 text-leaf"
          aria-hidden="true"
        >
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-leaf/30 border-t-leaf" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug text-forest">Writing down what you said…</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
            Sarvam Saaras v4 is turning your voice into text.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 rounded-full border border-forest/15 bg-card/80 px-3 py-1.5 text-xs font-bold text-forest transition hover:border-forest/35 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          Cancel
        </button>
      </div>
    );
  }

  if (status === "review" && result) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-3.5 animate-pop rounded-2xl border border-leaf/30 bg-leaf/[0.07] px-3.5 py-3.5 sm:px-4"
      >
        <div className="flex items-start gap-3">
          <span
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-leaf text-paper"
            aria-hidden="true"
          >
            <CheckIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="text-sm font-bold leading-snug text-forest">
                We heard this — check it before sending
              </p>
              <span className="rounded-full border border-leaf/20 bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-leaf">
                {languageLabel(result.languageCode)}
              </span>
            </div>

            <p
              lang={result.languageCode ? result.languageCode.split("-")[0] : undefined}
              className="mt-2 break-words text-[17px] font-semibold leading-snug text-forest"
            >
              “{result.transcript}”
            </p>

            <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
              {result.trimmed ? "Your line was long, so only the first 500 characters went into the box. " : ""}
              It’s in the box below — edit it if any word looks wrong.
            </p>

            {amounts.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-marigold/60 bg-marigold-soft/60 px-3 py-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-ink-soft">
                  {amountsArePrices ? "Price heard" : "Number heard"}
                </span>
                {amounts.map((amount) => (
                  <span
                    key={amount}
                    className="inline-flex items-center rounded-full bg-forest px-2.5 py-0.5 text-xs font-bold tabular-nums text-paper"
                  >
                    {amountsArePrices ? `₹${amount}` : amount}
                  </span>
                ))}
                <span className="text-[11px] font-semibold leading-snug text-ink-soft">
                  Make sure this matches what you meant to say.
                </span>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-full border border-forest/20 bg-card px-3.5 py-1.5 text-xs font-bold text-forest transition hover:border-forest/40 hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                <MicIcon className="h-3.5 w-3.5" />
                Speak again
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-full px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-white hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
              >
                Use this line
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (status === "error" && error) {
    return (
      <div
        role="alert"
        className="mb-3.5 flex animate-pop items-start gap-3 rounded-2xl border border-chili/25 bg-chili/5 px-3.5 py-3 sm:px-4"
      >
        <span
          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-chili text-[11px] font-extrabold text-white"
          aria-hidden="true"
        >
          !
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug text-chili-deep">{error.message}</p>
          {error.hint && <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{error.hint}</p>}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-3.5 py-1.5 text-xs font-bold text-paper transition hover:bg-forest-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              <RetryIcon className="h-3.5 w-3.5" />
              Try again
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-full px-3 py-1.5 text-xs font-bold text-ink-soft transition hover:bg-paper hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (status === "idle" && notice) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mb-3.5 flex animate-pop items-start gap-3 rounded-2xl border border-marigold/70 bg-marigold-soft/45 px-3.5 py-3 sm:px-4"
      >
        <span
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest text-marigold"
          aria-hidden="true"
        >
          <MicIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-snug text-forest">{notice.message}</p>
          {notice.hint && <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{notice.hint}</p>}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss microphone note"
          className="shrink-0 rounded-full p-1.5 text-ink-soft transition hover:bg-card/80 hover:text-forest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return null;
}
