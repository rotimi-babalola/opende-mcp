import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { BundeslandCode } from "../packs/geo-calendar/index.js";

export const AUTOBAHNEN_RESOURCE_URI = "de://autobahnen";
export const AUTOBAHNEN_RESOURCE_NAME = "german-autobahnen";
export const AUTOBAHNEN_RESOURCE_TITLE = "German Autobahn Corridors Reference";
export const AUTOBAHNEN_RESOURCE_DESCRIPTION =
  "Curated static reference catalog of major German Autobahn motorways (A1–A99) with corridor tiers, orientations, anchor cities, traversed federal states, and numbering conventions for de_autobahn_status.";

export type AutobahnTier = "national" | "regional";
export type AutobahnOrientation = "north-south" | "west-east" | "ring" | "regional";

export interface AutobahnReferenceEntry {
  readonly roadId: string;
  readonly tier: AutobahnTier;
  readonly orientation: AutobahnOrientation;
  readonly corridor: string;
  readonly states: readonly BundeslandCode[];
}

export interface AutobahnenResourcePayload {
  readonly count: number;
  readonly numberingGuide: string;
  readonly autobahnen: readonly AutobahnReferenceEntry[];
}

const AUTOBAHNEN_NUMBERING_GUIDE =
  "German Autobahnen follow a structured numbering system: single-digit numbers (A1–A9) denote nationwide trunk corridors (odd = north–south, even = west–east); two-digit numbers (A10–A99) denote major regional corridors and metropolitan rings grouped by region; three-digit numbers (A100–A999) denote shorter urban spurs and local connectors. This static catalog covers major A1–A99 corridors; call de_autobahn_status without roadId for the full live catalog from verkehr.autobahn.de (including 3-digit urban spurs and letter-suffixed branches such as A100 or A99a).";

function freezeAutobahnEntry(
  roadId: string,
  tier: AutobahnTier,
  orientation: AutobahnOrientation,
  corridor: string,
  states: readonly BundeslandCode[],
): AutobahnReferenceEntry {
  return Object.freeze({
    roadId,
    tier,
    orientation,
    corridor,
    states: Object.freeze([...states]),
  });
}

