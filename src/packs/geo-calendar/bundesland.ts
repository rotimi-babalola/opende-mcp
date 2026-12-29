import { z } from "zod";

export const BUNDESLAND_CODES = [
  "BW",
  "BY",
  "BE",
  "BB",
  "HB",
  "HH",
  "HE",
  "MV",
  "NI",
  "NW",
  "RP",
  "SL",
  "SN",
  "ST",
  "SH",
  "TH",
] as const;

export const BundeslandCode = z.enum(BUNDESLAND_CODES);
export type BundeslandCode = z.infer<typeof BundeslandCode>;

export const TAGESSCHAU_REGION_IDS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
] as const;

export type TagesschauRegionId = (typeof TAGESSCHAU_REGION_IDS)[number];

export interface BundeslandInfo {
  readonly code: BundeslandCode;
  readonly nameDe: string;
  readonly nameEn: string;
  readonly capital: string;
  readonly agsKey: string;
  readonly tagesschauRegionId: TagesschauRegionId;
  readonly schulferienSlug: string;
}

export const BUNDESLAENDER: Readonly<Record<BundeslandCode, BundeslandInfo>> = Object.freeze({
  BW: Object.freeze({
    code: "BW",
    nameDe: "Baden-Württemberg",
    nameEn: "Baden-Württemberg",
    capital: "Stuttgart",
    agsKey: "08",
    tagesschauRegionId: 1,
    schulferienSlug: "baden-wuerttemberg",
  }),
  BY: Object.freeze({
    code: "BY",
    nameDe: "Bayern",
    nameEn: "Bavaria",
    capital: "München",
    agsKey: "09",
    tagesschauRegionId: 2,
    schulferienSlug: "bayern",
  }),
  BE: Object.freeze({
    code: "BE",
    nameDe: "Berlin",
    nameEn: "Berlin",
    capital: "Berlin",
    agsKey: "11",
    tagesschauRegionId: 3,
    schulferienSlug: "berlin",
  }),
  BB: Object.freeze({
    code: "BB",
    nameDe: "Brandenburg",
    nameEn: "Brandenburg",
    capital: "Potsdam",
    agsKey: "12",
    tagesschauRegionId: 4,
    schulferienSlug: "brandenburg",
  }),
  HB: Object.freeze({
    code: "HB",
    nameDe: "Bremen",
    nameEn: "Bremen",
    capital: "Bremen",
    agsKey: "04",
    tagesschauRegionId: 5,
    schulferienSlug: "bremen",
  }),
  HH: Object.freeze({
    code: "HH",
    nameDe: "Hamburg",
    nameEn: "Hamburg",
    capital: "Hamburg",
    agsKey: "02",
    tagesschauRegionId: 6,
    schulferienSlug: "hamburg",
  }),
  HE: Object.freeze({
    code: "HE",
    nameDe: "Hessen",
    nameEn: "Hesse",
    capital: "Wiesbaden",
    agsKey: "06",
    tagesschauRegionId: 7,
    schulferienSlug: "hessen",
  }),
  MV: Object.freeze({
    code: "MV",
    nameDe: "Mecklenburg-Vorpommern",
    nameEn: "Mecklenburg-Western Pomerania",
    capital: "Schwerin",
    agsKey: "13",
    tagesschauRegionId: 8,
    schulferienSlug: "mecklenburg-vorpommern",
  }),
  NI: Object.freeze({
    code: "NI",
    nameDe: "Niedersachsen",
    nameEn: "Lower Saxony",
    capital: "Hannover",
    agsKey: "03",
    tagesschauRegionId: 9,
    schulferienSlug: "niedersachsen",
  }),
  NW: Object.freeze({
    code: "NW",
    nameDe: "Nordrhein-Westfalen",
    nameEn: "North Rhine-Westphalia",
    capital: "Düsseldorf",
    agsKey: "05",
    tagesschauRegionId: 10,
    schulferienSlug: "nordrhein-westfalen",
  }),
  RP: Object.freeze({
    code: "RP",
    nameDe: "Rheinland-Pfalz",
    nameEn: "Rhineland-Palatinate",
    capital: "Mainz",
    agsKey: "07",
    tagesschauRegionId: 11,
    schulferienSlug: "rheinland-pfalz",
  }),
  SL: Object.freeze({
    code: "SL",
    nameDe: "Saarland",
    nameEn: "Saarland",
    capital: "Saarbrücken",
    agsKey: "10",
    tagesschauRegionId: 12,
    schulferienSlug: "saarland",
  }),
  SN: Object.freeze({
    code: "SN",
    nameDe: "Sachsen",
    nameEn: "Saxony",
    capital: "Dresden",
    agsKey: "14",
    tagesschauRegionId: 13,
    schulferienSlug: "sachsen",
  }),
  ST: Object.freeze({
    code: "ST",
    nameDe: "Sachsen-Anhalt",
    nameEn: "Saxony-Anhalt",
    capital: "Magdeburg",
    agsKey: "15",
    tagesschauRegionId: 14,
    schulferienSlug: "sachsen-anhalt",
  }),
  SH: Object.freeze({
    code: "SH",
    nameDe: "Schleswig-Holstein",
    nameEn: "Schleswig-Holstein",
    capital: "Kiel",
    agsKey: "01",
    tagesschauRegionId: 15,
    schulferienSlug: "schleswig-holstein",
  }),
  TH: Object.freeze({
    code: "TH",
    nameDe: "Thüringen",
    nameEn: "Thuringia",
    capital: "Erfurt",
    agsKey: "16",
    tagesschauRegionId: 16,
    schulferienSlug: "thueringen",
  }),
});

const AGS_KEY_TO_CODE: ReadonlyMap<string, BundeslandCode> = new Map(
  BUNDESLAND_CODES.map((code) => [BUNDESLAENDER[code].agsKey, code]),
);

const NAME_TO_CODE: ReadonlyMap<string, BundeslandCode> = new Map(
  BUNDESLAND_CODES.flatMap((code) => {
    const info = BUNDESLAENDER[code];
    return [[info.nameDe.toLowerCase(), code] as const, [info.nameEn.toLowerCase(), code] as const];
  }),
);

const CODE_TO_CODE: ReadonlyMap<string, BundeslandCode> = new Map(
  BUNDESLAND_CODES.map((code) => [code.toLowerCase(), code]),
);

export function resolveBundeslandCodeFromAgsKey(agsKey: string): BundeslandCode | undefined {
  return AGS_KEY_TO_CODE.get(agsKey.trim());
}

export function resolveBundeslandCodeFromName(name: string): BundeslandCode | undefined {
  return NAME_TO_CODE.get(name.trim().toLowerCase());
}

export function resolveBundeslandCode(input: string): BundeslandCode | undefined {
  const normalized = input.trim().toLowerCase();
  return CODE_TO_CODE.get(normalized) ?? NAME_TO_CODE.get(normalized);
}
