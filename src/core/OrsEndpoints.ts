import type { ProviderSettings } from "places-shared/services";

export const DEFAULT_ORS_BASE_URL = "https://api.heigit.org";

export const ORS_ROUTING_PATH = "/openrouteservice/v2";
export const ORS_GEOCODING_PATH = "/pelias/v1";
export const ORS_ELEVATION_PATH = "/openelevationservice/v0";
export const ORS_OPTIMIZATION_PATH = "/vroom/v0";

const RETIRED_BASE_URL = /^https?:\/\/api\.openrouteservice\.org\/?$/i;

function configuredBaseUrl(settings: ProviderSettings): string {
  const configured = settings.baseUrl?.trim() ?? "";

  return configured && !RETIRED_BASE_URL.test(configured) ? configured : DEFAULT_ORS_BASE_URL;
}

export function orsUrl(settings: ProviderSettings, path: string): string {
  return `${configuredBaseUrl(settings).replace(/\/+$/, "")}${path}`;
}
