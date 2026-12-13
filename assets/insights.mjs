import { Aggregate_Hourly, Compare_Day_Over_Day, Calculate_Observed_Peak } from "./insights-utils.mjs";
import { Get_Pool_Snapshots, Get_Pool_Reading, Calculate_Weekend_Average } from "./trends-utils.mjs";
import { Age_Label } from "./reliability-utils.mjs";
import { Calculate_Thirty_Minute_Changes, Compute_Collection_Health } from "./country-table-metrics.mjs";
import { Get_Country_Time_Zones } from "./country-timezones.mjs";
import { Render_Country_Clocks, Refresh_Country_Clocks, Render_Interactive_History, Render_Interactive_Hours } from "./history-explorer.mjs";
import { Fetch_Json_With_Timeout, Validate_History_Payload } from "./data-loading.mjs";

const Format_Number = new Intl.NumberFormat("en-US");
const Browser_Timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const Timezone_Key = "country-pulse-timezone-v1";
const Favorites_Key = "country-pulse-favorites-v1";
const Historical_Url = "./data/history.json";
const History_Strip = document.createElement("section");
const Drawer_Backdrop = document.createElement("div");
const Country_Drawer = document.createElement("aside");
const Country_Table = document.getElementById("Country_Table");
const Top_Chart = document.getElementById("Top_Chart");
let Historical_Snapshots = [];
let Selected_Pool = "Adult";
let Current_Countries = [];
let Current_Total = 0;
let Selected_Country_Code = null;
let Last_Selected_Focus = null;
let Selected_Period = 7;
let Selected_Timezone = "local";
let Selected_Country_Zone = null;
let Selected_Day_Filter = "all";
let History_Ready = false;
let History_Etag = null;
let History_Loading = false;
let Favorite_Country_Codes = [];

try {
  const Saved_Mode = localStorage.getItem(Timezone_Key);
  if (["country", "utc"].includes(Saved_Mode)) Selected_Timezone = Saved_Mode;
  const Saved_Favorites = JSON.parse(localStorage.getItem(Favorites_Key) || "[]");
  if (Array.isArray(Saved_Favorites)) Favorite_Country_Codes = Saved_Favorites.filter((Country_Code) => typeof Country_Code === "string" && /^[A-Z]{2}$/.test(Country_Code)).slice(0, 15);
} catch (Error_Object) {
  Favorite_Country_Codes = [];
}

function Country_Name(Country_Code) {
  if (Country_Code === "XK") return "Kosovo";
  try {
    const Name = new Intl.DisplayNames(["en"], { type: "region" }).of(Country_Code);
    return Name === Country_Code ? Country_Code : Name;
  } catch (Error_Object) { return Country_Code; }
}

function Country_Flag(Country_Code) {
  if (Country_Code === "XK") return "🌍";
  return /^[A-Z]{2}$/.test(Country_Code) ?
    String.fromCodePoint(...[...Country_Code].map((Character) => 127397 + Character.charCodeAt(0))) : "🌍";
}

function Set_Text(Element_Id, Value) {
  const Element = document.getElementById(Element_Id);
  if (Element) Element.textContent = Value;
}

function Render_Favorites() {
  const Container = document.getElementById("Pinned_Rows");
  if (!Container) return;
  Container.replaceChildren();
  if (!Favorite_Country_Codes.length) {
    const Hint = document.createElement("span");
    Hint.className = "Pinned_Hint";
    Hint.textContent = "☆ Open a country and pin your favorites";
    Container.append(Hint);
    return;
  }
  const Reading=window.CountryPulse_Data;
  const Matching=Reading?.Room===Selected_Pool?Reading:null;
  const Changes=Matching?Calculate_Thirty_Minute_Changes(Matching.Country_Rows,Historical_Snapshots,
    Selected_Pool,Matching.Observed_At).Changes:new Map();
  for (const Country_Code of Favorite_Country_Codes) {
    const Button = document.createElement("button");
    Button.type = "button";
    Button.className = "Pinned_Row";
    const Name=document.createElement("span");
    Name.textContent=Country_Flag(Country_Code)+" "+Country_Name(Country_Code);
    const Count=document.createElement("strong");
    const Current=Matching?.Country_Rows.find(Row=>Row.Code===Country_Code);
    Count.textContent=Current?Format_Number.format(Current.Count):"—";
    const Change=Changes.get(Country_Code);
    Button.append(Name,Count);
    if(Change){
      const Delta=document.createElement("small");
      Delta.textContent=(Change.Difference>0?"+":"")+Format_Number.format(Change.Difference);
      Delta.dataset.direction=Change.Difference>0?"up":Change.Difference<0?"down":"flat";
      Button.append(Delta);
    }
    Button.title=(!Current?"No current reading":Matching?.Observation_Mode==="live"?"Live reported":Matching?.Observation_Mode==="previous"?"Previous live":"Saved")+
      " · "+Selected_Pool+(Change?" · change vs comparable half-hour reading":" · no half-hour comparison");
    Button.setAttribute("aria-label",Name.textContent+" · "+Count.textContent+(Change?" · change "+Change.Difference:""));
    Button.addEventListener("click", () => Open_Country(Country_Code));
    Container.append(Button);
  }
}

