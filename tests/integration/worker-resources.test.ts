import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CACHE_MAX_ENTRIES,
  TtlLruCache,
  type CachedJsonEnvelope,
} from "../../src/core/cache.js";
import { KEY_HEADERS, PACKS_HEADER, resolveRequestConfig } from "../../src/core/config.js";
import { HostRateLimiter } from "../../src/core/rate-limiter.js";
import {
  AUTOBAHNEN_RESOURCE_URI,
  STATES_RESOURCE_URI,
  STATUS_RESOURCE_URI,
  createMcpServer,
} from "../../src/server.js";
import { createWorkerHandler } from "../../src/worker.js";
import {
  createSpyLogger,
  expectCorsHeaders,
  readAutobahnenResource,
  readStatesResource,
  readStatusResource,
} from "../helpers/web-test-helpers.js";
import {
  EXPECTED_DEFAULT_TOOLS,
  WORKER_MCP_URL,
  withWorkerClient,
} from "../helpers/worker-test-harness.js";

const CANONICAL_RESOURCE_URIS = [
  STATUS_RESOURCE_URI,
  STATES_RESOURCE_URI,
  AUTOBAHNEN_RESOURCE_URI,
] as const;

async function readInMemoryResources() {
  const server = createMcpServer(resolveRequestConfig({}), { edgeCache: null });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "worker-resources-parity-baseline", version: "0.1.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  try {
    const [{ resources }, states, autobahnen] = await Promise.all([
      client.listResources(),
      readStatesResource(client),
      readAutobahnenResource(client),
    ]);
    return { resources, states, autobahnen };
  } finally {
    await Promise.all([client.close(), server.close()]);
  }
}

