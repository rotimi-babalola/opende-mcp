import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  BUNDESLAENDER,
  BUNDESLAND_CODES,
  type BundeslandCode,
  type TagesschauRegionId,
} from "../packs/geo-calendar/index.js";

export const STATES_RESOURCE_URI = "de://states";
export const STATES_RESOURCE_NAME = "german-states";
export const STATES_RESOURCE_TITLE = "German Federal States (Bundesländer) Reference";
export const STATES_RESOURCE_DESCRIPTION =
  "Static reference catalog of all 16 German federal states (Bundesländer) with 2-letter codes, ISO 3166-2:DE codes, German and English names, capitals, 2-digit AGS/ARS prefixes, and ARD Tagesschau region IDs.";

export type IsoBundeslandCode = `DE-${BundeslandCode}`;

export interface StateReferenceEntry {
  readonly code: BundeslandCode;
  readonly isoCode: IsoBundeslandCode;
  readonly nameDe: string;
  readonly nameEn: string;
  readonly capital: string;
  readonly arsPrefix: string;
  readonly tagesschauRegionId: TagesschauRegionId;
}

export interface StatesResourceNotes {
  readonly code: string;
  readonly arsPrefix: string;
  readonly tagesschauRegionId: string;
  readonly numberingWarning: string;
}

export interface StatesResourcePayload {
  readonly count: 16;
  readonly notes: StatesResourceNotes;
  readonly states: readonly StateReferenceEntry[];
}

const STATES_RESOURCE_NOTES: StatesResourceNotes = Object.freeze({
  code: "Use the 2-letter Bundesland code (BW–TH) for de_public_holidays, de_school_holidays, de_air_quality, and de_food_recalls.",
  arsPrefix:
    "2-digit German AGS/ARS federal state prefix (01–16, ordered geographically from Schleswig-Holstein=01). de_official_warnings expects a 12-digit district ARS code starting with this 2-digit prefix.",
  tagesschauRegionId:
    "Integer 1–16 (ordered alphabetically from Baden-Württemberg=1 through Thüringen=16) for regional de_news queries.",
  numberingWarning:
    "arsPrefix and tagesschauRegionId use different numbering schemes and are not interchangeable (for example, Bayern has arsPrefix '09' but tagesschauRegionId 2; Schleswig-Holstein has arsPrefix '01' but tagesschauRegionId 15).",
});

export const STATES_REFERENCE_ENTRIES: readonly StateReferenceEntry[] = Object.freeze(
  BUNDESLAND_CODES.map((code) => {
    const info = BUNDESLAENDER[code];
    return Object.freeze({
      code: info.code,
      isoCode: `DE-${info.code}` as IsoBundeslandCode,
      nameDe: info.nameDe,
      nameEn: info.nameEn,
      capital: info.capital,
      arsPrefix: info.agsKey,
      tagesschauRegionId: info.tagesschauRegionId,
    });
  }),
);

export const STATES_RESOURCE_PAYLOAD: StatesResourcePayload = Object.freeze({
  count: 16 as const,
  notes: STATES_RESOURCE_NOTES,
  states: STATES_REFERENCE_ENTRIES,
});

const STATES_RESOURCE_JSON = JSON.stringify(STATES_RESOURCE_PAYLOAD);

export function registerStatesResource(server: McpServer): string {
  server.registerResource(
    STATES_RESOURCE_NAME,
    STATES_RESOURCE_URI,
    {
      title: STATES_RESOURCE_TITLE,
      description: STATES_RESOURCE_DESCRIPTION,
      mimeType: "application/json",
    },
    (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: STATES_RESOURCE_JSON,
        },
      ],
    }),
  );

  return STATES_RESOURCE_URI;
}
