import { Place } from "places-shared/place";
import { Coordinate, PlacesBoundingBox } from "places-shared/geo";
import { IPlaceExtensionSettings } from "places-shared/settings";
import { IPlacesService, loggedRouteHttpClient, lookupPlaceWithNearOrInQuery } from "places-shared/services";
import { logger, parseCountryCodes } from "places-shared/utils";
import { ORS_GEOCODING_PATH, OrsClient, type PeliasFeature, peliasFeatureBounds, peliasFeatureToPlace } from "places-openrouteservice/core";

const ATTRIBUTION = "© openrouteservice.org by HeiGIT | OpenStreetMap contributors";

export class OrsApiService implements IPlacesService {
  private readonly client: OrsClient;

  constructor(private readonly extensionSettings: IPlaceExtensionSettings) {
    this.client = new OrsClient(extensionSettings, loggedRouteHttpClient);
  }

  private countryParameters(): Record<string, string> {
    const countries = parseCountryCodes(this.extensionSettings.country, 'upper');

    return countries.length ? { "boundary.country": countries.join(',') } : {};
  }

  async lookupPlace(query: string): Promise<Place[]> {
    return lookupPlaceWithNearOrInQuery(query, {
      search: (searchText, proximity) => this.executeSearch(searchText, proximity),
      geocodeLocation: async (location) => {
        const bounds = await this.geocodeLocationBounds(location);

        return bounds ? { bounds } : null;
      },
      searchInBounds: (searchText, bounds) => this.lookupPlaceInBounds(searchText, bounds),
      filterBoundedResults: true,
    });
  }

  async lookupPlaceInBounds(query: string, bounds: PlacesBoundingBox): Promise<Place[]> {
    if (!query || query.trim().length === 0) {
      return [];
    }

    try {
      const features = await this.geocode("/search", {
        text: query.trim(),
        size: "10",
        layers: "venue,address",
        ...this.countryParameters(),
        "boundary.rect.min_lat": String(bounds.minLat),
        "boundary.rect.min_lon": String(bounds.minLng),
        "boundary.rect.max_lat": String(bounds.maxLat),
        "boundary.rect.max_lon": String(bounds.maxLng),
      });

      return features.map((feature) => this.convertToPlace(feature)).filter((p): p is Place => p !== null);
    } catch (error) {
      logger.scope("Places").error("[openrouteservice] lookupPlaceInBounds error:", error);

      throw error;
    }
  }

  async lookupPlaceByCoordinates(coordinate: Coordinate): Promise<Place[]> {
    try {
      const features = await this.geocode("/reverse", {
        "point.lat": String(coordinate.latitude),
        "point.lon": String(coordinate.longitude),
        size: "5",
      });

      return features.map((feature) => this.convertToPlace(feature)).filter((p): p is Place => p !== null);
    } catch (error) {
      logger.scope("Places").error("[openrouteservice] reverse geocode error:", error);

      throw error;
    }
  }

  private async geocodeLocationBounds(location: string): Promise<PlacesBoundingBox | null> {
    const features = await this.geocode("/search", {
      text: location,
      size: "1",
      ...this.countryParameters(),
    });

    const feature = features[0];

    if (!feature) return null;

    return peliasFeatureBounds(feature);
  }

  private async executeSearch(searchText: string, proximityBias?: Coordinate): Promise<Place[]> {
    const features = await this.geocode("/search", {
      text: searchText,
      size: "10",
      layers: "venue,address",
      ...this.countryParameters(),
      ...(proximityBias ? { "focus.point.lat": String(proximityBias.latitude), "focus.point.lon": String(proximityBias.longitude) } : {}),
    });

    return features.map((feature) => this.convertToPlace(feature)).filter((p): p is Place => p !== null);
  }

  private async geocode(path: string, params: Record<string, string>): Promise<PeliasFeature[]> {
    const response = await this.client.getJson<{ features?: PeliasFeature[] } | undefined>("geocoding", `${ORS_GEOCODING_PATH}${path}`, encodeQueryParams(params));
    const features = response?.features;

    return Array.isArray(features) ? features : [];
  }

  private convertToPlace(feature: PeliasFeature): Place | null {
    return peliasFeatureToPlace(feature, {
      source: "openrouteservice",
      attribution: ATTRIBUTION,
    });
  }
}

function encodeQueryParams(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}
