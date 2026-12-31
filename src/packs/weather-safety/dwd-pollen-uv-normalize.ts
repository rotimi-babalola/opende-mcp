import { z } from "zod";
import { compareCodeUnits, trimNonEmpty } from "./shared.js";

export const POLLEN_UV_TYPES = ["pollen", "uv", "both"] as const;

export type PollenUvType = (typeof POLLEN_UV_TYPES)[number];

export const POLLEN_ALLERGENS = [
  "Hasel",
  "Erle",
  "Esche",
  "Birke",
  "Graeser",
  "Roggen",
  "Beifuss",
  "Ambrosia",
] as const;

export type PollenAllergen = (typeof POLLEN_ALLERGENS)[number];

export type PollenSeverityLabel =
  | "none"
  | "none to low"
  | "low"
  | "low to moderate"
  | "moderate"
  | "moderate to high"
  | "high"
  | "unknown";

/**
 * DWD publishes pollen load as categorical codes (see the feed `legend`):
 * id1="0" ... id7="3", sometimes as two-day ranges such as "0-1".
 * Anything outside this table (missing, empty, unexpected) is "unknown".
 */
export const POLLEN_SEVERITY_LABELS: Readonly<Record<string, PollenSeverityLabel>> = Object.freeze({
  "0": "none",
  "0-1": "none to low",
  "1": "low",
  "1-2": "low to moderate",
  "2": "moderate",
  "2-3": "moderate to high",
  "3": "high",
});

export type UvIndexLevel = "low" | "moderate" | "high" | "very high" | "extreme" | "unknown";

/**
 * Canonical German allergen names mapped to themselves plus common English
 * aliases, all keyed lowercased for case-insensitive lookup.
 */
export const POLLEN_ALLERGEN_ALIASES: Readonly<Record<string, PollenAllergen>> = Object.freeze({
  hasel: "Hasel",
  hazel: "Hasel",
  erle: "Erle",
  alder: "Erle",
  esche: "Esche",
  ash: "Esche",
  birke: "Birke",
  birch: "Birke",
  graeser: "Graeser",
  gräser: "Graeser",
  grass: "Graeser",
  roggen: "Roggen",
  rye: "Roggen",
  beifuss: "Beifuss",
  mugwort: "Beifuss",
  ambrosia: "Ambrosia",
  ragweed: "Ambrosia",
});

const pollenCellSchema = z.union([z.string(), z.number()]);

export const dwdPollenEntrySchema = z.object({
  region_id: z.number().optional(),
  region_name: z.string(),
  partregion_id: z.number().optional(),
  partregion_name: z.string().optional(),
  Pollen: z.record(z.string(), z.record(z.string(), pollenCellSchema)),
});

export const dwdPollenResponseSchema = z.object({
  last_update: z.string().optional(),
  sender: z.string().optional(),
  content: z.array(dwdPollenEntrySchema),
  legend: z.record(z.string(), z.unknown()).optional(),
  next_update: z.string().optional(),
  name: z.string().optional(),
});

const uvValueSchema = z.union([z.number(), z.string()]);

export const dwdUvCitySchema = z.object({
  city: z.string(),
  forecast: z.object({
    today: uvValueSchema.optional(),
    tomorrow: uvValueSchema.optional(),
    dayafter_to: uvValueSchema.optional(),
  }),
});

export const dwdUvResponseSchema = z.object({
  last_update: z.string().optional(),
  sender: z.string().optional(),
  forecast_day: z.string().optional(),
  name: z.string().optional(),
  content: z.array(dwdUvCitySchema),
  next_update: z.string().optional(),
});

export type DwdPollenEntry = z.infer<typeof dwdPollenEntrySchema>;
export type DwdPollenResponse = z.infer<typeof dwdPollenResponseSchema>;
export type DwdUvCity = z.infer<typeof dwdUvCitySchema>;
export type DwdUvResponse = z.infer<typeof dwdUvResponseSchema>;

export interface NormalizedPollenAllergen {
  allergen: PollenAllergen;
  today: PollenSeverityLabel;
  tomorrow: PollenSeverityLabel;
  dayAfterTomorrow: PollenSeverityLabel;
}

export interface NormalizedPollenRegion {
  region: string;
  partregion: string | null;
  allergens: NormalizedPollenAllergen[];
}

export interface NormalizedUvForecast {
  index: number | null;
  level: UvIndexLevel;
}

