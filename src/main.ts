import { device } from "@shared/device";
import type { DisplayDrawParams } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";

const APP = manifest.id;
const API_BASE = "https://api.transitous.org/api/v1";
const MAX_DEPS = 6;

type Element = NonNullable<DisplayDrawParams["elements"]>[number];
type ModeKind = "TRAM" | "BUS" | "RAIL" | "FERRY" | "OTHER";

const WHITE = "#FFFFFFFF";
const MUTED = "#B4BED2FF";
const SOON_GREEN = "#28D778FF";
const NOW_AMBER = "#FFCC00FF";
const DELAY_ORANGE = "#FF6B35FF";
const ERR_RED = "#FF3B30FF";

const MODE_STYLE: Record<ModeKind, { readonly bg: string; readonly fill: string; readonly dim: string }> = {
  TRAM: { bg: "#0A84FFFF", fill: "#073466FF", dim: "#0B3A6AFF" },
  BUS: { bg: "#A855F7FF", fill: "#3B185EFF", dim: "#422066FF" },
  RAIL: { bg: "#28C858FF", fill: "#0E4720FF", dim: "#124D26FF" },
  FERRY: { bg: "#14B8A6FF", fill: "#0A453EFF", dim: "#0C4B44FF" },
  OTHER: { bg: "#64748BFF", fill: "#232B38FF", dim: "#2C3544FF" },
};

interface StopSlot {
  query: string;
  id: string | null;
  label: string;
}

interface Departure {
  mode: ModeKind;
  line: string;
  dest: string;
  depMs: number;
  delayMin: number;
}

interface State {
  stops: StopSlot[];
  activeStopIdx: number;
  refreshSec: number;
  departures: Departure[];
  selectedIdx: number;
  loading: boolean;
  statusMsg: string;
  error: string | null;
}

function report(err: unknown): void {
  console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);
}

function intVal(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  const n = Math.round(v);
  return n < min ? min : n > max ? max : n;
}

/** Transliterates German umlauts to clean ASCII (BUSY Bar bitmap fonts are ASCII-only). */
function toAscii(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae")
    .replace(/Ö/g, "Oe")
    .replace(/Ü/g, "Ue")
    .replace(/ß/g, "ss")
    .replace(/[^\x20-\x7E]/g, "")
    .trim();
}

function shortStopName(raw: string): string {
  return toAscii(raw)
    .replace(/^Rostock,?\s+/i, "")
    .replace(/\s*\/\s*IHK$/i, "")
    .trim();
}

function shortHeadsign(raw: string): string {
  return toAscii(raw)
    .replace(/^Rostock,?\s+/i, "")
    .trim();
}