describe("Cloudflare Worker stateless POST /mcp resource parity and isolation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("default zero-key resource parity", () => {
    it("advertises de://status, de://states, and de://autobahnen in canonical order with CORS headers, zero fetch calls, and unchanged de://status schema", async () => {
      const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("Unexpected fetch"));
      vi.stubGlobal("fetch", fetchMock);

      const worker = createWorkerHandler({ edgeCache: null });
      const responses: Response[] = [];

      await withWorkerClient(
        worker,
        async (client) => {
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
        },
        {
          onResponse(response) {
            responses.push(response);
          },
        },
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(responses.length).toBeGreaterThan(0);
      for (const response of responses) {
        expectCorsHeaders(response.headers);
      }
    });

    it("returns byte-for-byte identical de://states and de://autobahnen payloads as InMemoryTransport without mutating cache or rate-limiter state", async () => {
      const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("Unexpected fetch"));
      vi.stubGlobal("fetch", fetchMock);

      const baseline = await readInMemoryResources();
      const cache = new TtlLruCache<CachedJsonEnvelope>({ maxEntries: DEFAULT_CACHE_MAX_ENTRIES });
      const rateLimiter = new HostRateLimiter();
      const rateLimiterSpy = vi.spyOn(rateLimiter, "consume");

      const worker = createWorkerHandler({ cache, rateLimiter, edgeCache: null });
      const responses: Response[] = [];

      await withWorkerClient(
        worker,
        async (client) => {
          const statusBefore = await readStatusResource(client);
          expect(statusBefore.payload.cache).toEqual({
            size: 0,
            maxEntries: DEFAULT_CACHE_MAX_ENTRIES,
            hits: 0,
            misses: 0,
          });

          const { resources } = await client.listResources();
          expect(resources).toEqual(baseline.resources);

          const states = await readStatesResource(client);
          expect(states.uri).toBe(STATES_RESOURCE_URI);
          expect(states.mimeType).toBe("application/json");
          expect(states.rawText).toBe(baseline.states.rawText);
          expect(states.payload).toEqual(baseline.states.payload);

          const autobahnen = await readAutobahnenResource(client);
          expect(autobahnen.uri).toBe(AUTOBAHNEN_RESOURCE_URI);
          expect(autobahnen.mimeType).toBe("application/json");
          expect(autobahnen.rawText).toBe(baseline.autobahnen.rawText);
          expect(autobahnen.payload).toEqual(baseline.autobahnen.payload);

          const statusAfter = await readStatusResource(client);
          expect(statusAfter.payload.cache).toEqual(statusBefore.payload.cache);
        },
        {
          onResponse(response) {
            responses.push(response);
          },
        },
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(rateLimiterSpy).not.toHaveBeenCalled();
      expect(responses.length).toBeGreaterThan(0);
      for (const response of responses) {
        expectCorsHeaders(response.headers);
      }
    });
  });

  describe("pack-filter invariance (?packs= and X-Mcp-Packs)", () => {
    it.each([
      ["?packs=geo query parameter", `${WORKER_MCP_URL}?packs=geo`, undefined],
      ["?packs=business query parameter", `${WORKER_MCP_URL}?packs=business`, undefined],
      ["X-Mcp-Packs: geo header", WORKER_MCP_URL, { [PACKS_HEADER]: "geo" }],
      ["X-Mcp-Packs: business header", WORKER_MCP_URL, { [PACKS_HEADER]: "business" }],
      [
        "?packs=geo with X-Mcp-Packs: business header",
        `${WORKER_MCP_URL}?packs=geo`,
        { [PACKS_HEADER]: "business" },
      ],
    ])(
      "exposes and serves all static reference resources identically under %s without affecting subsequent callers",
      async (_label, url, headers) => {
        const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("Unexpected fetch"));
        vi.stubGlobal("fetch", fetchMock);

        const baseline = await readInMemoryResources();
        const worker = createWorkerHandler({ edgeCache: null });
        const responses: Response[] = [];

        await withWorkerClient(
          worker,
          async (client) => {
            const { resources } = await client.listResources();
            expect(resources.map((resource) => resource.uri)).toEqual([...CANONICAL_RESOURCE_URIS]);

            const [states, autobahnen] = await Promise.all([
              readStatesResource(client),
              readAutobahnenResource(client),
            ]);
            expect(states.rawText).toBe(baseline.states.rawText);
            expect(autobahnen.rawText).toBe(baseline.autobahnen.rawText);
          },
          {
            url,
            ...(headers !== undefined ? { headers } : {}),
            onResponse(response) {
              responses.push(response);
            },
          },
        );

        await withWorkerClient(worker, async (client) => {
          const { tools } = await client.listTools();
          expect(tools.map((tool) => tool.name)).toEqual([...EXPECTED_DEFAULT_TOOLS]);

          const { resources } = await client.listResources();
          expect(resources.map((resource) => resource.uri)).toEqual([...CANONICAL_RESOURCE_URIS]);
        });

        expect(fetchMock).not.toHaveBeenCalled();
        expect(responses.length).toBeGreaterThan(0);
        for (const response of responses) {
          expectCorsHeaders(response.headers);
        }
      },
    );
  });

  describe("credential isolation and unknown-resource secret hygiene", () => {
    it("isolates concurrent authenticated, unauthenticated, and pack-filtered callers across resource reads without leaking X-*-Api-Key headers", async () => {
      const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("Unexpected fetch"));
      vi.stubGlobal("fetch", fetchMock);

      const baseline = await readInMemoryResources();
      const logger = createSpyLogger();
      const worker = createWorkerHandler({ edgeCache: null, logger });
      const secrets = {
        tk: "tk-worker-resource-secret-aaa",
        dip: "dip-worker-resource-secret-bbb",
        lobby: "lobby-worker-resource-secret-ccc",
      };

      const [authed, unauthed, filtered] = await Promise.all([
        withWorkerClient(
          worker,
          async (client) => {
            const { resources } = await client.listResources();
            const states = await readStatesResource(client);
            const autobahnen = await readAutobahnenResource(client);
            const status = await readStatusResource(client);
            return { resources, states, autobahnen, status };
          },
          {
            headers: {
              [KEY_HEADERS.tankerkoenig]: secrets.tk,
              [KEY_HEADERS.bundestagDip]: secrets.dip,
              [KEY_HEADERS.lobbyregister]: secrets.lobby,
            },
          },
        ),
        withWorkerClient(worker, async (client) => {
          const { resources } = await client.listResources();
          const states = await readStatesResource(client);
          const autobahnen = await readAutobahnenResource(client);
          const status = await readStatusResource(client);
          return { resources, states, autobahnen, status };
        }),
        withWorkerClient(
          worker,
          async (client) => {
            const { resources } = await client.listResources();
            const states = await readStatesResource(client);
            const autobahnen = await readAutobahnenResource(client);
            return { resources, states, autobahnen };
          },
          { url: `${WORKER_MCP_URL}?packs=business` },
        ),
      ]);

      for (const session of [authed, unauthed, filtered]) {
        expect(session.resources.map((resource) => resource.uri)).toEqual([
          ...CANONICAL_RESOURCE_URIS,
        ]);
        expect(session.states.rawText).toBe(baseline.states.rawText);
        expect(session.autobahnen.rawText).toBe(baseline.autobahnen.rawText);
      }

      expect(authed.status.payload.toolCount).toBe(20);
      expect(unauthed.status.payload.toolCount).toBe(17);

      // Sequential unauthenticated follow-up caller stays strictly zero-key
      await withWorkerClient(worker, async (client) => {
        const { tools } = await client.listTools();
        expect(tools.map((tool) => tool.name)).toEqual([...EXPECTED_DEFAULT_TOOLS]);
        const states = await readStatesResource(client);
        const autobahnen = await readAutobahnenResource(client);
        expect(states.rawText).toBe(baseline.states.rawText);
        expect(autobahnen.rawText).toBe(baseline.autobahnen.rawText);
      });

      const allOutputs = [
        authed.states.rawText,
        authed.autobahnen.rawText,
        authed.status.rawText,
        unauthed.states.rawText,
        unauthed.autobahnen.rawText,
        unauthed.status.rawText,
        filtered.states.rawText,
        filtered.autobahnen.rawText,
      ].join("\n");
      const allLogs = JSON.stringify([
        ...vi.mocked(logger.debug).mock.calls,
        ...vi.mocked(logger.info).mock.calls,
        ...vi.mocked(logger.warn).mock.calls,
        ...vi.mocked(logger.error).mock.calls,
      ]);

      for (const secret of Object.values(secrets)) {
        expect(allOutputs).not.toContain(secret);
        expect(allLogs).not.toContain(secret);
      }

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("never forwards Worker env secrets into resource payloads or alters resource availability", async () => {
      const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("Unexpected fetch"));
      vi.stubGlobal("fetch", fetchMock);

      const envWithSecrets = {
        DE_MCP_PACKS: "geo",
        TANKERKOENIG_API_KEY: "env-secret-tk-never-leak",
        BUNDESTAG_DIP_API_KEY: "env-secret-dip-never-leak",
        LOBBYREGISTER_API_KEY: "env-secret-lobby-never-leak",
      } as unknown as Env;

      const worker = createWorkerHandler({ edgeCache: null });

      await withWorkerClient(
        worker,
        async (client) => {
          const { resources } = await client.listResources();
          expect(resources.map((resource) => resource.uri)).toEqual([...CANONICAL_RESOURCE_URIS]);

          const [states, autobahnen, status] = await Promise.all([
            readStatesResource(client),
            readAutobahnenResource(client),
            readStatusResource(client),
          ]);
          expect(states.payload.count).toBe(16);
          expect(autobahnen.payload.count).toBe(autobahnen.payload.autobahnen.length);
          expect(status.payload.toolCount).toBe(17);

          const combined = `${states.rawText}\n${autobahnen.rawText}\n${status.rawText}`;
          expect(combined).not.toContain("env-secret-");
        },
        { env: envWithSecrets },
      );

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("returns MCP InvalidParams with CORS headers and zero secret leakage when reading unknown URI de://unknown", async () => {
      const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error("Unexpected fetch"));
      vi.stubGlobal("fetch", fetchMock);

      const logger = createSpyLogger();
      const worker = createWorkerHandler({ edgeCache: null, logger });
      const secrets = {
        tk: "tk-unknown-uri-leak-guard-111",
        dip: "dip-unknown-uri-leak-guard-222",
        lobby: "lobby-unknown-uri-leak-guard-333",
      };
      const responses: Response[] = [];

      await withWorkerClient(
        worker,
        async (client) => {
          await expect(client.readResource({ uri: "de://unknown" })).rejects.toSatisfy(
            (error: unknown) => {
              if (!(error instanceof McpError) || error.code !== ErrorCode.InvalidParams) {
                return false;
              }
              return Object.values(secrets).every((secret) => !error.message.includes(secret));
            },
          );
        },
        {
          headers: {
            [KEY_HEADERS.tankerkoenig]: secrets.tk,
            [KEY_HEADERS.bundestagDip]: secrets.dip,
            [KEY_HEADERS.lobbyregister]: secrets.lobby,
          },
          onResponse(response) {
            responses.push(response);
          },
        },
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(responses.length).toBeGreaterThan(0);
      for (const response of responses) {
        expectCorsHeaders(response.headers);
      }

      const allLogs = JSON.stringify([
        ...vi.mocked(logger.debug).mock.calls,
        ...vi.mocked(logger.info).mock.calls,
        ...vi.mocked(logger.warn).mock.calls,
        ...vi.mocked(logger.error).mock.calls,
      ]);
      for (const secret of Object.values(secrets)) {
        expect(allLogs).not.toContain(secret);
      }
    });
  });
});
