import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CACHE_MAX_ENTRIES,
  TtlLruCache,
  type CachedJsonEnvelope,
} from "../../src/core/cache.js";
import {
  DEFAULT_MAX_RESPONSE_CHARS,
  KEY_HEADERS,
  PACKS_HEADER,
  parseCliConfig,
  resolveRequestConfig,
  type ServerConfig,
} from "../../src/core/config.js";
import { HostRateLimiter } from "../../src/core/rate-limiter.js";
import {
  TAGESSCHAU_REGION_NAMES,
  resolveTagesschauRegionId,
} from "../../src/packs/business-civic/index.js";
import { BUNDESLAND_CODES } from "../../src/packs/geo-calendar/index.js";
import { compareRoadIds, normalizeRoadId } from "../../src/packs/mobility-energy/index.js";
import {
  AUTOBAHNEN_RESOURCE_URI,
  STATES_RESOURCE_URI,
  STATUS_RESOURCE_URI,
  assembleMcpServer,
  createMcpServer,
  type AutobahnOrientation,
  type AutobahnTier,
  type CreateMcpServerOptions,
  type StateReferenceEntry,
} from "../../src/server.js";
import {
  readAutobahnenResource,
  readStatesResource,
  readStatusResource,
} from "../helpers/mcp-tool-harness.js";

const EXPECTED_STATES: readonly StateReferenceEntry[] = [
  {
    code: "BW",
    isoCode: "DE-BW",
    nameDe: "Baden-Württemberg",
    nameEn: "Baden-Württemberg",
    capital: "Stuttgart",
    arsPrefix: "08",
    tagesschauRegionId: 1,
  },
  {
    code: "BY",
    isoCode: "DE-BY",
    nameDe: "Bayern",
    nameEn: "Bavaria",
    capital: "München",
    arsPrefix: "09",
    tagesschauRegionId: 2,
  },
  {
    code: "BE",
    isoCode: "DE-BE",
    nameDe: "Berlin",
    nameEn: "Berlin",
    capital: "Berlin",
    arsPrefix: "11",
    tagesschauRegionId: 3,
  },
  {
    code: "BB",
    isoCode: "DE-BB",
    nameDe: "Brandenburg",
    nameEn: "Brandenburg",
    capital: "Potsdam",
    arsPrefix: "12",
    tagesschauRegionId: 4,
  },
  {
    code: "HB",
    isoCode: "DE-HB",
    nameDe: "Bremen",
    nameEn: "Bremen",
    capital: "Bremen",
    arsPrefix: "04",
    tagesschauRegionId: 5,
  },
  {
    code: "HH",
    isoCode: "DE-HH",
    nameDe: "Hamburg",
    nameEn: "Hamburg",
    capital: "Hamburg",
    arsPrefix: "02",
    tagesschauRegionId: 6,
  },
  {
    code: "HE",
    isoCode: "DE-HE",
    nameDe: "Hessen",
    nameEn: "Hesse",
    capital: "Wiesbaden",
    arsPrefix: "06",
    tagesschauRegionId: 7,
  },
  {
    code: "MV",
    isoCode: "DE-MV",
    nameDe: "Mecklenburg-Vorpommern",
    nameEn: "Mecklenburg-Western Pomerania",
    capital: "Schwerin",
    arsPrefix: "13",
    tagesschauRegionId: 8,
  },
  {
    code: "NI",
    isoCode: "DE-NI",
    nameDe: "Niedersachsen",
    nameEn: "Lower Saxony",
    capital: "Hannover",
    arsPrefix: "03",
    tagesschauRegionId: 9,
  },
  {
    code: "NW",
    isoCode: "DE-NW",
    nameDe: "Nordrhein-Westfalen",
    nameEn: "North Rhine-Westphalia",
    capital: "Düsseldorf",
    arsPrefix: "05",
    tagesschauRegionId: 10,
  },
  {
    code: "RP",
    isoCode: "DE-RP",
    nameDe: "Rheinland-Pfalz",
    nameEn: "Rhineland-Palatinate",
    capital: "Mainz",
    arsPrefix: "07",
    tagesschauRegionId: 11,
  },
  {
    code: "SL",
    isoCode: "DE-SL",
    nameDe: "Saarland",
    nameEn: "Saarland",
    capital: "Saarbrücken",
    arsPrefix: "10",
    tagesschauRegionId: 12,
  },
  {
    code: "SN",
    isoCode: "DE-SN",
    nameDe: "Sachsen",
    nameEn: "Saxony",
    capital: "Dresden",
    arsPrefix: "14",
    tagesschauRegionId: 13,
  },
  {
    code: "ST",
    isoCode: "DE-ST",
    nameDe: "Sachsen-Anhalt",
    nameEn: "Saxony-Anhalt",
    capital: "Magdeburg",
    arsPrefix: "15",
    tagesschauRegionId: 14,
  },
  {
    code: "SH",
    isoCode: "DE-SH",
    nameDe: "Schleswig-Holstein",
    nameEn: "Schleswig-Holstein",
    capital: "Kiel",
    arsPrefix: "01",
    tagesschauRegionId: 15,
  },
  {
    code: "TH",
    isoCode: "DE-TH",
    nameDe: "Thüringen",
    nameEn: "Thuringia",
    capital: "Erfurt",
    arsPrefix: "16",
    tagesschauRegionId: 16,
  },
];

