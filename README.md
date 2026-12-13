# CountryPulse

<p><img src="assets/logo.svg" width="72" height="72" alt="flingster-country-dashboard project logo"></p>


**Live dashboard:** https://royagiv.github.io/flingster-country-dashboard/

Search public Flingster-hosted activity reports. Independent dashboard, unaffiliated with Flingster/DirtyRoulette. Counts lack independent unique-user verification.

## Worldwide activity timeline (November 2026)

**Worldwide activity over time**, below summary cards, shows actual observed points for selected pool across **24 hours, 7 days or 30 days**. Break lines across >90-minute gaps. KPIs: latest count, first-to-last observed change, approximate coverage vs scheduled half-hours, including partial coverage. Live point separately marked when available. Keyboard-accessible range control and CSV export preserve timestamp, pool and saved/live provenance.

Landing order: source/pool status with a prominent provider-reported caveat → worldwide trend → find a country → rankings/movers → **Explore further** (Compare, Networks, MatchLab, Sources). Top nav: Overview, Find a country, Rankings, Movers, Explore further. Narrow phones show the country, reported count and Δ columns with a sticky header and per-row drill-down; the live local clock column is hidden on phones (full metrics stay in the CSV). Quick search and the table search write to one synced search state (and the shareable URL).

History and network JSON load with a 15s timeout/abort and ETag revalidation: a 304, offline failure or corrupt payload keeps the previous data (or the live overview) instead of breaking the page, and Network Explorer offers an explicit retry. Network history is still fetched only when its panel is opened. Measured 2026-12-13: `data/history.json` 6,962,723 B raw / 1,798,902 B gzip, `data/network.json` 3,007,094 B raw / 591,333 B gzip — network bytes are never paid by landing visitors. Cold/warm/throttled load timings and main-thread cost are recorded in [PERFORMANCE.md](PERFORMANCE.md).

Every trend now states its coverage: movers and the country table show the baseline timestamp, how many countries actually had a comparable baseline, and whether the result is missing/partial/stale; the worldwide panel labels live vs saved, partial coverage and stale latest readings. Replica disagreement is flagged next to the trends. Missing baselines are shown as missing — never as zero change — and gaps are not connected.

**Regression checks:** `node --test tests/*.test.mjs` for deterministic tests. Install `npm install --no-save --no-package-lock playwright@1.57.0` and `npx playwright install chromium`, then `node scripts/browser-smoke.mjs` for separate local-fixture browser suite. GitHub Actions runs both on user-facing changes; 30-minute data-only commits skip browser tests.

## Dashboard

- **Adult**, **Default**, or **Combined** technical pools. Adult is the pool used by both tested Flingster and DirtyRoulette pages. The Default pool's site ownership is unknown; Combined is a provider-reported query (`room=Adult,Default`), **not** an arithmetic sum or verified distinct-user total.
- The first country card uses the country detected for your connection. You can choose a country manually in this browser. Select the card to open its activity history.
- Country rankings, top 10/25/50/all, search, sort, CSV export, and pinning countries.
- Rising/falling country cards with absolute and relative changes over the latest saved snapshot, 1 hour, 24 hours, or 7 days. Comparisons always remain **within the same pool**. Low counts (under 25) are excluded from mover rankings to avoid misleading swings.
- Click countries for saved hourly patterns, activity history, cross-pool **last-saved** counts, and weekday versus weekend averages as sufficient data accumulates.
- Reported membership with day-over-day change after a comparable full day of data; interest-tag names (not per-tag participation counts).
- Data-quality notes identify suspicious multiple-of-seven and multiple-of-twelve patterns and repeated saved snapshots. Flags indicate uncertainty, not proof of intentional inflation.
- An expandable research section contains September 2026 **estimated website visits** from Semrush and links to the historical DirtyRoulette research archive. Website traffic is distinct from simultaneous chat activity.

## CountryPulse 4: provenance and matching tools

