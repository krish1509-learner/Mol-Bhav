import { CheckIcon, CloseIcon, MicIcon, RetryIcon } from "./Icons.jsx";

const EQ_BARS = [10, 18, 9, 20, 13, 8];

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
 * Lightweight high-contrast STT status & review strip above the voice dock.
 * NEVER auto-sends transcripts.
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
        className="mb-3 flex animate-pop items-center gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5"
      >
        <MicIcon className="h-4 w-4 shrink-0 text-[var(--accent-highlight)]" />
        <p className="min-w-0 flex-1 text-xs font-medium text-[var(--ink-primary)]">
          Tap <strong>Allow</strong> in your browser prompt — recording will start automatically.
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 rounded-full border border-[var(--hairline)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-primary)]"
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
        className="mb-3 flex animate-pop flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-[#C44D3A]/55 bg-[#C44D3A]/[0.14] px-3.5 py-2.5 sm:flex-nowrap"
      >
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#C44D3A] text-[#F4ECE2]">
          <span className="absolute inset-0 animate-halo rounded-full border border-[#C44D3A]" aria-hidden="true" />
          <MicIcon className="relative h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-xs font-bold text-[#FAF2EC]">Listening…</p>
            <span className="rounded-full bg-black/40 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-[#F2B866]">
              {formatTimer(seconds)} / {formatTimer(maxSeconds)}
            </span>
            <span className="flex items-end gap-[2.5px]" aria-hidden="true">
              {EQ_BARS.map((height, index) => (
                <span
                  key={index}
                  className="w-[2.5px] origin-bottom animate-eq rounded-full bg-[#F2B866]"
                  style={{ height: `${height}px`, animationDelay: `${index * 110}ms` }}
                />
              ))}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            Speak Marathi, Hindi, or Hinglish — release or tap Stop to review before sending.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel recording"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#C44D3A]/50 bg-black/35 px-2.5 py-1 text-[11px] font-semibold text-[#F4ECE2]"
        >
          <CloseIcon className="h-3 w-3" />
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
        className="mb-3 flex animate-pop items-center gap-3 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-deep)] px-3.5 py-2.5"
      >
        <span
          className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[var(--accent-highlight)]/30 border-t-[var(--accent-highlight)]"
          aria-hidden="true"
        />
        <p className="min-w-0 flex-1 text-xs font-medium text-[var(--ink-primary)]">
          Turning your voice into text…
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="shrink-0 rounded-full border border-[var(--hairline)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-muted)]"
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
        className="mb-3 animate-pop rounded-2xl border border-[#5E8F64]/50 bg-[var(--surface-elevated)] px-4 py-3"
      >
        <div className="flex items-start gap-2.5">
          <span
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#5E8F64] text-[#0E1410]"
            aria-hidden="true"
          >
            <CheckIcon className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold text-[var(--ink-primary)]">Check before sending</p>
              <span className="rounded-full border border-[#5E8F64]/45 bg-black/35 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#B7D6BA]">
                {languageLabel(result.languageCode)}
              </span>
            </div>
            <p
              lang={result.languageCode ? result.languageCode.split("-")[0] : undefined}
              className="mt-1.5 break-words text-[16px] font-semibold leading-snug text-[var(--ink-primary)]"
            >
              “{result.transcript}”
            </p>
            {amounts.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1.5">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-[var(--ink-primary)]">
                  {amountsArePrices ? "Price heard" : "Number heard"}
                </span>
                {amounts.map((amount) => (
                  <span
                    key={amount}
                    className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--accent-ink-on)]"
                    style={{ backgroundColor: "var(--accent-primary)" }}
                  >
                    {amountsArePrices ? `₹${amount}` : amount}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline)] px-3 py-1 text-[11px] font-semibold text-[var(--ink-primary)]"
              >
                <MicIcon className="h-3 w-3" />
                Speak again
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-full px-3 py-1 text-[11px] font-bold text-[var(--accent-ink-on)]"
                style={{ backgroundColor: "var(--accent-primary)" }}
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
        className="mb-3 flex animate-pop items-start gap-2.5 rounded-2xl border border-[#C44D3A]/50 bg-[#C44D3A]/[0.12] px-3.5 py-2.5"
      >
        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#C44D3A] text-[10px] font-extrabold text-[#F4ECE2]">
          !
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold text-[#FAF2EC]">{error.message}</p>
          {error.hint && <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{error.hint}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--ink-primary)] px-3 py-1 text-[11px] font-bold text-[#140B0A]"
            >
              <RetryIcon className="h-3 w-3" />
              Try again
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-muted)]"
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
        className="mb-3 flex animate-pop items-center gap-2.5 rounded-2xl border border-[var(--hairline)] bg-[var(--surface-deep)] px-3.5 py-2"
      >
        <MicIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-highlight)]" />
        <p className="min-w-0 flex-1 text-xs text-[var(--ink-muted)]">
          <strong className="font-semibold text-[var(--ink-primary)]">{notice.message}</strong> {notice.hint}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss microphone note"
          className="shrink-0 rounded-full p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          <CloseIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return null;
}
