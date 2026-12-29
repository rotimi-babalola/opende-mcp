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
import {
  STATES_RESOURCE_URI,
  STATUS_RESOURCE_URI,
  assembleMcpServer,
  createMcpServer,
  type CreateMcpServerOptions,
  type StateReferenceEntry,
  type StatesResourcePayload,
} from "../../src/server.js";
import { readStatusResource } from "../helpers/mcp-tool-harness.js";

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

async function readStatesResource(client: Client): Promise<{
  uri: string;
  mimeType: string | undefined;
  rawText: string;
  payload: StatesResourcePayload;
}> {
  const result = await client.readResource({ uri: STATES_RESOURCE_URI });
  expect(result.contents).toHaveLength(1);
  const first = result.contents[0];
  if (!first || !("text" in first) || typeof first.text !== "string") {
    throw new Error("Expected de://states resource to return a text content block.");
  }
  return {
    uri: first.uri,
    mimeType: first.mimeType,
    rawText: first.text,
    payload: JSON.parse(first.text) as StatesResourcePayload,
  };
}

describe("MCP static reference resources protocol integration (InMemoryTransport)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("additively exposes registeredResources on assembleMcpServer while keeping de://status backwards-compatible", async () => {
    const assembled = assembleMcpServer(cliConfig(), { edgeCache: null });
    expect(assembled.registeredResources).toEqual([STATUS_RESOURCE_URI, STATES_RESOURCE_URI]);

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

  it("advertises de://status first and de://states second with required metadata via resources/list", async () => {
    const { client, close } = await connectResourceClient(cliConfig());
    try {
      const { resources } = await client.listResources();
      expect(resources.map((resource) => resource.uri)).toEqual([
        STATUS_RESOURCE_URI,
        STATES_RESOURCE_URI,
      ]);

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

  it("exposes and serves de://states unconditionally under pack-filtered CLI and request configurations", async () => {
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
        expect(resources.map((resource) => resource.uri)).toEqual([
          STATUS_RESOURCE_URI,
          STATES_RESOURCE_URI,
        ]);

        const states = await readStatesResource(client);
        expect(states.payload.count).toBe(16);
        expect(states.payload.states).toEqual(EXPECTED_STATES);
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
      const states = await readStatesResource(client);
      for (const secret of secrets) {
        expect(states.rawText).not.toContain(secret);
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