- The ranking defaults to **Top 25**, uses a bounded scroll area, has **Show all**, and no longer stretches to the height of the neighboring trend card.
- In a country drawer, **Highest observed** includes the latest live reading plus saved peaks for the selected period, so it can never be lower than **Reported now**. The recorded average still uses saved history only.
- **Server consistency** compares up to three publicly accessible hosts (rest, rest2, and api) for Adult and Default, and stores bounded total/member-count summaries alongside new 30-minute snapshots. Replica failures are nonfatal. These hosts may share backend infrastructure and do not establish independently verified unique users.
- **Member growth** is withheld when host totals disagree, the current counter differs too much from the last check, or no valid prior-day cross-check exists.
- The expandable research area has historical 2026 Semrush website and device estimates, the 2021 DirtyRoulette study, and specialized page shortcuts. These are separate from live pool statistics.
- **Interest checker** uses the previously observed October 2026 accepted/rejected tags only, clearly indicating that it is not real-time validation. Unseen tags remain unknown.
- **MatchLab** optionally records anonymous session settings, duration, connection counts and worthwhile matches solely in your browser local storage. Data is not uploaded. Recommendations require at least two sessions and 30 minutes per interest.

## Centered country explorer and population context

Click country for centered keyboard-accessible modal: provider count, recent average, saved peak, historical activity. Two chart columns on desktop, one on mobile.

Small context line compares reported online count with latest World Bank population as percentage and reported count per million. No measured Flingster penetration; numbers may include shared partner activity.

Source-labeled **hypothetical gender/couples calculator**:

- **Flingster review:** DatingScout October 2026, 70% men/30% women, couples unknown.
- **DirtyRoulette review:** Monkey App Alternatives, 85% men/15% women, weak unverified method.
- **Tinder example:** SwipeStats 2026, 67% men/33% women, different platform.
- **Custom assumptions:** edit women/couples shares; men = remainder.

0% couples is a default assumption. Outputs are illustrative. Public country-specific gender counts unavailable.

Compare country share within separate Adult and Default pools. No inference of gender, tag demand or distinct audiences. Shared tag suggestions give no verified popularity ranking and omit some valid interests.