function Save_Favorites() {
  try { localStorage.setItem(Favorites_Key, JSON.stringify(Favorite_Country_Codes)); }
  catch (Error_Object) { /* Local storage can be disabled by the browser. */ }
  Render_Favorites();
  Update_Star();
}

function Update_Star() {
  const Button = document.getElementById("Insight_Star");
  if (!Button || !Selected_Country_Code) return;
  const Is_Pinned = Favorite_Country_Codes.includes(Selected_Country_Code);
  Button.dataset.pinned = String(Is_Pinned);
  Button.textContent = Is_Pinned ? "★" : "☆";
  Button.title = Is_Pinned ? "Unpin country" : "Pin country for quick access";
  Button.setAttribute("aria-label", Button.title);
  Button.setAttribute("aria-pressed",String(Is_Pinned));
}

function Toggle_Favorite() {
  if (!Selected_Country_Code) return;
  if (Favorite_Country_Codes.includes(Selected_Country_Code)) {
    Favorite_Country_Codes = Favorite_Country_Codes.filter((Country_Code) => Country_Code !== Selected_Country_Code);
  } else {
    Favorite_Country_Codes = [...Favorite_Country_Codes, Selected_Country_Code].slice(-15);
  }
  Save_Favorites();
}

function Format_Range_Time(Hour) {
  const Hour_End = (Hour + 1) % 24;
  return String(Hour).padStart(2, "0") + ":00–" + String(Hour_End).padStart(2, "0") + ":00";
}

function Date_Short(Timestamp) {
  return new Date(Timestamp * 1000).toLocaleDateString([], { month: "short", day: "numeric" });
}

function Set_Timezone(Mode) {
  Selected_Timezone = Mode;
  try { localStorage.setItem(Timezone_Key, Mode); }
  catch { /* The choice still applies for this session. */ }
  Render_Country();
}

function Update_Zone_Controls() {
  const Mode = Selected_Timezone === "country" && !Selected_Country_Zone ? "local" : Selected_Timezone;
  const Zone = Mode === "country" ? Selected_Country_Zone : Mode === "utc" ? "UTC" : Browser_Timezone;
  const City = (Name) => Name.split("/").at(-1).replaceAll("_", " ");
  const Controls = document.getElementById("Insight_Timezone");
  for (const Input of Controls.querySelectorAll("input")) {
    Input.checked = Input.value === Mode;
    Input.disabled = Input.value === "country" && !Selected_Country_Zone;
  }
  Set_Text("Insight_Local_City", City(Browser_Timezone));
  Set_Text("Insight_Country_City", Selected_Country_Zone ? City(Selected_Country_Zone) : "Unavailable");
  Set_Text("Insight_Hours_Label", Mode === "utc" ? "UTC" :
    (Mode === "local" ? "Your time" : "Country time") + " · " + City(Zone));
  return Zone;
}

function Render_Trend(Samples, Zone) {
  const Container = document.getElementById("Insight_Trend");
  const Label = document.getElementById("Insight_Trend_Labels");
  // Preserve the isolated-sample warning; a single point is never a trend.
  if(Samples.length === 1) Container.classList.add("Single");
  else Container.classList.remove("Single");
  Render_Interactive_History({
    Container,Labels:Label,Samples,Country_Code:Selected_Country_Code,
    Pool:Selected_Pool,Zone,Days:Selected_Period,
  });
}

