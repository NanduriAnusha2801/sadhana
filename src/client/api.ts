/** The server refused this device: its session ended or timed out. */
export const LOCKED_EVENT = "sadhana:locked";

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 means the server couldn't be reached. */
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: data === undefined ? undefined : { "Content-Type": "application/json" },
      body: data === undefined ? undefined : JSON.stringify(data),
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError("You're offline. Connect to the internet and try again.", 0);
  }
  if (response.status === 401) window.dispatchEvent(new Event(LOCKED_EVENT));
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(payload?.error ?? "The server didn't respond properly. Try again in a moment.", response.status);
  return payload as T;
}