export interface NormalizedUvCity {
  city: string;
  today: NormalizedUvForecast;
  tomorrow: NormalizedUvForecast;
  dayAfterTomorrow: NormalizedUvForecast;
}

export function pollenSeverityLabel(raw: unknown): PollenSeverityLabel {
  const code =
    typeof raw === "string"
      ? trimNonEmpty(raw)
      : typeof raw === "number" && Number.isFinite(raw)
        ? String(raw)
        : undefined;
  if (code === undefined) {
    return "unknown";
  }
  const label: PollenSeverityLabel | undefined = POLLEN_SEVERITY_LABELS[code];
  return label ?? "unknown";
}

export function parseUvIndex(raw: unknown): number | undefined {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : undefined;
  }
  if (typeof raw === "string") {
    const parsed = Number.parseFloat(raw.trim());
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function uvIndexLevel(index: number | null | undefined): UvIndexLevel {
  if (index === null || index === undefined || !Number.isFinite(index) || index < 0) {
    return "unknown";
  }
  if (index <= 2) {
    return "low";
  }
  if (index <= 5) {
    return "moderate";
  }
  if (index <= 7) {
    return "high";
  }
  if (index <= 10) {
    return "very high";
  }
  return "extreme";
}

export function resolvePollenAllergen(raw: string | undefined): PollenAllergen | undefined {
  const needle = trimNonEmpty(raw);
  if (needle === undefined) {
    return undefined;
  }
  const resolved: PollenAllergen | undefined = POLLEN_ALLERGEN_ALIASES[needle.toLowerCase()];
  return resolved;
}

function normalizePollenAllergens(
  pollen: Record<string, Record<string, string | number>>,
): NormalizedPollenAllergen[] {
  const cellByCanonical = new Map<PollenAllergen, Record<string, string | number>>();
  for (const [key, cell] of Object.entries(pollen)) {
    const canonical = resolvePollenAllergen(key);
    if (canonical === undefined || cellByCanonical.has(canonical)) {
      continue;
    }
    cellByCanonical.set(canonical, cell);
  }
  return POLLEN_ALLERGENS.flatMap((canonical) => {
    const cell = cellByCanonical.get(canonical);
    if (cell === undefined) {
      return [];
    }
    return [
      {
        allergen: canonical,
        today: pollenSeverityLabel(cell["today"]),
        tomorrow: pollenSeverityLabel(cell["tomorrow"]),
        dayAfterTomorrow: pollenSeverityLabel(cell["dayafter_to"]),
      },
    ];
  });
}

export function parseDwdPollenRegions(payload: DwdPollenResponse): NormalizedPollenRegion[] {
  const regions: NormalizedPollenRegion[] = [];
  for (const entry of payload.content) {
    const region = trimNonEmpty(entry.region_name);
    if (region === undefined) {
      continue;
    }
    const allergens = normalizePollenAllergens(entry.Pollen);
    if (allergens.length === 0) {
      continue;
    }
    regions.push({
      region,
      partregion: trimNonEmpty(entry.partregion_name) ?? null,
      allergens,
    });
  }
  regions.sort((a, b) => {
    const regionDiff = compareCodeUnits(a.region.toLowerCase(), b.region.toLowerCase());
    if (regionDiff !== 0) {
      return regionDiff;
    }
    return compareCodeUnits((a.partregion ?? "").toLowerCase(), (b.partregion ?? "").toLowerCase());
  });
  return regions;
}

function normalizeUvForecast(raw: number | string | undefined): NormalizedUvForecast {
  const index = parseUvIndex(raw);
  return { index: index ?? null, level: uvIndexLevel(index) };
}

export function parseDwdUvCities(payload: DwdUvResponse): NormalizedUvCity[] {
  const cities: NormalizedUvCity[] = [];
  for (const entry of payload.content) {
    const city = trimNonEmpty(entry.city);
    if (city === undefined) {
      continue;
    }
    cities.push({
      city,
      today: normalizeUvForecast(entry.forecast.today),
      tomorrow: normalizeUvForecast(entry.forecast.tomorrow),
      dayAfterTomorrow: normalizeUvForecast(entry.forecast.dayafter_to),
    });
  }
  cities.sort((a, b) => compareCodeUnits(a.city.toLowerCase(), b.city.toLowerCase()));
  return cities;
}