function Render_Hours(Insight, Zone) {
  const Peaks = document.getElementById("Insight_Peaks");
  const Grid = document.getElementById("Insight_Hours");
  const Result=Render_Interactive_Hours({
    Peaks,Grid,Samples:Insight.Samples,Zone,Day_Filter:Selected_Day_Filter,
    Country_Code:Selected_Country_Code,
  });
  if(Result){
    Grid.classList.toggle("Insufficient", Result.Confidence === "limited");
    const Best = Result.Best_Hours[0];
    const Day_Label = Selected_Day_Filter === "all" ? "" : Selected_Day_Filter === "weekend" ? " · weekends" : " · weekdays";
    Set_Text("Planner_Label", "Best observed hour" + Day_Label);
    Set_Text("Planner_Hour", Best ? Format_Range_Time(Best.Hour) : "More history needed");
    Set_Text("Planner_Evidence", Best ?
      document.getElementById("Insight_Hours_Label").textContent + " · " +
      Format_Number.format(Best.Average) + " avg · " + Best.Distinct_Days + " days sampled" :
      Result.Sample_Count + " readings across " + Result.Coverage_Days +
      (Result.Coverage_Days === 1 ? " day" : " days"));
    Set_Text("Insight_Quality",Result.Confidence==="good"?
      "Strongest available estimate from "+Result.Sample_Count+" readings on "+
      Result.Coverage_Days+" days. Still provider-reported, not verified people." :
      Result.Confidence==="emerging"?
      "Early repeat pattern from "+Result.Sample_Count+" readings across "+
      Result.Coverage_Days+" days. Treat recommendations as preliminary." :
      "Only "+Result.Sample_Count+" readings on "+Result.Coverage_Days+
      " days · "+Result.Coverage_Hours+"/24 hourly windows covered. No reliable peak-time claim yet.");
  }
}
function Render_Country() {
  if (!Selected_Country_Code) return;
  const Country = Current_Countries.find((Item) => Item.Code === Selected_Country_Code);
  const Timezone = Update_Zone_Controls();
  window.CountryPulse_Insight_Zone=Timezone;
  const Now = Math.floor(Date.now() / 1000);
  const Period_Snapshots = Historical_Snapshots.filter(({ t }) => t >= Now - Selected_Period * 86400 && t <= Now + 60);
  const Pool_Snapshots = Get_Pool_Snapshots(Period_Snapshots, Selected_Pool);
  const Insight = Aggregate_Hourly(Pool_Snapshots, Selected_Country_Code, Timezone, Selected_Period, Now);
  const Percentage = Country && Current_Total ? (Country.Count / Current_Total * 100).toFixed(2) + "% of worldwide feed" : "No current reading";
  Set_Text("Insight_Flag", Country_Flag(Selected_Country_Code));
  Set_Text("Insight_Name", Country_Name(Selected_Country_Code));
  Set_Text("Insight_Code", Selected_Country_Code + " · " + Selected_Pool + " · " + Percentage);
  Set_Text("Insight_Now", Country ? Format_Number.format(Country.Count) : "—");
  const Mode=window.CountryPulse_Data?.Observation_Mode;
  const Current_Time=window.CountryPulse_Data?.Observed_At;
  Set_Text("Insight_Now_Source", Country ?
    (Mode==="live"?"Live feed":Mode==="previous"?"Previous live reading":"Saved reading")+
      (Number.isSafeInteger(Current_Time)?" · "+Age_Label(Current_Time,Now):"") : "No current reading");
  Set_Text("Insight_Sticky_Name", Country_Flag(Selected_Country_Code)+" "+Country_Name(Selected_Country_Code));
  Set_Text("Insight_Sticky_Value", Country?Format_Number.format(Country.Count)+" · "+Selected_Pool:Selected_Pool+" · no current reading");
  Set_Text("Insight_Average", Insight.Average_Count === null ? "—" : Format_Number.format(Insight.Average_Count));
  // A live reading can exceed the most recently saved high; show a comparable peak.
  const Peak_With_Live = Calculate_Observed_Peak(Country?.Count, Insight.Maximum_Count);
  Set_Text("Insight_Peak", Peak_With_Live === null ? "—" : Format_Number.format(Peak_With_Live));
  document.getElementById("Insight_Peak").dataset.livePeak =
    String(Country && Country.Count >= (Insight.Maximum_Count ?? 0));
  const Peak_Foot = document.getElementById("Insight_Peak").closest(".Insight_Stat")
    .querySelector(".Insight_Stat_Foot");
  Peak_Foot.textContent = "Saved history + latest "+(
    window.CountryPulse_Data?.Observation_Mode==="live"?"live":"reported")+" observation";
  const Last_Sample = Insight.Samples.at(-1);
  const Age_Minutes = Last_Sample ? Math.max(0, Math.floor((Now - Last_Sample.t) / 60)) : null;
  const History_Status = Age_Minutes === null ? "no saved readings in this period" :
    Age_Minutes > 65 ? "collection delayed · last saved " +
      (Age_Minutes >= 1440 ? Math.floor(Age_Minutes / 1440) + "d ago" :
        Math.floor(Age_Minutes / 60) + "h " + Age_Minutes % 60 + "m ago") :
    "last saved " + Age_Minutes + "m ago";
  Set_Text("Insight_Chart_Subtitle", Insight.Sample_Count + " saved readings · " +
    Insight.Observation_Days + " days observed · " + History_Status);
  const Observed_At = window.CountryPulse_Data?.Observed_At;
  const Current_Observation = Country && Number.isSafeInteger(Observed_At) &&
    Observed_At >= Now - 65 * 60 && Observed_At <= Now + 60 ?
    { t: Observed_At, c: { [Selected_Country_Code]: Country.Count } } : null;
  const Day_Change = Current_Observation ? Compare_Day_Over_Day(
    Get_Pool_Snapshots(Historical_Snapshots, Selected_Pool),
    Selected_Country_Code, Current_Observation) : null;
  Set_Text("Insight_Day_Change", Day_Change === null ? "No comparable reading from yesterday" :
    ((Day_Change > 0 ? "+" : "") + Day_Change + "% vs same time yesterday"));

  const Coverage_Target = Selected_Period * 48;
  const Coverage = Math.min(100, Math.round(Insight.Sample_Count / Coverage_Target * 1000) / 10);
  const Coverage_Bar = document.getElementById("Insight_Coverage_Bar");
  Coverage_Bar.style.width = Coverage + "%";
  Set_Text("Insight_Coverage", Coverage + "% coverage of selected period · " + Insight.Sample_Count + " readings");
  const Clock_Container=document.getElementById("Insight_Clocks");
  if(Clock_Container){
    Render_Country_Clocks(Clock_Container,Selected_Country_Code,
      Selected_Timezone === "country" ? Selected_Country_Zone : null,(Next_Zone)=>{
        Selected_Country_Zone = Next_Zone;
        Set_Timezone("country");
        Clock_Container.querySelector('.Clock_Chip[data-selected="true"]')?.focus();
      });
  }
  Render_Trend(Insight.Samples, Timezone);
  Render_Hours(Insight, Timezone);
  window.dispatchEvent(new CustomEvent("countrypulse:insight-render",{
    detail:{Zone:Timezone,Country_Code:Selected_Country_Code,Day_Filter:Selected_Day_Filter},
  }));
  const Weekend_Data = Calculate_Weekend_Average(Period_Snapshots, Selected_Country_Code, Selected_Pool, Timezone);
  Set_Text("Insight_Weekend", Weekend_Data ?
    "Weekdays avg " + Format_Number.format(Weekend_Data.Weekday) +
    " · Weekends avg " + Format_Number.format(Weekend_Data.Weekend) + " (" + Timezone.replaceAll("_", " ") + ")" :
    "Weekday vs weekend analysis starts after more days are recorded.");
  const Comparison = document.getElementById("Insight_Pool_Compare");
  Comparison.replaceChildren();
  const Latest_Pool_Snapshot = Historical_Snapshots.slice().reverse().find((Snapshot) =>
    Snapshot.rooms?.Default?.c && Snapshot.rooms?.Combined?.c);
  for (const Pool_Name of ["Adult", "Default", "Combined"]) {
    const Reading = Latest_Pool_Snapshot && Get_Pool_Reading(Latest_Pool_Snapshot, Pool_Name);
    const Entry = document.createElement("div");
    Entry.className = "Insight_Pool_Cell";
    const Label = document.createElement("label");
    Label.textContent = Pool_Name;
    const Value = document.createElement("strong");
    Value.textContent = Reading && Number.isSafeInteger(Reading.c[Selected_Country_Code]) ?
      Format_Number.format(Reading.c[Selected_Country_Code]) : "—";
    Entry.append(Label, Value);
    Comparison.append(Entry);
  }
  Set_Text("Insight_Pool_Time", Latest_Pool_Snapshot ?
    "Last saved across pools · " + new Date(Latest_Pool_Snapshot.t * 1000).toLocaleString() :
    "Cross-pool comparisons begin with the first new multi-pool snapshot.");
  Update_Star();
}