const CANONICAL_RESOURCE_URIS = [
  STATUS_RESOURCE_URI,
  STATES_RESOURCE_URI,
  AUTOBAHNEN_RESOURCE_URI,
] as const;

const REQUIRED_NATIONAL_ROAD_IDS = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9"] as const;

const REQUIRED_REGIONAL_ROAD_IDS = [
  "A10",
  "A14",
  "A20",
  "A24",
  "A27",
  "A30",
  "A31",
  "A38",
  "A40",
  "A42",
  "A44",
  "A45",
  "A57",
  "A61",
  "A66",
  "A71",
  "A72",
  "A73",
  "A81",
  "A92",
  "A93",
  "A95",
  "A96",
  "A99",
] as const;

const VALID_TIERS: ReadonlySet<AutobahnTier> = new Set(["national", "regional"]);
const VALID_ORIENTATIONS: ReadonlySet<AutobahnOrientation> = new Set([
  "north-south",
  "west-east",
  "ring",
  "regional",
]);

function cliConfig(
  argv: readonly string[] = [],
  env: Readonly<Record<string, string | undefined>> = {},
): ServerConfig {
  const parsed = parseCliConfig(argv, env);
  if (parsed.action !== "run") {
    throw new Error(`Expected run config, got ${parsed.action}`);
  }
  return parsed.config;
}

