import { afterEach, describe, expect, it, vi } from "vitest";
import { READ_ONLY_TOOL_ANNOTATIONS } from "../../../src/core/registry.js";
import {
  DWD_POLLEN_FEED_URL,
  DWD_UV_FEED_URL,
  POLLEN_ALLERGENS,
  dwdPollenUvTool,
} from "../../../src/packs/weather-safety/dwd-pollen-uv.js";
import {
  parseUvIndex,
  pollenSeverityLabel,
  resolvePollenAllergen,
  uvIndexLevel,
} from "../../../src/packs/weather-safety/dwd-pollen-uv-normalize.js";
import {
  createToolTestHarness,
  getToolText,
  jsonResponse,
  loadJsonFixture,
  parseToolPayload,
} from "../../helpers/mcp-tool-harness.js";

interface UvForecast {
  index: number | null;
  level: string;
}
interface UvCity {
  city: string;
  today: UvForecast;
  tomorrow: UvForecast;
  dayAfterTomorrow: UvForecast;
}
interface PollenAllergenEntry {
  allergen: string;
  today: string;
  tomorrow: string;
  dayAfterTomorrow: string;
}
interface PollenRegion {
  region: string;
  partregion: string | null;
  allergens: PollenAllergenEntry[];
}
interface DwdPayload {
  source: string;
  cached: boolean;
  retrievedAt: string;
  data: {
    filters: Record<string, unknown>;
    pollen?: {
      lastUpdate: string | null;
      count: number;
      totalMatched: number;
      regions: PollenRegion[];
    };
    uv?: {
      forecastDay: string | null;
      lastUpdate: string | null;
      count: number;
      totalMatched: number;
      cities: UvCity[];
    };
  };
}
interface ErrorPayload {
  error: { code: string; message: string };
}

interface DwdFetchOverrides {
  pollen?: unknown;
  uv?: unknown;
  pollenStatus?: number;
  uvStatus?: number;
}

function createDwdFetchMock(overrides: DwdFetchOverrides = {}) {
  const pollenFixture = overrides.pollen ?? loadJsonFixture("weather-safety/dwd-pollen.json");
  const uvFixture = overrides.uv ?? loadJsonFixture("weather-safety/dwd-uv.json");
  return vi.fn().mockImplementation((input: string | URL) => {
    const url = new URL(String(input));
    if (url.origin !== "https://opendata.dwd.de") {
      return Promise.reject(new Error(`Unexpected origin: ${url.toString()}`));
    }
    if (url.pathname === "/climate_environment/health/alerts/s31fg.json") {
      if (overrides.pollenStatus !== undefined) {
        return Promise.resolve(jsonResponse({ error: "unavailable" }, overrides.pollenStatus));
      }
      return Promise.resolve(jsonResponse(pollenFixture));
    }
    if (url.pathname === "/climate_environment/health/alerts/uvi.json") {
      if (overrides.uvStatus !== undefined) {
        return Promise.resolve(jsonResponse({ error: "unavailable" }, overrides.uvStatus));
      }
      return Promise.resolve(jsonResponse(uvFixture));
    }
    return Promise.reject(new Error(`Unexpected DWD path: ${url.toString()}`));
  });
}

async function createHarness() {
  return createToolTestHarness({
    packId: "weather",
    tools: [dwdPollenUvTool],
    serverName: "test-dwd-pollen-uv",
  });
}