function Open_Country(Country_Code) {
  if (!/^[A-Z]{2}$/.test(Country_Code)) return;
  if(Country_Drawer.hidden)Last_Selected_Focus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  if(Selected_Country_Code!==Country_Code){
    Selected_Country_Zone=Get_Country_Time_Zones(Country_Code)[0]?.Zone||null;
  }
  Selected_Country_Code = Country_Code;
  Country_Drawer.hidden = false;
  Country_Drawer.scrollTop = 0;
  Drawer_Backdrop.hidden = false;
  document.body.classList.add("Insight_Drawer_Open");
  Render_Country();
  window.dispatchEvent(new CustomEvent("countrypulse:country-open", { detail: { Code: Country_Code } }));
  document.getElementById("Insight_Close").focus();
}

function Close_Country() {
  Country_Drawer.hidden = true;
  Drawer_Backdrop.hidden = true;
  document.body.classList.remove("Insight_Drawer_Open");
  Selected_Country_Code = null;
  if (Last_Selected_Focus?.isConnected) Last_Selected_Focus.focus();
}

function Update_History_Status() {
  if (!History_Ready) return;
  const Element = document.getElementById("History_Coverage");
  if (!Historical_Snapshots.length) {
    Element.textContent = "No saved history yet · automatic collection is scheduled";
    return;
  }
  const Health=Compute_Collection_Health(Historical_Snapshots,Math.floor(Date.now()/1000),Selected_Pool);
  const Samples=Get_Pool_Snapshots(Historical_Snapshots,Selected_Pool);
  const Beacon=History_Strip.querySelector(".History_Beacon");
  Beacon.dataset.status=Health.Status;
  Element.textContent=Health.Last_Time ?
    Selected_Pool+" · "+Format_Number.format(Samples.length)+" saved · last "+Age_Label(Health.Last_Time)+
      (Health.Status==="late"?" · collection delayed":"") :
    Selected_Pool+" · no saved observations";
}