function classifyMode(raw: unknown): ModeKind {
  if (typeof raw !== "string") return "OTHER";
  const m = raw.toUpperCase();
  if (m === "TRAM" || m === "SUBWAY") return "TRAM";
  if (m === "BUS" || m === "COACH") return "BUS";
  if (m === "FERRY") return "FERRY";
  if (m.includes("RAIL") || m === "SUBURBAN" || m === "REGIONAL_RAIL" || m === "REGIONAL_FAST_RAIL") return "RAIL";
  return "OTHER";
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h < 10 ? "0" : ""}${h}:${m < 10 ? "0" : ""}${m}`;
}

function formatInMin(depMs: number, nowMs: number): { text: string; color: string } {
  const mins = Math.max(0, Math.round((depMs - nowMs) / 60_000));
  if (mins <= 0) return { text: "NOW", color: NOW_AMBER };
  if (mins <= 2) return { text: `${mins}m`, color: SOON_GREEN };
  return { text: `${mins}m`, color: WHITE };
}

function activeStop(s: State): StopSlot {
  return s.stops[s.activeStopIdx] ?? s.stops[0];
}

function buildMessageFrame(s: State, line1: string, line2: string, isErr: boolean): Element[] {
  const stop = activeStop(s);
  const stopTag = s.stops.length > 1 ? ` ${s.activeStopIdx + 1}/${s.stops.length}` : "";
  return [
    {
      id: "tr_badge",
      type: "rectangle",
      x: 0,
      y: 0,
      width: 18,
      height: 16,
      radius: 2,
      border_width: 1,
      border_color: isErr ? ERR_RED : MODE_STYLE.TRAM.bg,
      fill: "solid",
      fill_colors: [isErr ? "#421212FF" : MODE_STYLE.TRAM.fill],
      z_index: 0,
    },
    {
      id: "tr_line",
      type: "text",
      text: isErr ? "!" : "H",
      font: "bold",
      color: WHITE,
      align: "center",
      x: 9,
      y: 8,
      z_index: 2,
    },
    {
      id: "tr_dest",
      type: "text",
      text: line1,
      font: "small",
      color: WHITE,
      align: "top_left",
      x: 21,
      y: 0,
      width: 51,
      scroll_rate: 900,
      scroll_start_delay: 600,
      scroll_repeat_delay: 1200,
      z_index: 2,
    },
    {
      id: "tr_time",
      type: "text",
      text: line2,
      font: "small",
      color: isErr ? ERR_RED : MUTED,
      align: "top_left",
      x: 21,
      y: 7,
      z_index: 2,
    },
    {
      id: "bk_title",
      type: "text",
      display: "back",
      text: `${stop.label.toUpperCase().slice(0, 14)}${stopTag}`,
      font: "small",
      color: WHITE,
      align: "top_left",
      x: 4,
      y: 4,
    },
    {
      id: "bk_msg",
      type: "text",
      display: "back",
      text: isErr ? `ERR: ${line2}` : line2,
      font: "small",
      color: WHITE,
      align: "top_left",
      x: 4,
      y: 28,
    },
    {
      id: "bk_hint",
      type: "text",
      display: "back",
      text: s.stops.length > 1 ? "OK: STOP  START: SYNC  BACK: EXIT" : "START: SYNC  BACK: EXIT",
      font: "small",
      color: WHITE,
      align: "bottom_left",
      x: 4,
      y: 76,
    },
  ];
}

function buildFrame(s: State, nowMs: number): Element[] {
  const stop = activeStop(s);
  const stopTitle = stop.label.toUpperCase() || "TRANSIT";
  if (s.loading && s.departures.length === 0) {
    return buildMessageFrame(s, stopTitle, s.statusMsg || "LOADING", false);
  }
  if (s.departures.length === 0) {
    return buildMessageFrame(s, stopTitle, s.error ?? "NO DEPS", s.error !== null);
  }

  const dep = s.departures[s.selectedIdx] ?? s.departures[0];
  const st = MODE_STYLE[dep.mode];
  const inMin = formatInMin(dep.depMs, nowMs);
  const rightMeta = dep.delayMin > 0 ? `+${dep.delayMin}m` : formatClock(dep.depMs);
  const rightColor = dep.delayMin > 0 ? DELAY_ORANGE : MUTED;
  const lineFont = dep.line.length <= 2 ? "bold" : "small";

  const els: Element[] = [
    // Left line badge (x: 0..17, width 18, height 16)
    {
      id: "tr_badge",
      type: "rectangle",
      x: 0,
      y: 0,
      width: 18,
      height: 16,
      radius: 2,
      border_width: 1,
      border_color: st.bg,
      fill: "solid",
      fill_colors: [st.fill],
      z_index: 0,
    },
    {
      id: "tr_line",
      type: "text",
      text: dep.line.slice(0, 4),
      font: lineFont,
      color: WHITE,
      align: "center",
      x: 9,
      y: 8,
      z_index: 2,
    },
    // Right destination (top) + minutes & clock/delay (bottom)
    {
      id: "tr_dest",
      type: "text",
      text: dep.dest || "DEPARTURE",
      font: "small",
      color: WHITE,
      align: "top_left",
      x: 22,
      y: 0,
      width: 50,
      scroll_rate: 900,
      scroll_start_delay: 700,
      scroll_repeat_delay: 1200,
      z_index: 2,
    },
    {
      id: "tr_time",
      type: "text",
      text: inMin.text,
      font: "small",
      color: inMin.color,
      align: "top_left",
      x: 22,
      y: 7,
      z_index: 2,
    },
    {
      id: "tr_clock",
      type: "text",
      text: rightMeta,
      font: "small",
      color: rightColor,
      align: "top_right",
      x: 71,
      y: 7,
      z_index: 2,
    },
  ];

  // Vertical departure indicator dots between line badge and destination (x: 19..20)
  const n = Math.min(MAX_DEPS, s.departures.length);
  const compact = n > 5;
  const dotH = compact ? 1 : 2;
  const stepY = compact ? 2 : 3;
  const startY = Math.floor((16 - (n * stepY - 1)) / 2);
  for (let i = 0; i < n; i++) {
    const item = s.departures[i];
    const m = MODE_STYLE[item.mode];
    els.push({
      id: `tr_dot_${i}`,
      type: "rectangle",
      x: 19,
      y: startY + i * stepY,
      width: 2,
      height: dotH,
      fill: "solid",
      fill_colors: [i === s.selectedIdx ? m.bg : m.dim],
      border_width: 0,
      z_index: 2,
    });
  }

  // Back display (160×80 grayscale): departure board for current stop
  const stopTag = s.stops.length > 1 ? `${s.activeStopIdx + 1}/${s.stops.length}` : "";
  els.push(
    {
      id: "bk_title",
      type: "text",
      display: "back",
      text: stop.label.toUpperCase().slice(0, 18),
      font: "small",
      color: WHITE,
      align: "top_left",
      x: 4,
      y: 3,
    },
    {
      id: "bk_tag",
      type: "text",
      display: "back",
      text: s.error ? "ERR" : stopTag,
      font: "small",
      color: WHITE,
      align: "top_right",
      x: 156,
      y: 3,
    },
  );

  const winSize = Math.min(4, s.departures.length);
  const winStart = Math.max(0, Math.min(s.departures.length - winSize, s.selectedIdx - 1));
  for (let row = 0; row < winSize; row++) {
    const idx = winStart + row;
    const item = s.departures[idx];
    const mark = idx === s.selectedIdx ? ">" : " ";
    const lCol = item.line.slice(0, 3).padEnd(3, " ");
    const dCol = item.dest.slice(0, 11).padEnd(11, " ");
    const mCol = formatInMin(item.depMs, nowMs).text;
    els.push({
      id: `bk_row_${row}`,
      type: "text",
      display: "back",
      text: `${mark}${lCol} ${dCol} ${mCol}`,
      font: "small",
      color: WHITE,
      align: "top_left",
      x: 4,
      y: 16 + row * 12,
    });
  }

  els.push({
    id: "bk_hint",
    type: "text",
    display: "back",
    text: s.stops.length > 1 ? "DIAL: DEP  OK: STOP  START: SYNC" : "DIAL: DEP  START: SYNC  BACK: EXIT",
    font: "small",
    color: WHITE,
    align: "bottom_left",
    x: 4,
    y: 76,
  });

  return els;
}

// The app is for Rostock: search is biased towards the city centre, and only stops
// within HOME_RADIUS_KM are accepted, so "Hbf" or "Steintor" never end up in another city.
const HOME_LAT = 54.0887;
const HOME_LON = 12.1405;
const HOME_RADIUS_KM = 30;

function distanceKm(lat: number, lon: number): number {
  const dLat = (lat - HOME_LAT) * 111.2;
  const dLon = (lon - HOME_LON) * 111.2 * Math.cos((HOME_LAT * Math.PI) / 180);
  return Math.sqrt(dLat * dLat + dLon * dLon);
}

async function resolveStopId(query: string): Promise<{ id: string; label: string }> {
  const url =
    `${API_BASE}/geocode?text=${encodeURIComponent(query)}&type=STOP` +
    `&place=${HOME_LAT},${HOME_LON}&placeBias=100`;
  const res = await fetch(url, { headers: { "User-Agent": "BusyBar-TransitRostock/1.0" } });
  if (!res.ok) throw new Error(`geocode ${res.status}`);
  const list = (await res.json()) as Array<{ id?: string; name?: string; lat?: number; lon?: number }>;
  const first = Array.isArray(list)
    ? list.find((r) => r.id && typeof r.lat === "number" && typeof r.lon === "number" && distanceKm(r.lat, r.lon) <= HOME_RADIUS_KM)
    : undefined;
  if (!first?.id) throw new Error("stop not found");
  return { id: first.id, label: shortStopName(first.name ?? query) || toAscii(query) };
}

async function fetchDepartures(stopId: string): Promise<Departure[]> {
  const url = `${API_BASE}/stoptimes?stopId=${encodeURIComponent(stopId)}&n=${MAX_DEPS}&arriveBy=false`;
  const res = await fetch(url, { headers: { "User-Agent": "BusyBar-TransitRostock/1.0" } });
  if (!res.ok) throw new Error(`deps ${res.status}`);
  const body = (await res.json()) as {
    stopTimes?: Array<{
      mode?: string;
      routeShortName?: string;
      headsign?: string;
      place?: { departure?: string; scheduledDeparture?: string };
    }>;
  };

  const out: Departure[] = [];
  for (const item of body.stopTimes ?? []) {
    const depStr = item.place?.departure ?? item.place?.scheduledDeparture;
    if (!depStr) continue;
    const depMs = Date.parse(depStr);
    if (!Number.isFinite(depMs)) continue;
    const schedMs = item.place?.scheduledDeparture ? Date.parse(item.place.scheduledDeparture) : depMs;
    const delayMin = Number.isFinite(schedMs) ? Math.max(0, Math.round((depMs - schedMs) / 60_000)) : 0;
    out.push({
      mode: classifyMode(item.mode),
      line: toAscii(item.routeShortName) || "?",
      dest: shortHeadsign(item.headsign ?? ""),
      depMs,
      delayMin,
    });
    if (out.length >= MAX_DEPS) break;
  }
  return out;
}

function main(): void {
  const state: State = {
    stops: [{ query: "", id: null, label: "TRANSIT" }],
    activeStopIdx: 0,
    refreshSec: 30,
    departures: [],
    selectedIdx: 0,
    loading: true,
    statusMsg: "CONFIG...",
    error: null,
  };

  let stopped = false;
  let inFlight = false;
  let dirty = false;
  let drawFailures = 0;
  let drawRetryAt = 0;
  let fetchInFlight = false;
  let fetchFailures = 0;
  const shown = new Map<string, string>();

  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let minuteTimer: ReturnType<typeof setInterval> | null = null;

  const stopTimers = (): void => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (minuteTimer !== null) {
      clearInterval(minuteTimer);
      minuteTimer = null;
    }
  };

  const draw = (force = false): void => {
    if (stopped) return;
    if (inFlight) {
      dirty = true;
      return;
    }
    const nowMs = Date.now();
    if (!force && nowMs < drawRetryAt) return;

    const els = buildFrame(state, nowMs);
    const changed: Element[] = [];
    const next = new Map<string, string>();
    for (const el of els) {
      const json = JSON.stringify(el);
      next.set(el.id, json);
      if (shown.get(el.id) !== json) changed.push(el);
    }

    const gone: string[] = [];
    shown.forEach((_, id) => {
      if (!next.has(id)) gone.push(id);
    });

    if (changed.length === 0 && gone.length === 0) return;

    inFlight = true;
    dirty = false;

    const work = changed.length
      ? device.DisplayDraw({ application_name: APP, priority: 50, elements: changed })
      : Promise.resolve();
    void work
      .then(() => (gone.length ? device.DisplayClear({ application_name: APP, element_ids: gone }) : undefined))
      .then(() => {
        shown.clear();
        next.forEach((v, k) => shown.set(k, v));
        drawFailures = 0;
        drawRetryAt = 0;
      })
      .catch((err: unknown) => {
        shown.clear();
        drawFailures++;
        drawRetryAt = Date.now() + Math.min(15, Math.pow(2, drawFailures)) * 1000;
        if ((err as { status?: number }).status !== 409) report(err);
      })
      .then(() => {
        inFlight = false;
        if (dirty && !stopped) draw();
      });
  };

  const schedulePoll = (): void => {
    if (pollTimer !== null) clearTimeout(pollTimer);
    if (stopped) return;
    const baseMs = state.refreshSec * 1000;
    const delayMs = fetchFailures > 0 ? Math.min(180_000, baseMs * Math.pow(2, Math.min(3, fetchFailures))) : baseMs;
    pollTimer = setTimeout(() => {
      pollTimer = null;
      refresh();
    }, delayMs);
  };

  const syncSettings = async (): Promise<boolean> => {
    try {
      const doc = await device.AppsSettingsGet({ app_id: APP });
      const values = (doc as { values?: Record<string, unknown> } | null)?.values;
      if (!values || stopped) return false;
      const s1 = typeof values.stop_1 === "string" && values.stop_1.trim() ? values.stop_1.trim() : "Steintor";
      const s2 = typeof values.stop_2 === "string" ? values.stop_2.trim() : "";
      state.refreshSec = intVal(values.refresh_sec, state.refreshSec, 15, 120);

      const wanted: string[] = s2 ? [s1, s2] : [s1];
      const same =
        wanted.length === state.stops.length &&
        wanted.every((q, i) => state.stops[i]?.query === q);
      if (!same) {
        state.stops = wanted.map((q) => ({ query: q, id: null, label: shortStopName(q) || "Stop" }));
        state.activeStopIdx = 0;
        state.departures = [];
        state.selectedIdx = 0;
        state.loading = true;
        state.statusMsg = "FINDING...";
        state.error = null;
        draw(true);
        return true;
      }
      return false;
    } catch (err) {
      report(err);
      if (state.stops.length === 1 && !state.stops[0].query) {
        state.stops = [{ query: "Steintor", id: null, label: "Steintor" }];
        state.statusMsg = "FINDING...";
        draw(true);
      }
      return false;
    }
  };

  const refresh = (): void => {
    if (stopped || fetchInFlight) return;
    fetchInFlight = true;

    void syncSettings()
      .then(() => {
        if (stopped) return;
        const stopIdx = state.activeStopIdx;
        const stop = state.stops[stopIdx];
        if (!stop?.query) throw new Error("NO STOP");

        const ensureId = stop.id
          ? Promise.resolve(stop.id)
          : (() => {
              state.statusMsg = "FINDING...";
              draw(true);
              return resolveStopId(stop.query).then((res) => {
                stop.id = res.id;
                stop.label = res.label;
                if (state.departures.length === 0) {
                  state.statusMsg = "FOUND!";
                  draw(true);
                }
                return res.id;
              });
            })();

        return ensureId
          .then((id) => fetchDepartures(id))
          .then((deps) => {
            if (stopped || state.activeStopIdx !== stopIdx) return;
            state.departures = deps;
            if (state.selectedIdx >= deps.length) state.selectedIdx = 0;
            state.loading = false;
            state.statusMsg = "";
            state.error = null;
            fetchFailures = 0;
            draw(true);
          });
      })
      .catch((err: unknown) => {
        if (stopped) return;
        fetchFailures++;
        state.loading = false;
        const msg = err instanceof Error ? err.message : "";
        state.error = msg.includes("not found") ? "NOT FOUND" : "NET ERR";
        report(err);
        draw(true);
      })
      .then(() => {
        fetchInFlight = false;
        schedulePoll();
      });
  };

  const quit = (): void => {
    if (stopped) return;
    stopped = true;
    stopTimers();
    void device.DisplayClear({ application_name: APP }).catch(report);
    setTimeout(unbind, 0);
  };

  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "encoder") {
      if (state.departures.length > 1) {
        state.selectedIdx = (state.selectedIdx + event.delta + state.departures.length) % state.departures.length;
        draw(true);
      }
    } else if (event.key === "ok" && event.action === "short") {
      if (state.stops.length > 1) {
        state.activeStopIdx = (state.activeStopIdx + 1) % state.stops.length;
        state.departures = [];
        state.selectedIdx = 0;
        state.loading = true;
        state.statusMsg = state.stops[state.activeStopIdx]?.id ? "LOADING..." : "FINDING...";
        state.error = null;
        fetchFailures = 0;
        draw(true);
        refresh();
      }
    } else if (event.key === "start" && event.action === "short") {
      fetchFailures = 0;
      refresh();
    } else if (event.key === "back" && event.action === "short") {
      quit();
    }
  });

  // Update "in Xm" display every 15s between network polls
  minuteTimer = setInterval(() => {
    if (!stopped && state.departures.length > 0) draw();
  }, 15_000);

  draw(true);
  refresh();
}

main();