[World Bank Population, total](https://data.worldbank.org/indicator/SP.POP.TOTL) refreshes roughly monthly through existing GitHub Actions collector. Show unavailable when official population is missing.

## Network Explorer and response identity

Expandable **Network Explorer**: Flingster, DirtyRoulette, Chatrandom, Camsurf, Shagle, Camgo, Chatspin.

- Six validated activity feeds. DirtyRoulette is **shared Flingster Adult-feed alias**.
- Compare Default and provider Combined (technical room: Default,Adult) per brand. Overlap possible; never sum as unique people.
- Group exact country snapshots by SHA-256. Similar totals alone prove no identity.
- Existing 30-minute workflow captures compact network snapshots. Daily verified config snapshots cover selected flags, premium labels, token settings and interest suggestions; ignore volatile visitor-region IDs/member counters for change detection.
- Require known app name, expected brand identity, valid worldwide-country sum and metadata beyond three-member fallback. onlineCountries JSON reports ALL:0; identity/metadata only, never live count.
- Unreachable brand → unavailable. Optional collector preserves verified Flingster history and never force-pushes concurrent changes.
- Chatspin reward settings prove neither redemption nor free gender filters. Historic visit estimates are separate from live counts.

Shared data cannot establish common queue or independent brand populations. No verified live gender, interest or waiting-user totals.

## UX resilience and comparison

- The home view falls back to the **latest validated saved reading per selected pool** if the live Flingster iframe cannot respond. Fallback data can come from the last published GitHub history snapshot or a small browser-local country-count cache. Saved data is always labeled **Saved**, with an age and exact observation time; it is never presented as live.
- Live retry state is independent from chart/table data availability. Transient failures preserve country search, rankings, CSV and country-detail access. If neither saved nor live data exists, both chart and table show **Data unavailable** with nearby retry controls, not contradictory loading/no-results messages.
- Automatically retry failed live requests with bounded 15/30/60/120-second delays. Do not create an additional server, agent or scheduled monitor; the existing collector remains authoritative for historical snapshots.
- A smaller hero, sticky sections navigation, immediate country search, saved-versus-live status, copyable filtered URL and browser-local view preset help users reach data more quickly.
- An optional **2–4 country comparison** shares pool and time range, showing reported online totals, share of the selected pool and changes only when a properly aligned historical baseline exists. No missing trend values are invented. The existing best-hours country popup now explicitly labels its time-planning confidence/sample coverage.
- The seven-brand Network Explorer also has an optional compact table; shared snapshots remain grouped and **are never summed** as distinct people.
- MatchLab country choices come from the local World Bank country directory with a small built-in fallback and an Unknown choice, not from live chat data. Pause/resume, undo, JSON backup/import and a disabled-empty clear action preserve local-only ownership and avoid claiming fabricated sessions. Pause durations are excluded from good-matches-per-hour calculations.
- Interest validation handles an empty field as **Enter an interest to check.** Existing historically accepted/rejected results remain clearly labeled as historical.

These are UI changes to provider-reported statistics; they do not change the underlying public counts or provide live gender, couples or interest-popularity data.

## Rich history, local clocks and best-hour confidence

- Clicking a country opens a centered modal. **Live or saved reported activity** remains the primary statistic.
- **Daily summary** opens first for 7, 30 and 45 days. Each date in the selected timezone shows its observed low, high, average and number of saved readings. Dates with no readings remain visible.
- **Individual readings** opens first for the last 24 hours. Inspect the exact count, time and change by pointer, touch or keyboard (Left, Right, Home and End). Shading marks gaps longer than 90 minutes. Either view can export the selected country and pool’s raw readings as CSV.
- **24-hour hour-of-day view:** all 24 bins remain visible, even if there are too few data points for a recommendation. Tap/hover/focus to see average, minimum, maximum, sample count and distinct observed days. Filter all days, weekdays or weekends. Only repeated observations across days qualify for best-time suggestions, and confidence labels remain preliminary until sample and time coverage improve.
- **Your time** is the default for daily history and best hours. Switch to **Country time** to use a representative city in the selected country, or choose **UTC**. The popup remembers the time mode in this browser. Day and hour groupings follow the selected timezone, including daylight-saving changes.
- **Evidence-ranked gender scenarios:** on a fresh browser the default is **Official data not published**, displaying no invented numbers. The user can explicitly select a Flingster-specific third-party estimate, a broad online-dater survey, two imperfect Tinder-derived scenarios, a low-confidence DirtyRoulette claim, or custom assumptions. Sources and their methodological limitations are displayed beside each option. Couples are not measured in any supplied source and default zeros in scenarios are *only assumptions*.
- Scenarios and shared pool comparisons are in separate, collapsed disclosures so actual activity history occupies the prominent space.

### Methodology and source caveats

Flingster/DirtyRoulette's public feeds do **not** report verified live gender, couples, waiting-to-match or interest-tag population counts. Source-specific ratios must not be presented as current country populations. The Flingster review from [DatingScout](https://www.datingscout.com/flingster/review) reports 70/30 without a disclosed sample method; a [DatingScout broader survey](https://www.datingscout.sg/online-dating-statistics) gives 70.9%/27.4% plus 1.7% not accounted for. [SwipeStats' Tinder profiles](https://www.swipestats.io/blog/tinder-statistics) are voluntary uploads, not Flingster participants. Different reports from SwipeStats even report different gender proportions and must not be conflated. There is no valid official country-level proportion.

The collector still runs on the existing scheduled GitHub workflow. Gaps in the source are shown honestly—do not backfill missed half-hours by linear interpolation or infer missing users.

## Reliable historical collection and richer country table

### Automatic collection (independent of the browser)

Browser checks provider every 60 seconds for display only. Existing `collect-and-deploy.yml` workflow alone writes historical `data/history.json`.

2026-10-22 audit: fallback cron `7,37 * * * *` missed events (15 readings in ~35 hours). Always-on M4 LaunchAgent `com.royagiv.countrypulse.dispatch` now requests existing `workflow_dispatch` at **:27/:57** even with dashboard closed. No M4 clone/rewrite/deploy or token in script. Workflow remains authoritative collector/publisher.

Recovery files: `ops/countrypulse-dispatch.sh`, `ops/com.royagiv.countrypulse.dispatch.plist`. M4 paths:

- `~/Library/Application Support/CountryPulse/dispatch-workflow.sh`
- `~/Library/LaunchAgents/com.royagiv.countrypulse.dispatch.plist`
- `~/Library/Logs/CountryPulse/dispatch-out.log` and `dispatch-error.log`

Inspect `launchctl list com.royagiv.countrypulse.dispatch`. Needs powered/logged-in M4 user with existing `gh` auth and available Actions runners. AC power reports `sleep 0`. GitHub or Mac outage delays collection; 48 daily captures are unguaranteed.

Reject dispatch within 20 minutes of recent success. Collector separately rejects reading within 25 minutes or same half-hour. Workflow uses non-canceling concurrency and non-force push. Manual M4 dispatch 2026-10-22 passed capture and deploy.

Reject inconsistent totals/duplicate countries without corrections. Try ≤3 allowlisted hosts per pool. Save validated Adult if secondary pools unavailable. Persistent invalidity raises visible warning; deploy may still use last trusted data. Verify new sample via freshness badge and collector step, independently of deployment success.

### Country table columns

Columns include **Δ users (~30m)**, **Δ %**, representative current local time, reported counts and global share. Compare valid same-pool baseline 18–42 minutes earlier. Dash = missing valid baseline/country, never zero change. Tooltip shows actual elapsed minutes, previous count and baseline timestamp. Sort gains/drops.

Use representative-city IANA zone (e.g. New York for United States). Refresh live clocks every visible minute, independently of activity timestamps. Country popup covers multiple zones in more detail.

CSV includes delta, percent, representative city/time, exact observation/comparison timestamps and elapsed minutes. Collection-health badge shows last save age/gap and late warning. Never fabricate missing samples.

## Collection

The existing [CountryPulse · Capture and publish](.github/workflows/collect-and-deploy.yml) GitHub Actions workflow runs on the `7,37 * * * *` schedule and on repository pushes. GitHub schedules may be late or skipped. Its collector fetches validated Adult, Default and Combined responses, preserves historic Adult-only snapshots, and stores a rolling 45 days in `data/history.json`.

Each history record retains the original compatible Adult format (`t`, `n`, `c`); newer records also contain `rooms.Default`, `rooms.Combined`, and optional `members` and `tags`. Missing historic pool measurements are **never inferred**.

Only the collector writes `data/history.json` in scheduled deployments. GitHub actions commits are non-force; concurrent main changes fail safely rather than overwriting them. Each run builds and deploys the full static page. Pages is configured to use **GitHub Actions** as its deployment source.

**Tests:** `node --test tests/*.test.mjs`

**Manual sample:** `node scripts/collect.mjs` (skips samples within 25 minutes of the latest saved reading).

## Interpretation

Flingster and DirtyRoulette currently use the same Adult country statistics source; those figures do **not** separate websites or genders. The Default pool's origin is unknown. Reported total membership is not additive across pools.

Unusual repeated multiples of 7 and 12 are strong evidence of numerical adjustment or coarse scaling. Country counts, trends, averages, and forecasts should remain explicitly marked **provider-reported estimates**.

Historical chart comparisons and peak-hour conclusions improve only after enough saved samples and multiple days of coverage. No fabricated values are displayed for missing data.

### Collection recovery and isolation

Scheduled capture runs deterministic core collector tests before live reads. Code changes run UI/optional-network tests separately. Partial brand unavailability is nonfatal. Commit primary history before optional network/population refresh. Day comparison needs aligned same-pool prior day; never label stale saved comparison as yesterday's live change. Report selected-pool health; leave gaps unfilled.

### Dashboard productivity tools

- Quick country search supports accent-insensitive suggestions, current counts, arrow keys, Enter, Escape and the / or Ctrl/Cmd+K shortcut. Country details can be shared directly using a country-and-pool URL.
- Pinned countries show latest reported counts and comparable half-hour changes; the country modal retains its identity and close control while scrolling and offers section shortcuts.
- Expand Collection health for all three pools: 48 completed UTC half-hour slots and seven-day coverage, with local-time tooltips. Missing samples are not zeroes; previous browser-only observations are never counted as scheduled history.
- Compare 2–4 countries across 24 hours, 7 days or 30 days, using one shared count or world-share scale, separate line styles, real saved timestamps, gap breaks, averages, peaks and CSV export. Missing country observations are omitted, never interpolated.

- Country rankings support minimum-count filtering and population-adjusted sorting (reported per million, not verified prevalence). Export view CSV follows the displayed filters and sorting and includes pool, provenance and population context.
