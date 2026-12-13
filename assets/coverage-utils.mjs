// Pure coverage/confidence helpers shared by trends, tables and exports.
// Rule: missing observations are reported as missing, never as zero change.

export const TREND_STALE_SECONDS = Object.freeze({
  recent: 90 * 60,
  "1h": 90 * 60,
  "24h": 27 * 3600,
  "7d": 7 * 86400 + 4 * 3600,
});

export function Build_Trend_Coverage({ Baseline_At = null, Observed_At = null, Eligible = 0, Compared = 0, Window = "recent" } = {}) {
  const Safe_Eligible = Number.isSafeInteger(Eligible) && Eligible > 0 ? Eligible : 0;
  const Safe_Compared = Number.isSafeInteger(Compared) ? Math.max(0, Math.min(Compared, Safe_Eligible || Compared)) : 0;
  const Has_Baseline = Number.isSafeInteger(Baseline_At) && Baseline_At > 0;
  const Has_Observed = Number.isSafeInteger(Observed_At) && Observed_At > 0;
  const Elapsed = Has_Baseline && Has_Observed ? Math.max(0, Observed_At - Baseline_At) : null;
  const Coverage_Percent = Safe_Eligible > 0 ? Math.round(Safe_Compared / Safe_Eligible * 1000) / 10 : null;
  const Threshold = TREND_STALE_SECONDS[Window] ?? TREND_STALE_SECONDS.recent;
  const Stale = Elapsed !== null && Elapsed > Threshold;
  const State = !Has_Baseline || Safe_Compared === 0 ? "missing" :
    Stale ? "stale" :
    Safe_Eligible > 0 && Safe_Compared < Safe_Eligible ? "partial" : "complete";
  return {
    State,
    Baseline_At: Has_Baseline ? Baseline_At : null,
    Observed_At: Has_Observed ? Observed_At : null,
    Elapsed_Seconds: Elapsed,
    Eligible: Safe_Eligible,
    Compared: Safe_Compared,
    Missing: Math.max(0, Safe_Eligible - Safe_Compared),
    Coverage_Percent,
    Stale,
  };
}

// Classify a world series for display: origin (live/saved/missing),
// coverage completeness and staleness are independent facts.
export function Classify_World_State({ Observed = 0, Coverage_Percent = null, Last_Age_Seconds = null, Has_Live = false } = {}) {
  const Mode = !Observed ? "missing" : Has_Live ? "live" : "saved";
  const Stale = Mode !== "missing" && Mode !== "live" &&
    Number.isFinite(Last_Age_Seconds) && Last_Age_Seconds > 90 * 60;
  const Coverage_State = !Observed ? "missing" :
    Number.isFinite(Coverage_Percent) && Coverage_Percent < 100 ? "partial" : "complete";
  return { Mode, Stale, Coverage_State };
}
