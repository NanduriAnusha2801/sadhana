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
  // A full load, so the lock screen starts without any app state.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (response.status === 401) window.location.assign("/unlock");
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(payload?.error ?? "The server didn't respond properly. Try again in a moment.", response.status);
  return payload as T;
}
