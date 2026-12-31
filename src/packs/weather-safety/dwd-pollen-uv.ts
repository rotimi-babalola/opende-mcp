import { z } from "zod";
import { ToolInputError } from "../../core/errors.js";
import { formatToolResult } from "../../core/format.js";
import {
  READ_ONLY_TOOL_ANNOTATIONS,
  defineTool,
  type InferToolInput,
} from "../../core/registry.js";
import {
  latestIsoTimestamp,
  matchesCaseInsensitive,
  omitUndefined,
  trimNonEmpty,
} from "./shared.js";
import {
  POLLEN_ALLERGENS,
  POLLEN_UV_TYPES,
  dwdPollenResponseSchema,
  dwdUvResponseSchema,
  parseDwdPollenRegions,
  parseDwdUvCities,
  resolvePollenAllergen,
  type NormalizedPollenRegion,
  type NormalizedUvCity,
  type PollenAllergen,
} from "./dwd-pollen-uv-normalize.js";

export {
  POLLEN_ALLERGENS,
  POLLEN_SEVERITY_LABELS,
  POLLEN_UV_TYPES,
} from "./dwd-pollen-uv-normalize.js";

export type {
  DwdPollenResponse,
  DwdUvResponse,
  NormalizedPollenAllergen,
  NormalizedPollenRegion,
  NormalizedUvCity,
  NormalizedUvForecast,
  PollenAllergen,
  PollenSeverityLabel,
  PollenUvType,
  UvIndexLevel,
} from "./dwd-pollen-uv-normalize.js";

export const DWD_POLLEN_UV_SOURCE = "opendata.dwd.de";
export const DWD_POLLEN_FEED_URL =
  "https://opendata.dwd.de/climate_environment/health/alerts/s31fg.json";
export const DWD_UV_FEED_URL = "https://opendata.dwd.de/climate_environment/health/alerts/uvi.json";
export const DWD_POLLEN_UV_TTL_SECONDS = 3600;

const dwdPollenUvInputShape = {
  type: z
    .enum(POLLEN_UV_TYPES)
    .default("both")
    .describe("Which feed to fetch: 'pollen' (pollen danger index), 'uv' (UV index), or 'both'"),
  region: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Case-insensitive substring filter on the pollen region or part-region name (e.g. 'Bayern', 'Schleswig')",
    ),
  city: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Case-insensitive substring filter on the UV city name; for pollen it also matches region and part-region names",
    ),
  allergen: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Canonical German allergen name or English alias (hazel, alder, ash, birch, grass, rye, mugwort, ragweed); applies to pollen output only",
    ),
};

type DwdPollenUvInput = InferToolInput<typeof dwdPollenUvInputShape>;

function matchesPollenLocation(region: NormalizedPollenRegion, input: DwdPollenUvInput): boolean {
  return (
    matchesCaseInsensitive(input.region, region.region, region.partregion ?? "") &&
    matchesCaseInsensitive(input.city, region.region, region.partregion ?? "")
  );
}

function matchesUvCity(city: NormalizedUvCity, input: DwdPollenUvInput): boolean {
  return matchesCaseInsensitive(input.city, city.city);
}

export const dwdPollenUvTool = defineTool({
  name: "de_pollen_uv",
  pack: "weather",
  title: "DWD Pollen and UV Index",
  description:
    "Current pollen danger index (Hasel, Erle, Esche, Birke, Graeser, Roggen, Beifuss, Ambrosia) and UV index forecast for German regions and cities from Deutscher Wetterdienst open data, with today/tomorrow/day-after-tomorrow values.",
  source: DWD_POLLEN_UV_SOURCE,
  inputSchema: dwdPollenUvInputShape,
  annotations: READ_ONLY_TOOL_ANNOTATIONS,
  async execute(input: DwdPollenUvInput, ctx) {
    const allergen: PollenAllergen | undefined = resolvePollenAllergen(input.allergen);
    if (input.allergen !== undefined && allergen === undefined) {
      const message = `Unknown allergen "${input.allergen}". Pass one of: ${POLLEN_ALLERGENS.join(", ")} (or English aliases: hazel, alder, ash, birch, grass, rye, mugwort, ragweed).`;
      throw new ToolInputError(message, [{ path: "allergen", message }]);
    }

    const wantsPollen = input.type === "pollen" || input.type === "both";
    const wantsUv = input.type === "uv" || input.type === "both";

    const [pollenResult, uvResult] = await Promise.all([
      wantsPollen
        ? ctx.http.fetchJson(DWD_POLLEN_FEED_URL, {
            schema: dwdPollenResponseSchema,
            ttlSeconds: DWD_POLLEN_UV_TTL_SECONDS,
          })
        : Promise.resolve(undefined),
      wantsUv
        ? ctx.http.fetchJson(DWD_UV_FEED_URL, {
            schema: dwdUvResponseSchema,
            ttlSeconds: DWD_POLLEN_UV_TTL_SECONDS,
          })
        : Promise.resolve(undefined),
    ]);

    const data: Record<string, unknown> = {
      filters: omitUndefined({
        type: input.type,
        region: input.region,
        city: input.city,
        allergen,
      }),
    };

    if (pollenResult !== undefined) {
      const allRegions = parseDwdPollenRegions(pollenResult.data);
      const regions = allRegions
        .filter((region) => matchesPollenLocation(region, input))
        .map((region) => ({
          ...region,
          allergens:
            allergen === undefined
              ? region.allergens
              : region.allergens.filter((entry) => entry.allergen === allergen),
        }))
        .filter((region) => region.allergens.length > 0);
      data["pollen"] = {
        lastUpdate: trimNonEmpty(pollenResult.data.last_update) ?? null,
        count: regions.length,
        totalMatched: allRegions.length,
        regions,
      };
    }

    if (uvResult !== undefined) {
      const allCities = parseDwdUvCities(uvResult.data);
      const cities = allCities.filter((city) => matchesUvCity(city, input));
      data["uv"] = {
        forecastDay: trimNonEmpty(uvResult.data.forecast_day) ?? null,
        lastUpdate: trimNonEmpty(uvResult.data.last_update) ?? null,
        count: cities.length,
        totalMatched: allCities.length,
        cities,
      };
    }

    return formatToolResult({
      source: DWD_POLLEN_UV_SOURCE,
      retrievedAt: latestIsoTimestamp(pollenResult?.retrievedAt, uvResult?.retrievedAt),
      cached:
        (pollenResult === undefined || pollenResult.cached) &&
        (uvResult === undefined || uvResult.cached),
      maxResponseChars: ctx.config.maxResponseChars,
      data,
    });
  },
});
