import Test from "node:test";
import Assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Build_Trend_Coverage, Classify_World_State } from "../assets/coverage-utils.mjs";
import { Fetch_Json_With_Timeout, Validate_History_Payload, Validate_Network_Payload } from "../assets/data-loading.mjs";
import { Get_Pool_Snapshots, Calculate_Country_Movers } from "../assets/trends-utils.mjs";
import { Summarize_World_Readings, Create_World_Chart_Geometry } from "../assets/world-trend-utils.mjs";
import { Calculate_Thirty_Minute_Changes, Compute_Collection_Health } from "../assets/country-table-metrics.mjs";
import { Compare_Countries } from "../assets/reliability-utils.mjs";

const Read = (name) => readFile(new URL("../" + name, import.meta.url), "utf8");
const Now = 1_800_000_000;

Test("trend coverage distinguishes missing, partial, complete and stale (#9)", () => {
  Assert.deepEqual(Build_Trend_Coverage({ Baseline_At: null, Observed_At: Now, Eligible: 10, Compared: 0 }).State, "missing");
  const Partial = Build_Trend_Coverage({ Baseline_At: Now - 1800, Observed_At: Now, Eligible: 10, Compared: 4 });
  Assert.equal(Partial.State, "partial");
  Assert.equal(Partial.Missing, 6);
  Assert.equal(Partial.Coverage_Percent, 40);
  Assert.equal(Build_Trend_Coverage({ Baseline_At: Now - 1800, Observed_At: Now, Eligible: 3, Compared: 3 }).State, "complete");
  const Stale = Build_Trend_Coverage({ Baseline_At: Now - 6 * 3600, Observed_At: Now, Eligible: 3, Compared: 3, Window: "recent" });
  Assert.equal(Stale.State, "stale");
  Assert.equal(Stale.Stale, true);
  Assert.equal(Build_Trend_Coverage({ Eligible: 0, Compared: 0 }).Coverage_Percent, null);
});

Test("world state distinguishes live, saved, partial and stale (#9)", () => {
  Assert.deepEqual(Classify_World_State({ Observed: 0 }), { Mode: "missing", Stale: false, Coverage_State: "missing" });
  Assert.equal(Classify_World_State({ Observed: 5, Coverage_Percent: 30, Last_Age_Seconds: 600 }).Coverage_State, "partial");
  Assert.equal(Classify_World_State({ Observed: 5, Coverage_Percent: 100, Last_Age_Seconds: 99999 }).Stale, true);
  Assert.equal(Classify_World_State({ Observed: 5, Coverage_Percent: 100, Last_Age_Seconds: 99999, Has_Live: true }).Stale, false);
});

Test("out-of-order and duplicate timestamps are deduplicated, last valid wins (#9)", () => {
  const Snap = (t, n) => ({ t, n, c: { US: n } });
  const Pool = Get_Pool_Snapshots([Snap(Now, 30), Snap(Now - 1800, 10), Snap(Now, 99)], "Adult");
  Assert.deepEqual(Pool.map((point) => [point.t, point.n]), [[Now - 1800, 10], [Now, 99]]);
  const Summary = Summarize_World_Readings([
    { t: Now, n: Number.NaN, kind: "saved" }, { t: Now, n: Infinity, kind: "saved" },
    { t: Now - 600, n: 20, kind: "saved" }, { t: Now - 600, n: 25, kind: "saved" },
  ], "24h", Now);
  Assert.equal(Summary.observed, 1);
  Assert.equal(Summary.latest.n, 25);
  Assert.equal(Summary.mode, "saved");
});

Test("gaps are counted and never connected across missing samples (#9)", () => {
  const Series = [
    { t: Now - 10800, n: 10, kind: "saved" },
    { t: Now - 600, n: 40, kind: "saved" },
  ];
  const Summary = Summarize_World_Readings(Series, "24h", Now);
  Assert.equal(Summary.gaps, 1);
  Assert.equal(Summary.coverage_state, "partial");
  Assert.equal(Create_World_Chart_Geometry(Series, "24h", Now).paths.length, 2);
});