async function callTool(arguments_: Record<string, unknown>, overrides: DwdFetchOverrides = {}) {
  const fetchMock = createDwdFetchMock(overrides);
  vi.stubGlobal("fetch", fetchMock);
  const harness = await createHarness();
  try {
    const result = await harness.client.callTool({ name: "de_pollen_uv", arguments: arguments_ });
    return { result, fetchMock };
  } finally {
    await harness.close();
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("de_pollen_uv via real McpServer + InMemoryTransport + createHttpClient", () => {
  it("registers de_pollen_uv with read-only annotations and the expected input schema", async () => {
    const fetchMock = createDwdFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    const harness = await createHarness();
    try {
      const { tools } = await harness.client.listTools();
      expect(tools).toHaveLength(1);
      expect(tools[0]?.name).toBe("de_pollen_uv");
      expect(tools[0]?.annotations).toEqual(READ_ONLY_TOOL_ANNOTATIONS);
      const properties = tools[0]?.inputSchema.properties as
        Record<string, { enum?: readonly string[]; default?: unknown }> | undefined;
      expect(Object.keys(properties ?? {}).sort()).toEqual(["allergen", "city", "region", "type"]);
      expect(properties?.type?.enum).toEqual(["pollen", "uv", "both"]);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      await harness.close();
    }
  });

  it("fetches both feeds by default with exact URLs, normalizes regions and cities, and stays within maxResponseChars", async () => {
    const fetchMock = createDwdFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    const harness = await createHarness();
    try {
      const result = await harness.client.callTool({ name: "de_pollen_uv", arguments: {} });
      expect(result.isError).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
        DWD_POLLEN_FEED_URL,
        DWD_UV_FEED_URL,
      ]);

      const payload = parseToolPayload<DwdPayload>(result);
      expect(payload.source).toBe("opendata.dwd.de");
      expect(payload.cached).toBe(false);
      expect(typeof payload.retrievedAt).toBe("string");
      expect(payload.retrievedAt.length).toBeGreaterThan(0);
      expect(payload.data.filters).toEqual({ type: "both" });

      expect(payload.data.pollen?.lastUpdate).toBe("2026-12-31 11:00 Uhr");
      expect(payload.data.pollen?.count).toBe(4);
      expect(payload.data.pollen?.totalMatched).toBe(4);
      expect(payload.data.pollen?.regions.map((region) => region.region)).toEqual([
        "Mecklenburg-Vorpommern",
        "Niedersachsen und Bremen",
        "Nordrhein-Westfalen",
        "Schleswig-Holstein und Hamburg",
      ]);
      const mecklenburg = payload.data.pollen?.regions[0];
      expect(mecklenburg?.partregion).toBeNull();
      expect(mecklenburg?.allergens.map((entry) => entry.allergen)).toEqual([...POLLEN_ALLERGENS]);

      expect(payload.data.uv?.forecastDay).toBe("2026-12-31");
      expect(payload.data.uv?.lastUpdate).toBe("2026-12-31T07:30:00");
      expect(payload.data.uv?.count).toBe(5);
      expect(payload.data.uv?.totalMatched).toBe(5);
      expect(payload.data.uv?.cities.map((city) => city.city)).toEqual([
        "Berlin",
        "Hamburg",
        "Köln",
        "München",
        "Weimar",
      ]);

      expect(getToolText(result).length).toBeLessThanOrEqual(harness.ctx.config.maxResponseChars);
    } finally {
      await harness.close();
    }
  });

  it("maps every DWD pollen severity code to its label across the fixture regions", async () => {
    const { result } = await callTool({ type: "pollen" });
    expect(result.isError).toBeUndefined();
    const payload = parseToolPayload<DwdPayload>(result);
    const regions = payload.data.pollen?.regions ?? [];
    const byRegion = new Map(regions.map((region) => [region.region, region]));
    const allergenOf = (regionName: string, allergen: string) =>
      byRegion.get(regionName)?.allergens.find((entry) => entry.allergen === allergen);

    expect(allergenOf("Mecklenburg-Vorpommern", "Hasel")?.today).toBe("high");
    expect(allergenOf("Mecklenburg-Vorpommern", "Hasel")?.tomorrow).toBe("moderate to high");
    expect(allergenOf("Mecklenburg-Vorpommern", "Erle")?.today).toBe("moderate to high");
    expect(allergenOf("Mecklenburg-Vorpommern", "Esche")?.today).toBe("low to moderate");
    expect(allergenOf("Niedersachsen und Bremen", "Graeser")?.today).toBe("moderate");
    expect(allergenOf("Niedersachsen und Bremen", "Roggen")?.today).toBe("low");
    expect(allergenOf("Niedersachsen und Bremen", "Beifuss")?.today).toBe("none to low");
    const shleswig = byRegion.get("Schleswig-Holstein und Hamburg");
    expect(
      shleswig?.allergens.every(
        (entry) =>
          entry.today === "none" && entry.tomorrow === "none" && entry.dayAfterTomorrow === "none",
      ),
    ).toBe(true);

    const labels = new Set<string>();
    for (const region of regions) {
      for (const entry of region.allergens) {
        labels.add(entry.today);
        labels.add(entry.tomorrow);
        labels.add(entry.dayAfterTomorrow);
      }
    }
    expect([...labels].sort()).toEqual([
      "high",
      "low",
      "low to moderate",
      "moderate",
      "moderate to high",
      "none",
      "none to low",
    ]);
  });

  it("pollenSeverityLabel accepts numeric cells, trims whitespace, and falls back to unknown", () => {
    expect(pollenSeverityLabel("2")).toBe("moderate");
    expect(pollenSeverityLabel(2)).toBe("moderate");
    expect(pollenSeverityLabel(" 0 ")).toBe("none");
    expect(pollenSeverityLabel("")).toBe("unknown");
    expect(pollenSeverityLabel(undefined)).toBe("unknown");
    expect(pollenSeverityLabel(null)).toBe("unknown");
    expect(pollenSeverityLabel("9")).toBe("unknown");
    expect(pollenSeverityLabel(Number.NaN)).toBe("unknown");
  });

  it("bands UV indices by threshold and marks missing or non-numeric values unknown", async () => {
    const { result } = await callTool({ type: "uv" });
    expect(result.isError).toBeUndefined();
    const payload = parseToolPayload<DwdPayload>(result);
    const cities = payload.data.uv?.cities ?? [];
    const byCity = new Map(cities.map((city) => [city.city, city]));
    expect(byCity.get("Berlin")?.today).toEqual({ index: 8, level: "very high" });
    expect(byCity.get("Hamburg")?.today).toEqual({ index: 11, level: "extreme" });
    expect(byCity.get("Hamburg")?.tomorrow).toEqual({ index: 0, level: "low" });
    expect(byCity.get("Köln")?.tomorrow).toEqual({ index: 6, level: "high" });
    expect(byCity.get("München")?.dayAfterTomorrow).toEqual({ index: 4, level: "moderate" });
    expect(byCity.get("Weimar")?.dayAfterTomorrow).toEqual({ index: 0, level: "low" });
  });

  it("uvIndexLevel covers every band boundary including zero, twelve, and junk input", () => {
    expect(uvIndexLevel(0)).toBe("low");
    expect(uvIndexLevel(2)).toBe("low");
    expect(uvIndexLevel(3)).toBe("moderate");
    expect(uvIndexLevel(5)).toBe("moderate");
    expect(uvIndexLevel(6)).toBe("high");
    expect(uvIndexLevel(7)).toBe("high");
    expect(uvIndexLevel(8)).toBe("very high");
    expect(uvIndexLevel(10)).toBe("very high");
    expect(uvIndexLevel(11)).toBe("extreme");
    expect(uvIndexLevel(12)).toBe("extreme");
    expect(uvIndexLevel(-1)).toBe("unknown");
    expect(uvIndexLevel(null)).toBe("unknown");
    expect(uvIndexLevel(undefined)).toBe("unknown");
    expect(uvIndexLevel(Number.NaN)).toBe("unknown");
  });

  it("parseUvIndex accepts numbers and numeric strings but rejects junk", () => {
    expect(parseUvIndex(7)).toBe(7);
    expect(parseUvIndex("7")).toBe(7);
    expect(parseUvIndex(" 11 ")).toBe(11);
    expect(parseUvIndex("not-a-number")).toBeUndefined();
    expect(parseUvIndex(null)).toBeUndefined();
    expect(parseUvIndex(undefined)).toBeUndefined();
    expect(parseUvIndex(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it("reports missing, blank, and non-numeric UV values as unknown instead of failing", async () => {
    const { result } = await callTool(
      { type: "uv" },
      {
        uv: {
          last_update: "2026-12-31T07:30:00",
          content: [
            { city: "Berlin", forecast: { tomorrow: "n/a" } },
            { city: "  ", forecast: { today: 3 } },
            { city: "Dresden", forecast: { today: "7", tomorrow: "12" } },
          ],
        },
      },
    );
    expect(result.isError).toBeUndefined();
    const payload = parseToolPayload<DwdPayload>(result);
    expect(payload.data.uv?.count).toBe(2);
    expect(payload.data.uv?.totalMatched).toBe(2);
    const berlin = payload.data.uv?.cities.find((city) => city.city === "Berlin");
    expect(berlin?.today).toEqual({ index: null, level: "unknown" });
    expect(berlin?.tomorrow).toEqual({ index: null, level: "unknown" });
    expect(berlin?.dayAfterTomorrow).toEqual({ index: null, level: "unknown" });
    const dresden = payload.data.uv?.cities.find((city) => city.city === "Dresden");
    expect(dresden?.today).toEqual({ index: 7, level: "high" });
    expect(dresden?.tomorrow).toEqual({ index: 12, level: "extreme" });
  });

  it("resolves every canonical allergen name and English alias case-insensitively", () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ["Hasel", "Hasel"],
      ["hazel", "Hasel"],
      ["HAZEL", "Hasel"],
      ["Erle", "Erle"],
      ["alder", "Erle"],
      ["Esche", "Esche"],
      ["ash", "Esche"],
      ["Birke", "Birke"],
      ["birch", "Birke"],
      ["BIRCH", "Birke"],
      ["Graeser", "Graeser"],
      ["gräser", "Graeser"],
      ["GRÄSER", "Graeser"],
      ["grass", "Graeser"],
      ["Roggen", "Roggen"],
      ["rye", "Roggen"],
      ["Beifuss", "Beifuss"],
      ["mugwort", "Beifuss"],
      ["Ambrosia", "Ambrosia"],
      ["ragweed", "Ambrosia"],
      ["  birch  ", "Birke"],
    ];
    for (const [input, expected] of cases) {
      expect(resolvePollenAllergen(input)).toBe(expected);
    }
    expect(resolvePollenAllergen(undefined)).toBeUndefined();
    expect(resolvePollenAllergen("")).toBeUndefined();
    expect(resolvePollenAllergen("mold")).toBeUndefined();
  });

  it("narrows pollen output to one allergen given an English alias, canonicalized in filters", async () => {
    const { result } = await callTool({ type: "pollen", allergen: "birch" });
    expect(result.isError).toBeUndefined();
    const payload = parseToolPayload<DwdPayload>(result);
    expect(payload.data.filters).toEqual({ type: "pollen", allergen: "Birke" });
    const regions = payload.data.pollen?.regions ?? [];
    expect(payload.data.pollen?.count).toBe(regions.length);
    expect(regions).toHaveLength(4);
    for (const region of regions) {
      expect(region.allergens).toHaveLength(1);
      expect(region.allergens[0]?.allergen).toBe("Birke");
    }
    const nrw = regions.find((region) => region.region === "Nordrhein-Westfalen");
    expect(nrw?.allergens[0]).toEqual({
      allergen: "Birke",
      today: "low",
      tomorrow: "none to low",
      dayAfterTomorrow: "none",
    });
  });

  it("type=pollen fetches only the pollen feed and omits the uv section", async () => {
    const { result, fetchMock } = await callTool({ type: "pollen" });
    expect(result.isError).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([DWD_POLLEN_FEED_URL]);
    const payload = parseToolPayload<DwdPayload>(result);
    expect(payload.data.filters).toEqual({ type: "pollen" });
    expect(payload.data.pollen).toBeDefined();
    expect(payload.data.uv).toBeUndefined();
    expect(payload.cached).toBe(false);
  });

  it("type=uv fetches only the UV feed and omits the pollen section", async () => {
    const { result, fetchMock } = await callTool({ type: "uv" });
    expect(result.isError).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([DWD_UV_FEED_URL]);
    const payload = parseToolPayload<DwdPayload>(result);
    expect(payload.data.filters).toEqual({ type: "uv" });
    expect(payload.data.uv).toBeDefined();
    expect(payload.data.pollen).toBeUndefined();
    expect(payload.cached).toBe(false);
  });

  it("filters pollen regions by case-insensitive substring on region or partregion name", async () => {
    const marschen = await callTool({ type: "pollen", region: "MARSCHEN" });
    expect(marschen.result.isError).toBeUndefined();
    const marschenPayload = parseToolPayload<DwdPayload>(marschen.result);
    expect(marschenPayload.data.filters).toEqual({ type: "pollen", region: "MARSCHEN" });
    expect(marschenPayload.data.pollen?.count).toBe(1);
    expect(marschenPayload.data.pollen?.totalMatched).toBe(4);
    expect(marschenPayload.data.pollen?.regions[0]?.region).toBe("Schleswig-Holstein und Hamburg");
    expect(marschenPayload.data.pollen?.regions[0]?.partregion).toBe("Inseln und Marschen");

    const rhein = await callTool({ type: "pollen", region: "rhein" });
    expect(rhein.result.isError).toBeUndefined();
    const rheinPayload = parseToolPayload<DwdPayload>(rhein.result);
    expect(rheinPayload.data.pollen?.count).toBe(1);
    expect(rheinPayload.data.pollen?.regions[0]?.region).toBe("Nordrhein-Westfalen");
    expect(rheinPayload.data.pollen?.regions[0]?.partregion).toBe("Rhein.-Westfäl. Tiefland");
  });

  it("matches UV cities case-insensitively and reports zero matches without error", async () => {
    const berlin = await callTool({ type: "uv", city: "BERLIN" });
    expect(berlin.result.isError).toBeUndefined();
    const berlinPayload = parseToolPayload<DwdPayload>(berlin.result);
    expect(berlinPayload.data.uv?.count).toBe(1);
    expect(berlinPayload.data.uv?.totalMatched).toBe(5);
    expect(berlinPayload.data.uv?.cities[0]?.city).toBe("Berlin");

    const atlantis = await callTool({ type: "uv", city: "Atlantis" });
    expect(atlantis.result.isError).toBeUndefined();
    const atlantisPayload = parseToolPayload<DwdPayload>(atlantis.result);
    expect(atlantisPayload.data.uv?.count).toBe(0);
    expect(atlantisPayload.data.uv?.totalMatched).toBe(5);
    expect(atlantisPayload.data.uv?.cities).toEqual([]);
  });

  it("rejects unknown allergens as invalid input before any network call", async () => {
    const { result, fetchMock } = await callTool({ allergen: "mold" });
    expect(result.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    const payload = parseToolPayload<ErrorPayload>(result);
    expect(payload.error.code).toBe("INVALID_INPUT");
    expect(payload.error.message).toContain("mold");
    expect(payload.error.message).toContain("Hasel");
  });

  it("caches both feeds for one hour and refetches after the TTL expires", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T00:00:00.000Z"));
    const fetchMock = createDwdFetchMock();
    vi.stubGlobal("fetch", fetchMock);
    const harness = await createHarness();
    try {
      const first = await harness.client.callTool({ name: "de_pollen_uv", arguments: {} });
      expect(first.isError).toBeUndefined();
      expect(parseToolPayload<DwdPayload>(first).cached).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(3_599_000);
      const second = await harness.client.callTool({ name: "de_pollen_uv", arguments: {} });
      expect(second.isError).toBeUndefined();
      expect(parseToolPayload<DwdPayload>(second).cached).toBe(true);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      vi.advanceTimersByTime(2_000);
      const third = await harness.client.callTool({ name: "de_pollen_uv", arguments: {} });
      expect(third.isError).toBeUndefined();
      expect(parseToolPayload<DwdPayload>(third).cached).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      await harness.close();
    }
  });

  it("surfaces upstream pollen HTTP 500 as a structured MCP tool error", async () => {
    const { result } = await callTool({}, { pollenStatus: 500 });
    expect(result.isError).toBe(true);
    const payload = parseToolPayload<ErrorPayload>(result);
    expect(payload.error.code).toBe("UPSTREAM_SERVER_ERROR");
  });

  it("surfaces upstream UV HTTP 500 as a structured MCP tool error", async () => {
    const { result } = await callTool({}, { uvStatus: 500 });
    expect(result.isError).toBe(true);
    const payload = parseToolPayload<ErrorPayload>(result);
    expect(payload.error.code).toBe("UPSTREAM_SERVER_ERROR");
  });

  it("surfaces upstream schema mismatches as UPSTREAM_SCHEMA_ERROR", async () => {
    const { result } = await callTool({}, { uv: { content: "not-an-array" } });
    expect(result.isError).toBe(true);
    const payload = parseToolPayload<ErrorPayload>(result);
    expect(payload.error.code).toBe("UPSTREAM_SCHEMA_ERROR");
  });
});