async function Load_History() {
  if (History_Loading) return;
  History_Loading = true;
  try {
    const Result = await Fetch_Json_With_Timeout(globalThis.fetch, Historical_Url, {
      Headers: History_Etag ? { "If-None-Match": History_Etag } : {},
    });
    if (Result.Not_Modified) {
      History_Ready = true;
      window.dispatchEvent(new CustomEvent("countrypulse:history", { detail: { Historical_Snapshots } }));
      Update_History_Status();
      return;
    }
    if (Result.Etag) History_Etag = Result.Etag;
    Historical_Snapshots = Validate_History_Payload(Result.Data);
    History_Ready = true;
    window.CountryPulse_History = Historical_Snapshots;
    window.dispatchEvent(new CustomEvent("countrypulse:history", { detail: { Historical_Snapshots } }));
    Update_History_Status();
    Render_Favorites();
    if (Selected_Country_Code) Render_Country();
  } catch (Error_Object) {
    // Timeout, offline or corrupt JSON: keep any previous history and the live overview.
    const Element = document.getElementById("History_Coverage");
    Element.textContent = Historical_Snapshots.length ? "Showing previous history · refresh later" :
      "History temporarily unavailable · live counts still work";
    window.dispatchEvent(new CustomEvent("countrypulse:history-failed"));
  } finally {
    History_Loading = false;
  }
}