async function connectResourceClient(config: ServerConfig, options?: CreateMcpServerOptions) {
  const server = createMcpServer(config, { edgeCache: null, ...options });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "server-resources-integration-test", version: "0.1.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return {
    client,
    server,
    async close() {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

describe("MCP static reference resources protocol integration (InMemoryTransport)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("additively exposes all three registeredResources on assembleMcpServer while keeping de://status backwards-compatible", async () => {
    const assembled = assembleMcpServer(cliConfig(), { edgeCache: null });
    expect(assembled.registeredResources).toEqual([...CANONICAL_RESOURCE_URIS]);

    const { client, close } = await connectResourceClient(cliConfig());
    try {
      const status = await readStatusResource(client);
      expect(Object.keys(status.payload).sort()).toEqual([
        "activePacks",
        "availableWithKey",
        "cache",
        "name",
        "registeredTools",
        "skippedPacks",
        "toolCount",
        "version",
      ]);
    } finally {
      await close();
    }
  });

  it("advertises de://status, de://states, and de://autobahnen in exact canonical order with required metadata via resources/list", async () => {
    const { client, close } = await connectResourceClient(cliConfig());
    try {
      const { resources } = await client.listResources();
      expect(resources.map((resource) => resource.uri)).toEqual([...CANONICAL_RESOURCE_URIS]);

      expect(resources[0]).toMatchObject({
        uri: STATUS_RESOURCE_URI,
        name: "server-status",
        mimeType: "application/json",
      });
      expect(resources[0]?.title).toBeTruthy();
      expect(resources[0]?.description).toBeTruthy();

      expect(resources[1]).toMatchObject({
        uri: STATES_RESOURCE_URI,
        name: "german-states",
        title: "German Federal States (Bundesländer) Reference",
        mimeType: "application/json",
      });
      expect(resources[1]?.description).toBeTruthy();

      expect(resources[2]).toMatchObject({
        uri: AUTOBAHNEN_RESOURCE_URI,
        name: "german-autobahnen",
        title: "German Autobahn Corridors Reference",
        mimeType: "application/json",
      });
      expect(resources[2]?.description).toBeTruthy();
    } finally {
      await close();
    }
  });

  it("returns compact, deterministic JSON for de://states with all 16 Bundesländer, tool mapping notes, and zero internal fields", async () => {
    const { client, close } = await connectResourceClient(cliConfig());
    try {
      const firstRead = await readStatesResource(client);
      const secondRead = await readStatesResource(client);

      expect(firstRead.uri).toBe(STATES_RESOURCE_URI);
      expect(firstRead.mimeType).toBe("application/json");
      expect(firstRead.rawText).toBe(secondRead.rawText);
      expect(firstRead.rawText.length).toBeLessThan(DEFAULT_MAX_RESPONSE_CHARS);

      const { payload } = firstRead;
      expect(payload.count).toBe(16);
      expect(payload.states).toHaveLength(16);
      expect(payload.states).toEqual(EXPECTED_STATES);

      // Verify canonical ordering, unique ARS prefixes, unique Tagesschau region IDs, and zero internal keys
      expect(payload.states.map((state) => state.code)).toEqual([...BUNDESLAND_CODES]);
      expect(payload.states.map((state) => state.arsPrefix).sort()).toEqual(
        Array.from({ length: 16 }, (_, idx) => String(idx + 1).padStart(2, "0")),
      );
      expect(payload.states.map((state) => state.tagesschauRegionId)).toEqual(
        Array.from({ length: 16 }, (_, idx) => idx + 1),
      );

      for (const state of payload.states) {
        expect(Object.keys(state).sort()).toEqual([
          "arsPrefix",
          "capital",
          "code",
          "isoCode",
          "nameDe",
          "nameEn",
          "tagesschauRegionId",
        ]);
        expect(state.isoCode).toBe(`DE-${state.code}`);
        expect(state.tagesschauRegionId).toBe(resolveTagesschauRegionId(state.code));
        expect(TAGESSCHAU_REGION_NAMES[state.tagesschauRegionId]).toBe(state.nameDe);
        expect("schulferienSlug" in state).toBe(false);
        expect("agsKey" in state).toBe(false);
      }

      // Verify concise notes map tools and highlight the ARS vs Tagesschau numbering difference
      const notesText = JSON.stringify(payload.notes);
      expect(payload.notes.code).toContain("de_public_holidays");
      expect(payload.notes.code).toContain("de_school_holidays");
      expect(payload.notes.code).toContain("de_air_quality");
      expect(payload.notes.arsPrefix).toContain("de_official_warnings");
      expect(payload.notes.arsPrefix).toMatch(/12-digit/i);
      expect(payload.notes.tagesschauRegionId).toContain("de_news");
      expect(notesText).toMatch(/different numbering/i);
    } finally {
      await close();
    }
  });

  it("returns compact, deterministic JSON for de://autobahnen with curated corridors, strict schema invariants, and cross-module consistency", async () => {
    const { client, close } = await connectResourceClient(cliConfig());
    try {
      const [statesRead, firstRead, secondRead] = await Promise.all([
        readStatesResource(client),
        readAutobahnenResource(client),
        readAutobahnenResource(client),
      ]);

      expect(firstRead.uri).toBe(AUTOBAHNEN_RESOURCE_URI);
      expect(firstRead.mimeType).toBe("application/json");
      expect(firstRead.rawText).toBe(secondRead.rawText);
      expect(firstRead.rawText.length).toBeLessThan(DEFAULT_MAX_RESPONSE_CHARS);
      expect(firstRead.rawText.length).toBeLessThanOrEqual(10_000);

      const { payload } = firstRead;
      expect(Object.keys(payload).sort()).toEqual(["autobahnen", "count", "numberingGuide"]);
      expect(payload.count).toBe(payload.autobahnen.length);
      expect(payload.count).toBeGreaterThanOrEqual(40);
      expect(payload.count).toBeLessThanOrEqual(55);

      // Verify numberingGuide covers 1-/2-/3-digit conventions and live discovery fallback
      expect(payload.numberingGuide).toMatch(/single-digit|1-digit/i);
      expect(payload.numberingGuide).toMatch(/odd/i);
      expect(payload.numberingGuide).toMatch(/north/i);
      expect(payload.numberingGuide).toMatch(/even/i);
      expect(payload.numberingGuide).toMatch(/west|east/i);
      expect(payload.numberingGuide).toMatch(/two-digit|2-digit/i);
      expect(payload.numberingGuide).toMatch(/three-digit|3-digit/i);
      expect(payload.numberingGuide).toContain("de_autobahn_status");
      expect(payload.numberingGuide).toContain("roadId");
      expect(payload.numberingGuide).toContain("verkehr.autobahn.de");

      const roadIds = payload.autobahnen.map((entry) => entry.roadId);
      const uniqueRoadIds = new Set(roadIds);
      expect(uniqueRoadIds.size).toBe(roadIds.length);
      expect([...roadIds].sort(compareRoadIds)).toEqual(roadIds);

      for (const nationalId of REQUIRED_NATIONAL_ROAD_IDS) {
        expect(uniqueRoadIds.has(nationalId)).toBe(true);
      }
      for (const regionalId of REQUIRED_REGIONAL_ROAD_IDS) {
        expect(uniqueRoadIds.has(regionalId)).toBe(true);
      }

      const validStateCodesFromResource = new Set(statesRead.payload.states.map((s) => s.code));
      const validStateCodesFromPack = new Set<string>(BUNDESLAND_CODES);
      const coveredStates = new Set<string>();

      for (const entry of payload.autobahnen) {
        expect(Object.keys(entry).sort()).toEqual([
          "corridor",
          "orientation",
          "roadId",
          "states",
          "tier",
        ]);
        expect(entry.roadId).toMatch(/^A[1-9]\d?$/);
        expect(normalizeRoadId(entry.roadId)).toBe(entry.roadId);
        expect(VALID_TIERS.has(entry.tier)).toBe(true);
        expect(VALID_ORIENTATIONS.has(entry.orientation)).toBe(true);

        const numericId = Number(entry.roadId.slice(1));
        if (numericId <= 9) {
          expect(entry.tier).toBe("national");
          expect(entry.orientation).toBe(numericId % 2 === 1 ? "north-south" : "west-east");
        } else {
          expect(entry.tier).toBe("regional");
        }

        expect(entry.corridor.trim().length).toBeGreaterThan(0);
        expect(entry.corridor).toBe(entry.corridor.trim());

        expect(Array.isArray(entry.states)).toBe(true);
        expect(entry.states.length).toBeGreaterThan(0);
        expect(new Set(entry.states).size).toBe(entry.states.length);
        for (const stateCode of entry.states) {
          expect(validStateCodesFromPack.has(stateCode)).toBe(true);
          expect(validStateCodesFromResource.has(stateCode)).toBe(true);
          coveredStates.add(stateCode);
        }
      }

      // Geographic balance across all 16 federal states and anchor corridor sanity checks
      expect(coveredStates.size).toBe(16);

      const byId = new Map(payload.autobahnen.map((entry) => [entry.roadId, entry]));
      expect(byId.get("A9")).toMatchObject({
        tier: "national",
        orientation: "north-south",
      });
      expect(byId.get("A9")?.corridor).toMatch(/Berlin.*München/);
      expect(byId.get("A9")?.states).toContain("BY");
      expect(byId.get("A10")).toMatchObject({
        tier: "regional",
        orientation: "ring",
      });
      expect(byId.get("A10")?.states).toContain("BB");
      expect(byId.get("A99")).toMatchObject({
        tier: "regional",
        orientation: "ring",
        states: ["BY"],
      });
      expect(byId.get("A40")?.states).toContain("NW");
      expect(byId.get("A20")?.states).toContain("MV");
    } finally {
      await close();
    }
  });

  it("exposes and serves de://states and de://autobahnen unconditionally under pack-filtered CLI and request configurations", async () => {
    const configs: readonly ServerConfig[] = [
      cliConfig(["--packs", "geo"]),
      cliConfig(["--packs", "business"]),
      resolveRequestConfig({ url: new URL("http://localhost/mcp?packs=geo") }),
      resolveRequestConfig({ headers: new Headers({ [PACKS_HEADER]: "business" }) }),
    ];

    for (const config of configs) {
      const { client, close } = await connectResourceClient(config);
      try {
        const { resources } = await client.listResources();
        expect(resources.map((resource) => resource.uri)).toEqual([...CANONICAL_RESOURCE_URIS]);

        const [states, autobahnen] = await Promise.all([
          readStatesResource(client),
          readAutobahnenResource(client),
        ]);
        expect(states.payload.count).toBe(16);
        expect(states.payload.states).toEqual(EXPECTED_STATES);
        expect(autobahnen.payload.count).toBe(autobahnen.payload.autobahnen.length);
        expect(autobahnen.payload.count).toBeGreaterThanOrEqual(40);
      } finally {
        await close();
      }
    }
  });

  it("performs zero outbound fetch calls and leaves de://status cache counters and rate-limiter budgets untouched", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("Unexpected network call"));
    vi.stubGlobal("fetch", fetchMock);

    const cache = new TtlLruCache<CachedJsonEnvelope>({ maxEntries: DEFAULT_CACHE_MAX_ENTRIES });
    const rateLimiter = new HostRateLimiter();
    const rateLimiterSpy = vi.spyOn(rateLimiter, "consume");

    const { client, close } = await connectResourceClient(cliConfig(), {
      cache,
      rateLimiter,
    });
    try {
      const statusBefore = await readStatusResource(client);
      expect(statusBefore.payload.cache).toEqual({
        size: 0,
        maxEntries: DEFAULT_CACHE_MAX_ENTRIES,
        hits: 0,
        misses: 0,
      });

      const states = await readStatesResource(client);
      expect(states.payload.count).toBe(16);
      const autobahnen = await readAutobahnenResource(client);
      expect(autobahnen.payload.count).toBe(autobahnen.payload.autobahnen.length);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(rateLimiterSpy).not.toHaveBeenCalled();

      const statusAfter = await readStatusResource(client);
      expect(statusAfter.payload.cache).toEqual(statusBefore.payload.cache);
    } finally {
      await close();
    }
  });

  it("rejects unknown resource URIs with a standard MCP protocol error and leaks zero configured API keys", async () => {
    const secrets = [
      "tk-unknown-resource-secret-111",
      "dip-unknown-resource-secret-222",
      "lobby-unknown-resource-secret-333",
    ] as const;
    const stderrSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const config = resolveRequestConfig({
      headers: new Headers({
        [KEY_HEADERS.tankerkoenig]: secrets[0],
        [KEY_HEADERS.bundestagDip]: secrets[1],
        [KEY_HEADERS.lobbyregister]: secrets[2],
      }),
    });

    const { client, close } = await connectResourceClient(config);
    try {
      const [states, autobahnen] = await Promise.all([
        readStatesResource(client),
        readAutobahnenResource(client),
      ]);
      for (const secret of secrets) {
        expect(states.rawText).not.toContain(secret);
        expect(autobahnen.rawText).not.toContain(secret);
      }

      await expect(client.readResource({ uri: "de://unknown" })).rejects.toSatisfy(
        (error: unknown) => {
          if (!(error instanceof McpError)) {
            return false;
          }
          expect(error.code).toBe(ErrorCode.InvalidParams);
          for (const secret of secrets) {
            expect(error.message).not.toContain(secret);
          }
          return true;
        },
      );

      const stderrOutput = stderrSpy.mock.calls.flat().join(" ");
      for (const secret of secrets) {
        expect(stderrOutput).not.toContain(secret);
      }
    } finally {
      await close();
    }
  });
});