export const AUTOBAHNEN_REFERENCE_ENTRIES: readonly AutobahnReferenceEntry[] = Object.freeze([
  freezeAutobahnEntry(
    "A1",
    "national",
    "north-south",
    "Heiligenhafen (Fehmarn) – Lübeck – Hamburg – Bremen – Osnabrück – Münster – Dortmund – Köln – Trier – Saarbrücken",
    ["SH", "HH", "NI", "HB", "NW", "RP", "SL"],
  ),
  freezeAutobahnEntry(
    "A2",
    "national",
    "west-east",
    "Oberhausen – Dortmund – Bielefeld – Hannover – Braunschweig – Magdeburg – Dreieck Werder (Berlin)",
    ["NW", "NI", "ST", "BB"],
  ),
  freezeAutobahnEntry(
    "A3",
    "national",
    "north-south",
    "Emmerich (NL border) – Oberhausen – Düsseldorf – Köln – Frankfurt am Main – Würzburg – Nürnberg – Regensburg – Passau (AT border)",
    ["NW", "RP", "HE", "BW", "BY"],
  ),
  freezeAutobahnEntry(
    "A4",
    "national",
    "west-east",
    "Aachen (NL border) – Köln – Olpe; Bad Hersfeld – Eisenach – Erfurt – Jena – Chemnitz – Dresden – Görlitz (PL border)",
    ["NW", "HE", "TH", "SN"],
  ),
  freezeAutobahnEntry(
    "A5",
    "national",
    "north-south",
    "Hattenbacher Dreieck – Gießen – Frankfurt am Main – Darmstadt – Heidelberg – Karlsruhe – Freiburg – Weil am Rhein (CH border)",
    ["HE", "BW"],
  ),
  freezeAutobahnEntry(
    "A6",
    "national",
    "west-east",
    "Saarbrücken (FR border) – Kaiserslautern – Mannheim – Heilbronn – Nürnberg – Amberg – Waidhaus (CZ border)",
    ["SL", "RP", "HE", "BW", "BY"],
  ),
  freezeAutobahnEntry(
    "A7",
    "national",
    "north-south",
    "Handewitt (DK border) – Flensburg – Hamburg – Hannover – Kassel – Fulda – Würzburg – Ulm – Memmingen – Füssen (AT border)",
    ["SH", "HH", "NI", "HE", "BY", "BW"],
  ),
  freezeAutobahnEntry(
    "A8",
    "national",
    "west-east",
    "Perl (LU border) – Saarlouis – Pirmasens; Karlsruhe – Stuttgart – Ulm – Augsburg – München – Rosenheim – Bad Reichenhall (AT border)",
    ["SL", "RP", "BW", "BY"],
  ),
  freezeAutobahnEntry(
    "A9",
    "national",
    "north-south",
    "Dreieck Potsdam (Berlin) – Dessau – Leipzig – Hof – Bayreuth – Nürnberg – Ingolstadt – München",
    ["BB", "ST", "SN", "TH", "BY"],
  ),
  freezeAutobahnEntry("A10", "regional", "ring", "Berliner Ring (orbital motorway around Berlin)", [
    "BB",
    "BE",
  ]),
  freezeAutobahnEntry(
    "A11",
    "regional",
    "north-south",
    "Dreieck Barnim (Berlin) – Eberswalde – Prenzlau – Pomellen (PL border / Szczecin)",
    ["BB", "MV"],
  ),
  freezeAutobahnEntry(
    "A12",
    "regional",
    "west-east",
    "Dreieck Spreeau (Berlin) – Fürstenwalde – Frankfurt (Oder) (PL border)",
    ["BB"],
  ),
  freezeAutobahnEntry(
    "A13",
    "regional",
    "north-south",
    "Schönefelder Kreuz (Berlin) – Lübbenau – Senftenberg – Dreieck Dresden-Nord",
    ["BB", "SN"],
  ),
  freezeAutobahnEntry(
    "A14",
    "regional",
    "north-south",
    "Wismar – Schwerin – Karstädt; Magdeburg – Halle (Saale) – Leipzig – Dreieck Nossen (Dresden)",
    ["MV", "BB", "ST", "SN"],
  ),
  freezeAutobahnEntry(
    "A19",
    "regional",
    "north-south",
    "Dreieck Wittstock/Dosse – Rostock (Baltic Sea)",
    ["BB", "MV"],
  ),
  freezeAutobahnEntry(
    "A20",
    "regional",
    "west-east",
    "Bad Segeberg – Lübeck – Wismar – Rostock – Greifswald – Kreuz Uckermark (Ostseeautobahn)",
    ["SH", "MV", "BB"],
  ),
  freezeAutobahnEntry(
    "A23",
    "regional",
    "north-south",
    "Heide – Itzehoe – Elmshorn – Hamburg-Nordwest (Westküstenautobahn)",
    ["SH", "HH"],
  ),
  freezeAutobahnEntry(
    "A24",
    "regional",
    "west-east",
    "Hamburg – Schwerin – Wittstock/Dosse – Dreieck Havelland (Berlin)",
    ["HH", "SH", "MV", "BB"],
  ),
  freezeAutobahnEntry(
    "A27",
    "regional",
    "north-south",
    "Cuxhaven – Bremerhaven – Bremen – Walsrode",
    ["NI", "HB"],
  ),
  freezeAutobahnEntry(
    "A28",
    "regional",
    "west-east",
    "Leer – Oldenburg – Delmenhorst – Stuhr (Bremen)",
    ["NI"],
  ),
  freezeAutobahnEntry(
    "A29",
    "regional",
    "north-south",
    "Wilhelmshaven – Oldenburg – Ahlhorner Heide",
    ["NI"],
  ),
  freezeAutobahnEntry(
    "A30",
    "regional",
    "west-east",
    "Bad Bentheim (NL border) – Rheine – Osnabrück – Bad Oeynhausen",
    ["NI", "NW"],
  ),
  freezeAutobahnEntry(
    "A31",
    "regional",
    "north-south",
    "Emden – Leer – Meppen – Gronau – Bottrop (Emslandautobahn)",
    ["NI", "NW"],
  ),
  freezeAutobahnEntry(
    "A33",
    "regional",
    "north-south",
    "Osnabrück – Bielefeld – Paderborn – Bad Wünnenberg",
    ["NI", "NW"],
  ),
  freezeAutobahnEntry(
    "A38",
    "regional",
    "west-east",
    "Göttingen (Dreieck Drammetal) – Nordhausen – Sangerhausen – Halle (Saale) – Leipzig (Südharzautobahn)",
    ["NI", "TH", "ST", "SN"],
  ),
  freezeAutobahnEntry(
    "A39",
    "regional",
    "regional",
    "Seevetal (Hamburg) – Lüneburg; Wolfsburg – Braunschweig – Salzgitter",
    ["NI"],
  ),
  freezeAutobahnEntry(
    "A40",
    "regional",
    "west-east",
    "Venlo (NL border) – Duisburg – Essen – Bochum – Dortmund (Ruhrschnellweg)",
    ["NW"],
  ),
  freezeAutobahnEntry(
    "A42",
    "regional",
    "west-east",
    "Kamp-Lintfort – Oberhausen – Gelsenkirchen – Herne – Castrop-Rauxel (Emscherschnellweg)",
    ["NW"],
  ),
  freezeAutobahnEntry(
    "A43",
    "regional",
    "north-south",
    "Münster – Recklinghausen – Bochum – Wuppertal",
    ["NW"],
  ),
  freezeAutobahnEntry(
    "A44",
    "regional",
    "west-east",
    "Aachen (BE border) – Mönchengladbach – Düsseldorf; Dortmund – Unna – Paderborn – Kassel",
    ["NW", "HE"],
  ),
  freezeAutobahnEntry(
    "A45",
    "regional",
    "north-south",
    "Dortmund – Hagen – Lüdenscheid – Siegen – Wetzlar – Gießen – Hanau – Aschaffenburg (Sauerlandlinie)",
    ["NW", "HE", "BY"],
  ),
  freezeAutobahnEntry(
    "A46",
    "regional",
    "west-east",
    "Heinsberg – Mönchengladbach – Neuss – Düsseldorf – Wuppertal – Hagen – Arnsberg",
    ["NW"],
  ),
  freezeAutobahnEntry(
    "A52",
    "regional",
    "west-east",
    "Roermond (NL border) – Mönchengladbach – Düsseldorf – Essen – Marl",
    ["NW"],
  ),
  freezeAutobahnEntry(
    "A57",
    "regional",
    "north-south",
    "Goch (NL border) – Moers – Krefeld – Neuss – Köln (Niederrhein-Autobahn)",
    ["NW"],
  ),
  freezeAutobahnEntry(
    "A60",
    "regional",
    "west-east",
    "Winterspelt (BE border) – Bitburg – Wittlich; Bingen – Mainz – Rüsselsheim",
    ["RP", "HE"],
  ),
  freezeAutobahnEntry(
    "A61",
    "regional",
    "north-south",
    "Venlo (NL border) – Mönchengladbach – Koblenz – Bingen – Worms – Ludwigshafen – Speyer – Hockenheim",
    ["NW", "RP", "BW"],
  ),
  freezeAutobahnEntry("A63", "regional", "regional", "Mainz – Alzey – Kaiserslautern", ["RP"]),
  freezeAutobahnEntry(
    "A66",
    "regional",
    "west-east",
    "Eltville – Wiesbaden – Frankfurt am Main – Hanau – Fulda (Rhine-Main corridor)",
    ["HE"],
  ),
  freezeAutobahnEntry(
    "A67",
    "regional",
    "north-south",
    "Mönchhof-Dreieck (Frankfurt Airport) – Rüsselsheim – Darmstadt – Viernheim (Mannheim)",
    ["HE"],
  ),
  freezeAutobahnEntry(
    "A70",
    "regional",
    "west-east",
    "Schweinfurt – Bamberg – Bayreuth (Maintalautobahn)",
    ["BY"],
  ),
  freezeAutobahnEntry(
    "A71",
    "regional",
    "north-south",
    "Sangerhausen – Sömmerda – Erfurt – Suhl – Meiningen – Schweinfurt (Thüringer-Wald-Autobahn)",
    ["ST", "TH", "BY"],
  ),
  freezeAutobahnEntry(
    "A72",
    "regional",
    "regional",
    "Hof – Plauen – Zwickau – Chemnitz – Leipzig (Vogtlandautobahn)",
    ["BY", "SN"],
  ),
  freezeAutobahnEntry(
    "A73",
    "regional",
    "north-south",
    "Suhl – Coburg – Bamberg – Erlangen – Nürnberg – Feucht",
    ["TH", "BY"],
  ),
  freezeAutobahnEntry(
    "A81",
    "regional",
    "north-south",
    "Würzburg – Heilbronn – Stuttgart – Sindelfingen – Singen (Lake Constance / CH border)",
    ["BY", "BW"],
  ),
  freezeAutobahnEntry(
    "A92",
    "regional",
    "regional",
    "München – Munich Airport (Flughafen) – Landshut – Deggendorf",
    ["BY"],
  ),
  freezeAutobahnEntry(
    "A93",
    "regional",
    "north-south",
    "Dreieck Hochfranken (Hof) – Weiden – Regensburg – Holledau; Rosenheim – Kiefersfelden (AT border)",
    ["BY"],
  ),
  freezeAutobahnEntry(
    "A95",
    "regional",
    "north-south",
    "München – Starnberg – Garmisch-Partenkirchen (Eschenlohe)",
    ["BY"],
  ),
  freezeAutobahnEntry(
    "A96",
    "regional",
    "west-east",
    "Lindau (Lake Constance / AT border) – Memmingen – Landsberg am Lech – München",
    ["BY", "BW"],
  ),
  freezeAutobahnEntry(
    "A99",
    "regional",
    "ring",
    "Autobahnring München (orbital motorway around Munich)",
    ["BY"],
  ),
]);

export const AUTOBAHNEN_RESOURCE_PAYLOAD: AutobahnenResourcePayload = Object.freeze({
  count: AUTOBAHNEN_REFERENCE_ENTRIES.length,
  numberingGuide: AUTOBAHNEN_NUMBERING_GUIDE,
  autobahnen: AUTOBAHNEN_REFERENCE_ENTRIES,
});

const AUTOBAHNEN_RESOURCE_JSON = JSON.stringify(AUTOBAHNEN_RESOURCE_PAYLOAD);

export function registerAutobahnenResource(server: McpServer): string {
  server.registerResource(
    AUTOBAHNEN_RESOURCE_NAME,
    AUTOBAHNEN_RESOURCE_URI,
    {
      title: AUTOBAHNEN_RESOURCE_TITLE,
      description: AUTOBAHNEN_RESOURCE_DESCRIPTION,
      mimeType: "application/json",
    },
    (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: "application/json",
          text: AUTOBAHNEN_RESOURCE_JSON,
        },
      ],
    }),
  );

  return AUTOBAHNEN_RESOURCE_URI;
}
