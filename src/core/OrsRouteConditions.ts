import type * as GeoJSON from "geojson";
import { ROUTE_DIFFICULTY_COLORS, ROUTE_SURFACE_COLORS, ROUTE_WAYTYPE_COLORS, UNKNOWN_ROUTE_CONDITION_COLOR, type ProviderRouteConditionKind, type RouteConditionSpan, type RouteTravelMode } from "places-shared/services";
import { isRecord } from "places-shared/utils";

interface ConditionCode {
  readonly label: string;
  readonly color: string;
}

export type OrsConditionKind = ProviderRouteConditionKind;

export const ORS_CONDITION_EXTRAS: Readonly<Record<OrsConditionKind, string>> = {
  surface: "surface",
  waytype: "waytype",
  difficulty: "traildifficulty",
};

const SURFACES: Readonly<Record<number, ConditionCode>> = {
  1: { label: "Paved", color: ROUTE_SURFACE_COLORS.sealed },
  2: { label: "Unpaved", color: ROUTE_SURFACE_COLORS.natural },
  3: { label: "Asphalt", color: ROUTE_SURFACE_COLORS.sealed },
  4: { label: "Concrete", color: ROUTE_SURFACE_COLORS.sealed },
  5: { label: "Cobblestone", color: ROUTE_SURFACE_COLORS.stones },
  6: { label: "Metal", color: ROUTE_SURFACE_COLORS.sealed },
  7: { label: "Wood", color: ROUTE_SURFACE_COLORS.sealed },
  8: { label: "Compacted gravel", color: ROUTE_SURFACE_COLORS.gravel },
  9: { label: "Fine gravel", color: ROUTE_SURFACE_COLORS.gravel },
  10: { label: "Gravel", color: ROUTE_SURFACE_COLORS.gravel },
  11: { label: "Dirt", color: ROUTE_SURFACE_COLORS.natural },
  12: { label: "Ground", color: ROUTE_SURFACE_COLORS.natural },
  13: { label: "Ice", color: ROUTE_SURFACE_COLORS.natural },
  14: { label: "Paving stones", color: ROUTE_SURFACE_COLORS.stones },
  15: { label: "Sand", color: ROUTE_SURFACE_COLORS.natural },
  16: { label: "Woodchips", color: ROUTE_SURFACE_COLORS.natural },
  17: { label: "Grass", color: ROUTE_SURFACE_COLORS.natural },
  18: { label: "Grass paver", color: ROUTE_SURFACE_COLORS.stones },
};

const WAYTYPES: Readonly<Record<number, ConditionCode>> = {
  1: { label: "State road", color: ROUTE_WAYTYPE_COLORS.major },
  2: { label: "Road", color: ROUTE_WAYTYPE_COLORS.road },
  3: { label: "Street", color: ROUTE_WAYTYPE_COLORS.street },
  4: { label: "Path", color: ROUTE_WAYTYPE_COLORS.path },
  5: { label: "Track", color: ROUTE_WAYTYPE_COLORS.track },
  6: { label: "Cycleway", color: ROUTE_WAYTYPE_COLORS.cycleway },
  7: { label: "Footway", color: ROUTE_WAYTYPE_COLORS.footway },
  8: { label: "Steps", color: ROUTE_WAYTYPE_COLORS.steps },
  9: { label: "Ferry", color: ROUTE_WAYTYPE_COLORS.ferry },
  10: { label: "Construction", color: ROUTE_WAYTYPE_COLORS.construction },
};

const HIKING_DIFFICULTY = ["Hiking", "Mountain hiking", "Demanding mountain hiking", "Alpine hiking", "Demanding alpine hiking", "Difficult alpine hiking"];

function describe(kind: OrsConditionKind, code: number, mode: RouteTravelMode): ConditionCode {
  switch (kind) {
    case "surface": return SURFACES[code] ?? { label: "Unknown", color: UNKNOWN_ROUTE_CONDITION_COLOR };
    case "waytype": return WAYTYPES[code] ?? { label: "Unknown", color: UNKNOWN_ROUTE_CONDITION_COLOR };
    case "difficulty": {
      if (code < 1) return { label: "Not graded", color: UNKNOWN_ROUTE_CONDITION_COLOR };
      const label = mode === "bike" ? `Mountain bike scale ${code - 1}` : HIKING_DIFFICULTY[code - 1] ?? `Grade ${code}`;

      return { label, color: ROUTE_DIFFICULTY_COLORS[Math.min(code - 1, ROUTE_DIFFICULTY_COLORS.length - 1)] };
    }
  }
}

export function readOrsRouteConditions(routeFeature: GeoJSON.Feature, kind: OrsConditionKind, mode: RouteTravelMode): RouteConditionSpan[] {
  const allExtras: unknown = routeFeature.properties?.extras;
  const extras = isRecord(allExtras) ? allExtras[ORS_CONDITION_EXTRAS[kind]] : undefined;
  const values = isRecord(extras) && Array.isArray(extras.values) ? extras.values : [];

  return values.flatMap((value: unknown) => {
    if (!Array.isArray(value) || value.length < 3 || !value.every((part): part is number => typeof part === "number")) return [];
    const [from, to, code] = value;

    return [{ from, to, ...describe(kind, code, mode) }];
  });
}