Test("movers report coverage and reject missing pools, zero and non-finite counts (#9)", () => {
  const Rows = [
    { Code: "US", Count: 140 }, { Code: "IL", Count: 60 },
    { Code: "DE", Count: 0 }, { Code: "FR", Count: Number.NaN }, { Code: "ES", Count: Infinity },
  ];
  const History = [{ t: Now - 1800, n: 200, c: { US: 100, IL: 80 } }]; // no Default pool, DE missing in baseline
  const Adult = Calculate_Country_Movers(Rows, History, "Adult", Now, "recent");
  Assert.equal(Adult.Coverage.Compared, 2);
  Assert.equal(Adult.Coverage.State, "partial");
  Assert.equal(Adult.Baseline.t, Now - 1800);
  const Default = Calculate_Country_Movers(Rows, History, "Default", Now, "recent");
  Assert.equal(Default.Baseline, null);
  Assert.equal(Default.Coverage.State, "missing");
  Assert.deepEqual(Default.Rises, []);
});

Test("thirty-minute changes: zero baseline gives a difference but no percent; missing stays missing (#8/#9)", () => {
  const Rows = [{ Code: "US", Count: 50 }, { Code: "IL", Count: 10 }];
  const History = [{ t: Now - 1800, n: 5, c: { US: 0 } }];
  const Result = Calculate_Thirty_Minute_Changes(Rows, History, "Adult", Now);
  Assert.equal(Result.Changes.get("US").Difference, 50);
  Assert.equal(Result.Changes.get("US").Percent, null);
  Assert.equal(Result.Changes.has("IL"), false);
  Assert.equal(Result.Coverage.State, "partial");
});

Test("collection health deduplicates timestamps and ignores non-finite times (#9)", () => {
  const Health = Compute_Collection_Health([
    { t: Now - 1800 }, { t: Now - 1800 }, { t: Number.NaN }, { t: Infinity }, { t: Now },
  ], Now, null);
  Assert.equal(Health.Last_Time, Now);
  Assert.equal(Health.Gap_Minutes, 30);
});

Test("comparison: zero baseline is a difference with undefined percent, missing is null (#9)", () => {
  const Rows = [{ Code: "US", Count: 30, Name: "United States" }, { Code: "IL", Count: 5, Name: "Israel" }];
  const History = [{ t: Now - 1800, n: 5, c: { US: 0 } }];
  const Picked = Compare_Countries(Rows, History, "Adult", Now, "recent", ["US", "IL"]);
  Assert.equal(Picked[0].Change, 30);
  Assert.equal(Picked[0].Change_Percent, null);
  Assert.equal(Picked[1].Change, null);
  Assert.equal(Picked[1].Baseline_State, "missing");
});

Test("JSON loader honours timeout/abort, 304, HTTP errors and corrupt JSON (#7)", async () => {
  const Headers = { get: () => '"abc"' };
  const Ok = async () => ({ ok: true, status: 200, headers: Headers, json: async () => ({ schema: 1 }) });
  const Result = await Fetch_Json_With_Timeout(Ok, "./data/history.json");
  Assert.equal(Result.Etag, '"abc"');
  Assert.deepEqual(Result.Data, { schema: 1 });

  const Not_Modified = async () => ({ ok: false, status: 304, headers: Headers, json: async () => { throw new Error("no body"); } });
  Assert.equal((await Fetch_Json_With_Timeout(Not_Modified, "./x")).Not_Modified, true);

  await Assert.rejects(Fetch_Json_With_Timeout(async () => ({ ok: false, status: 503, headers: Headers }), "./x"), /HTTP 503/);
  await Assert.rejects(Fetch_Json_With_Timeout(
    async () => ({ ok: true, status: 200, headers: Headers, json: async () => { throw new SyntaxError("bad json"); } }), "./x"),
    /bad json/);

  const Hanging = (_url, { signal }) => new Promise((_resolve, reject) => {
    signal.addEventListener("abort", () => { const error = new Error("aborted"); error.name = "AbortError"; reject(error); });
  });
  await Assert.rejects(Fetch_Json_With_Timeout(Hanging, "./x", { Timeout_Ms: 10 }), /Timed out/);
});

