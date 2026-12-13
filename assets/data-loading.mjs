// Recoverable JSON loading for optional history/network resources.
// The main live overview never waits on these: callers keep prior data
// when a load times out, fails, is corrupt, or comes back 304.

export const DEFAULT_TIMEOUT_MS = 15000;

export async function Fetch_Json_With_Timeout(Fetch_Impl, Url, Options = {}) {
  const Impl = Fetch_Impl || globalThis.fetch;
  if (typeof Impl !== "function") throw new Error("Fetch is unavailable");
  const Timeout_Ms = Number.isFinite(Options.Timeout_Ms) && Options.Timeout_Ms > 0
    ? Options.Timeout_Ms : DEFAULT_TIMEOUT_MS;
  const Controller = new AbortController();
  const Timer = setTimeout(() => Controller.abort(), Timeout_Ms);
  try {
    const Response = await Impl(Url, {
      cache: "no-cache",
      headers: Options.Headers || {},
      signal: Controller.signal,
    });
    const Etag = typeof Response?.headers?.get === "function" ? Response.headers.get("etag") : null;
    if (Response?.status === 304) return { Not_Modified: true, Data: null, Etag };
    if (!Response?.ok) throw new Error("HTTP " + (Response?.status ?? "unknown") + " for " + Url);
    const Data = await Response.json();
    return { Not_Modified: false, Data, Etag };
  } catch (Error_Object) {
    if (Error_Object?.name === "AbortError") {
      throw new Error("Timed out after " + Math.round(Timeout_Ms / 1000) + "s loading " + Url);
    }
    throw Error_Object;
  } finally {
    clearTimeout(Timer);
  }
}

export function Validate_History_Payload(Payload) {
  if (!Payload || Payload.schema !== 1 || !Array.isArray(Payload.snapshots)) {
    throw new Error("Unexpected history data format");
  }
  const By_Time = new Map();
  for (const Snapshot of Payload.snapshots) {
    if (!Snapshot || !Number.isSafeInteger(Snapshot.t) || Snapshot.t <= 0 ||
        !Number.isSafeInteger(Snapshot.n) || Snapshot.n < 0 ||
        !Snapshot.c || typeof Snapshot.c !== "object" || Array.isArray(Snapshot.c)) continue;
    By_Time.set(Snapshot.t, Snapshot); // duplicate timestamp: last valid wins, never summed
  }
  return [...By_Time.values()].sort((First, Second) => First.t - Second.t);
}

export function Validate_Network_Payload(Payload) {
  if (!Payload || Payload.schema !== 1 || !Array.isArray(Payload.snapshots) ||
      !Array.isArray(Payload.config_history)) {
    throw new Error("Unexpected network data format");
  }
  return Payload;
}