function Create_Interface() {
  const Badge = document.querySelector(".Content_Grid .Panel_Head .Tiny_Tag");
  if (Badge) {
    const Label = document.createElement("label");
    Label.className = "Top_Limit_Control";
    Label.textContent = "Show ";
    const Select = document.createElement("select");
    Select.id = "Top_Limit";
    Select.setAttribute("aria-label", "Number of top countries in chart");
    for (const [Value, Text] of [["10", "Top 10"], ["25", "Top 25"], ["50", "Top 50"], ["1000", "All countries"]]) {
      const Option = document.createElement("option");
      Option.value = Value;
      Option.textContent = Text;
      Select.append(Option);
    }
    Select.addEventListener("change", () => window.dispatchEvent(new Event("countrypulse:chart-limit")));
    Label.append(Select);
    Badge.replaceWith(Label);
    Select.value = "25";
    const Chart_Footer = document.createElement("div");
    Chart_Footer.className = "Chart_Count_Foot";
    const Chart_Info = document.createElement("span");
    Chart_Info.id = "Top_Chart_Info";
    Chart_Info.textContent = "Showing more countries · scroll to explore";
    const Show_All = document.createElement("button");
    Show_All.type = "button";
    Show_All.textContent = "Show all";
    Show_All.addEventListener("click", () => {
      Select.value = "1000";
      // Reuse the actual select-change event so the chart AND count label stay synchronized.
      Select.dispatchEvent(new Event("change"));
    });
    Chart_Footer.append(Chart_Info, Show_All);
    Top_Chart.after(Chart_Footer);
    const Update_Footer = () => {
      const Latest = window.CountryPulse_Data;
      const Total = Latest?.Country_Rows?.length || 0;
      const Displayed = Math.min(Number(Select.value), Total);
      Chart_Info.textContent = Total ? "Showing " + Displayed + " of " +
        Total + " countries · scroll for more" :
        document.getElementById("Status")?.dataset.state==="error" ?
        "Data unavailable · retry the feed" : "Waiting for country data";
      Show_All.hidden = !Total || Displayed >= Total;
    };
    Select.addEventListener("change", Update_Footer);
    window.addEventListener("countrypulse:data", Update_Footer);
    window.addEventListener("countrypulse:observation", Update_Footer);
    window.dispatchEvent(new Event("countrypulse:chart-limit"));
  }

  History_Strip.className = "History_Strip";
  History_Strip.innerHTML = '<div class="History_Identity"><span class="History_Beacon" aria-hidden="true"></span><strong>Activity history</strong><span class="History_Coverage" id="History_Coverage">Loading saved snapshots…</span></div><div class="Pinned_Rows" id="Pinned_Rows"></div>';
  document.querySelector(".Stats").insertAdjacentElement("afterend", History_Strip);

  Drawer_Backdrop.className = "Insight_Backdrop";
  Drawer_Backdrop.hidden = true;
  Country_Drawer.className = "Insight_Drawer";
  Country_Drawer.hidden = true;
  Country_Drawer.tabIndex = -1;
  Country_Drawer.setAttribute("role", "dialog");
  Country_Drawer.setAttribute("aria-modal", "true");
  Country_Drawer.setAttribute("aria-labelledby", "Insight_Name");
  Country_Drawer.innerHTML =
    '<div class="Insight_Inner">' +
      '<div class="Insight_Top"><div class="Insight_Eyebrow">COUNTRY ACTIVITY · HISTORY</div><button type="button" class="Insight_Icon_Button" id="Insight_Close" aria-label="Close country insights">×</button></div>' +
      '<div class="Insight_Title_Row"><span class="Insight_Country_Flag" id="Insight_Flag"></span><div style="flex:1;min-width:0"><h2 class="Insight_Country_Name" id="Insight_Name"></h2><div class="Insight_Country_Code" id="Insight_Code"></div></div><button class="Insight_Icon_Button Insight_Star" id="Insight_Star" type="button" aria-label="Pin country">☆</button></div>' +
      '<div class="Insight_Controls"><select id="Insight_Period" aria-label="Historical period"><option value="1">Last 24 hours</option><option value="7" selected>Last 7 days</option><option value="30">Last 30 days</option><option value="45">Last 45 days</option></select><div id="Insight_Timezone" role="radiogroup" aria-label="Time zone for activity and best hours"><label><input type="radio" name="insight-zone" value="local" checked><span>Your time<small id="Insight_Local_City"></small></span></label><label><input type="radio" name="insight-zone" value="country"><span>Country time<small id="Insight_Country_City"></small></span></label><label><input type="radio" name="insight-zone" value="utc"><span>UTC</span></label></div></div>' +
      '<div class="Planner_Status" id="Planner_Status" role="status"><span id="Planner_Label"></span><strong id="Planner_Hour"></strong><small id="Planner_Evidence"></small></div>' +
      '<div class="Insight_Stats"><div class="Insight_Stat"><div class="Insight_Stat_Label">Latest reported</div><div class="Insight_Stat_Value Glow" id="Insight_Now">—</div><div class="Insight_Stat_Foot" id="Insight_Now_Source">Latest reading</div></div><div class="Insight_Stat"><div class="Insight_Stat_Label">Recorded average</div><div class="Insight_Stat_Value" id="Insight_Average">—</div><div class="Insight_Stat_Foot">Selected period</div></div><div class="Insight_Stat"><div class="Insight_Stat_Label">Highest observed</div><div class="Insight_Stat_Value" id="Insight_Peak">—</div><div class="Insight_Stat_Foot">Selected period</div></div></div>' +
      '<div class="Insight_Section"><div class="Insight_Section_Head"><h3>Activity over time</h3><span class="Insight_Mini_Label" id="Insight_Chart_Subtitle"></span></div><div class="Insight_Trend_Container" id="Insight_Trend"></div><div class="Insight_Trend_Labels" id="Insight_Trend_Labels"></div><div class="Insight_Disclaimer"><span aria-hidden="true">↗</span><span id="Insight_Day_Change"></span></div></div>' +
      '<div class="Insight_Section"><div class="Insight_Section_Head"><h3>Best hours on average</h3><span class="Insight_Mini_Label" id="Insight_Hours_Label"></span></div><div class="Insight_Peak_Cards" id="Insight_Peaks"></div><div class="Insight_Hour_Grid" id="Insight_Hours"></div><div class="Insight_Disclaimer"><span aria-hidden="true">ⓘ</span><span id="Insight_Quality"></span></div></div>' +
      '<div class="Insight_Section"><div class="Insight_Section_Head"><h3>History coverage</h3><span class="Insight_Mini_Label">Goal: ~2 readings/hour</span></div><div class="Insight_Mini_Label" id="Insight_Coverage"></div><div class="Insight_Sample_Progress"><span id="Insight_Coverage_Bar"></span></div><div class="Insight_Disclaimer">Stored automatically about every 30 minutes, subject to GitHub scheduling delays. 45-day rolling storage. Averages reflect unverified site-reported counts.</div></div>' +
    '</div>';
  const Clock_Container=document.createElement("div");
  Clock_Container.id="Insight_Clocks";
  Clock_Container.className="Insight_Clocks";
  Country_Drawer.querySelector(".Insight_Title_Row").after(Clock_Container);

  const Sticky_Name=document.createElement("div");Sticky_Name.className="Insight_Sticky_Identity";
  Sticky_Name.innerHTML='<strong id="Insight_Sticky_Name"></strong><small id="Insight_Sticky_Value"></small>';
  const Top=Country_Drawer.querySelector(".Insight_Top");
  Top.querySelector(".Insight_Eyebrow").replaceWith(Sticky_Name);
  const Jump=document.createElement("nav");Jump.className="Insight_Jump";Jump.setAttribute("aria-label","Country detail sections");
  for(const [Label,Id] of [["Activity","Insight_Trend"],["Best hours","Insight_Hours"],["Coverage","Insight_Coverage"]]){
    const Link=document.createElement("button");Link.type="button";Link.textContent=Label;
    Link.addEventListener("click",()=>document.getElementById(Id).closest(".Insight_Section").scrollIntoView({block:"start",behavior:"smooth"}));
    Jump.append(Link);
  }
  Top.insertAdjacentElement("afterend",Jump);
  const Share=document.createElement("button");Share.type="button";Share.className="Insight_Icon_Button Insight_Share";
  Share.textContent="↗";Share.title="Copy link to this country";Share.setAttribute("aria-label","Copy link to this country");
  Share.addEventListener("click",async()=>{
    const Url=new URL(location.origin+location.pathname);
    Url.searchParams.set("country",Selected_Country_Code);
    if(Selected_Pool!=="Adult")Url.searchParams.set("pool",Selected_Pool);
    try{await navigator.clipboard.writeText(Url.href);Share.textContent="✓";Share.title="Link copied";}
    catch{prompt("Copy country link:",Url.href);}
    setTimeout(()=>{Share.textContent="↗";Share.title="Copy link to this country";},1800);
  });
  Country_Drawer.querySelector(".Insight_Title_Row").append(Share);
  const Hour_Filter=document.createElement("select");
  Hour_Filter.id="Insight_Day_Filter";
  Hour_Filter.className="Insight_Day_Filter";
  Hour_Filter.setAttribute("aria-label","Filter hourly pattern by day type");
  for(const [Value,Label] of [["all","All days"],["weekday","Weekdays"],["weekend","Weekends"]]){
    const Option=document.createElement("option");
    Option.value=Value;Option.textContent=Label;Hour_Filter.append(Option);
  }
  Country_Drawer.querySelector("#Insight_Hours_Label").after(Hour_Filter);
  const Comparison_Block = document.createElement("div");
  Comparison_Block.className = "Insight_Pool_Compare";
  Comparison_Block.id = "Insight_Pool_Compare";
  const Comparison_Age = document.createElement("div");
  Comparison_Age.id = "Insight_Pool_Time";
  Comparison_Age.className = "Insight_Pool_Time";
  const Weekend_Label = document.createElement("div");
  Weekend_Label.id = "Insight_Weekend";
  Weekend_Label.className = "Insight_Change";
  Country_Drawer.querySelector(".Insight_Stats").after(Comparison_Block, Comparison_Age);
  Country_Drawer.querySelector("#Insight_Hours").after(Weekend_Label);
  document.body.append(Drawer_Backdrop, Country_Drawer);

  document.getElementById("Insight_Close").addEventListener("click", Close_Country);
  Drawer_Backdrop.addEventListener("click", Close_Country);
  document.getElementById("Insight_Star").addEventListener("click", Toggle_Favorite);
  document.getElementById("Insight_Period").addEventListener("change", (Event_Object) => {
    Selected_Period = Number(Event_Object.target.value);
    Render_Country();
  });
  document.getElementById("Insight_Timezone").addEventListener("change", (Event_Object) => {
    Set_Timezone(Event_Object.target.value);
  });
  Hour_Filter.addEventListener("change",()=>{
    Selected_Day_Filter=Hour_Filter.value;
    Render_Country();
  });
  setInterval(()=>{if(!Country_Drawer.hidden)Refresh_Country_Clocks(Clock_Container);},30000);
  document.addEventListener("keydown", (Event_Object) => {
    if (Event_Object.key === "Escape" && !Country_Drawer.hidden) Close_Country();
    if (Event_Object.key === "Tab" && !Country_Drawer.hidden) {
      const Focusable = Array.from(Country_Drawer.querySelectorAll("button:not(:disabled),select:not(:disabled),input:not(:disabled),a[href]")).filter((Element) => !Element.hidden && Element.getClientRects().length > 0);
      const First = Focusable[0];
      const Last = Focusable.at(-1);
      if (Event_Object.shiftKey && document.activeElement === First) {
        Event_Object.preventDefault();
        Last.focus();
      } else if (!Event_Object.shiftKey && document.activeElement === Last) {
        Event_Object.preventDefault();
        First.focus();
      }
    }
  });
  Country_Table.addEventListener("click", (Event_Object) => {
    const Row = Event_Object.target.closest("tr[data-country-code]");
    if (Row) Open_Country(Row.dataset.countryCode);
  });
  Country_Table.addEventListener("keydown", (Event_Object) => {
    if (Event_Object.key !== "Enter" && Event_Object.key !== " ") return;
    const Row = Event_Object.target.closest("tr[data-country-code]");
    if (!Row) return;
    Event_Object.preventDefault();
    Open_Country(Row.dataset.countryCode);
  });
  window.addEventListener("countrypulse:data", (Event_Object) => {
    if (!Event_Object.detail || !Array.isArray(Event_Object.detail.Country_Rows)) return;
    Selected_Pool = Event_Object.detail.Room || "Adult";
    Current_Countries = Event_Object.detail.Country_Rows;
    Current_Total = Event_Object.detail.Online_Total;
    Update_History_Status();Render_Favorites();
    if (Selected_Country_Code) Render_Country();
  });
  window.addEventListener("countrypulse:open-country", (Event_Object) => {
    if (Event_Object.detail?.Code) Open_Country(Event_Object.detail.Code);
  });
  window.addEventListener("countrypulse:pool-changing", (Event_Object) => {
    Selected_Pool = Event_Object.detail?.Room || "Adult";
    Current_Countries = [];
    Current_Total = 0;
    Update_History_Status();Render_Favorites();
    if (Selected_Country_Code) Render_Country();
  });
  Render_Favorites();
  window.addEventListener("countrypulse:reload-history", Load_History);
  Load_History();
  setInterval(() => { if (!document.hidden) Load_History(); }, 10 * 60 * 1000);
}
Create_Interface();
