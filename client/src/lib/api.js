// Tiny helpers shared by the conversation screen and the voice-input hook.

export async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

// Turns the server's { error: { code, message, hint } } shape into a real Error.
export function apiError(payload, fallbackMessage, fallbackHint) {
  const error = new Error(payload?.error?.message || fallbackMessage);
  error.code = payload?.error?.code || null;
  error.hint = payload?.error?.hint || fallbackHint;
  return error;
}