Test("payload validators reject corrupt data and deduplicate history (#7)", () => {
  Assert.throws(() => Validate_History_Payload({ schema: 2, snapshots: [] }), /Unexpected history/);
  Assert.throws(() => Validate_History_Payload(null), /Unexpected history/);
  const Snapshots = Validate_History_Payload({ schema: 1, snapshots: [
    { t: Now, n: 5, c: { US: 5 } }, { t: Now - 60, n: 3, c: { US: 3 } }, { t: Now, n: 9, c: { US: 9 } },
    { t: "bad", n: 1, c: {} }, { t: Now - 30, n: Number.NaN, c: {} },
  ] });
  Assert.deepEqual(Snapshots.map((point) => point.t), [Now - 60, Now]);
  Assert.equal(Snapshots.at(-1).n, 9);
  Assert.throws(() => Validate_Network_Payload({ schema: 1, snapshots: [] }), /Unexpected network/);
  Assert.equal(Validate_Network_Payload({ schema: 1, snapshots: [], config_history: [] }).schema, 1);
});

Test("landing hierarchy: caveat, world trend, find-a-country, rankings, Explore further (#6)", async () => {
  const [Html, Ux, World, Ui_Css] = await Promise.all([
    Read("index.html"), Read("assets/ux.mjs"), Read("assets/world-trend.mjs"), Read("assets/ux.css"),
  ]);
  Assert.match(Html, /Source_Caveat/);
  Assert.match(Html, /not independently verified unique people/);
  Assert.match(Html, /id="Explore_Further"/);
  Assert.match(Html, /Find a country/);
  Assert.match(World, /Source_Caveat/);
  Assert.match(Ux, /\["world","Overview"\]/);
  Assert.match(Ux, /\["countries","Find a country"\]/);
  Assert.match(Ux, /\["rankings","Rankings"\]/);
  Assert.match(Ux, /"Explore further"/);
  Assert.match(Ux, /Establish_Reading_Order/);
  Assert.match(Ux, /Country_Compare", "Network_Explorer", "MatchLab", "More_Data"/);
  Assert.match(Ui_Css, /\.Source_Caveat\{/);
});

Test("phone-first table: compact columns, sticky header, drill-down, one synced search (#8)", async () => {
  const [Html, Ux_Css, Panels] = await Promise.all([Read("index.html"), Read("assets/ux.css"), Read("assets/ux-panels.mjs")]);
  Assert.match(Html, /Local clock \(live\)/);
  Assert.match(Html, /Country_Details_Button/);
  Assert.match(Html, /See activity history for/);
  Assert.match(Ux_Css, /#countries th:nth-child\(7\)/);
  Assert.match(Ux_Css, /position:sticky;top:0/);
  Assert.match(Ux_Css, /\.Country_Details_Button\{[^}]*min-width:36px/);
  // Quick search and table search write to the same input/state model.
  Assert.match(Panels, /Table_Input\.value=Input\.value/);
  Assert.match(Panels, /if\(Input\.value!==Table_Input\.value\)Input\.value=Table_Input\.value/);
});

Test("exports and optional loaders keep provenance and recovery wired (#7/#9)", async () => {
  const [Html, Insights, Network, Trends] = await Promise.all([
    Read("index.html"), Read("assets/insights.mjs"), Read("assets/network-explorer.mjs"), Read("assets/trends.mjs"),
  ]);
  Assert.match(Html, /"Baseline countries compared"/);
  Assert.match(Html, /"Data state"/);
  Assert.match(Insights, /Fetch_Json_With_Timeout/);
  Assert.match(Insights, /If-None-Match/);
  Assert.match(Network, /Fetch_Json_With_Timeout/);
  Assert.match(Network, /Retry network history/);
  Assert.match(Network, /if \(Explorer\.open\) Load_Network_Data\(\)/);
  Assert.match(Trends, /Coverage\.Compared/);
  Assert.match(Trends, /Servers disagree/);
});
