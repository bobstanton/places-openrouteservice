import { checkedResponse, arrayOf, nullable, isFiniteNumber, shape } from 'places-shared/utils';
import { travelMatrixOverlay, formatRouteWaypointCoordinate, mapTravelMode } from "places-shared/services";
import type * as GeoJSON from "geojson";
import { ROUTE_CONDITION_KINDS, type DirectionsOverlayRequest, type IsochroneOverlayRequest, type ProviderRouteConditionKind, type RouteConditionSpan, type RouteOverlayCapabilities, type RouteHttpClient } from "places-shared/services";
import type { IPlaceExtensionSettings } from "places-shared/settings";
import { OrsClient } from "./OrsClient";
import { OrsCompatibleRouteOverlayServiceBase } from "./OrsCompatibleRouteOverlayServiceBase";
import { ORS_COMPATIBLE_PROFILES, type OrsCompatibleRoutingProfile } from "./OrsCompatibleSnapServiceBase";
import { ORS_OPTIMIZATION_PATH, ORS_ROUTING_PATH } from "./OrsEndpoints";
import { ORS_CONDITION_EXTRAS, readOrsRouteConditions, type OrsConditionKind } from "./OrsRouteConditions";

const matrix = arrayOf(arrayOf(nullable(isFiniteNumber)));
const POPULATION_FORMAT = new Intl.NumberFormat("en-US");

export class OrsRouteOverlayService extends OrsCompatibleRouteOverlayServiceBase {
  private readonly client: OrsClient;

  constructor(settings: IPlaceExtensionSettings, http: RouteHttpClient) {
    super(settings);
    this.client = new OrsClient(settings, http);
  }

  getProviderName(): string {
    return "openrouteservice";
  }

  override getCapabilities(): RouteOverlayCapabilities {
    return { ...super.getCapabilities(), matrix: true, routeElevation: true, isochroneArea: true, isochronePopulation: true };
  }

  override async getDirectionsOverlay(request: DirectionsOverlayRequest): Promise<GeoJSON.FeatureCollection> {
    if (request.matrix) return travelMatrixOverlay(request, async points => {
      const profile = mapTravelMode(request.mode, ORS_COMPATIBLE_PROFILES);
      return checkedResponse(await this.client.postJson("matrix", `${ORS_ROUTING_PATH}/matrix/${profile}`, {
        locations: points.map(formatRouteWaypointCoordinate), sources: [0], destinations: points.slice(1).map((_, i) => i + 1), metrics: ["duration", "distance"],
      }), shape({ durations: matrix, distances: matrix }), 'openrouteservice');
    });
    return super.getDirectionsOverlay(request);
  }

  protected getDirectionsPath(profile: OrsCompatibleRoutingProfile): string {
    return `${ORS_ROUTING_PATH}/directions/${profile}/geojson`;
  }

  protected getIsochronePath(profile: OrsCompatibleRoutingProfile): string {
    return `${ORS_ROUTING_PATH}/isochrones/${profile}`;
  }

  protected override getOptimizationPath(): string {
    return ORS_OPTIMIZATION_PATH;
  }

  protected override supportsRoundTrips(): boolean {
    return true;
  }

  protected override getRouteConditionKinds(): readonly ProviderRouteConditionKind[] {
    return ROUTE_CONDITION_KINDS.filter((kind): kind is OrsConditionKind => kind !== 'grade');
  }

  protected override getDirectionsBody(coordinates: number[][], request: DirectionsOverlayRequest): Record<string, unknown> {
    const roundTrip = request.roundTrip;

    return {
      coordinates,
      elevation: true,
      ...(request.colorBy && request.colorBy !== "grade" ? { extra_info: [ORS_CONDITION_EXTRAS[request.colorBy]] } : {}),
      ...(roundTrip ? { options: { round_trip: { length: Math.round(roundTrip.lengthMeters), ...(roundTrip.points !== undefined ? { points: roundTrip.points } : {}), ...(roundTrip.seed !== undefined ? { seed: roundTrip.seed } : {}) } } } : {}),
    };
  }

  protected override readRouteConditions(routeFeature: GeoJSON.Feature, kind: OrsConditionKind, request: DirectionsOverlayRequest): RouteConditionSpan[] {
    return readOrsRouteConditions(routeFeature, kind, request.mode);
  }

  protected override getIsochroneOptions(request: IsochroneOverlayRequest): Record<string, unknown> {
    return { attributes: ["area", "total_pop"], area_units: request.units === "metric" ? "km" : "mi" };
  }

  protected override describeIsochroneAttributes(properties: GeoJSON.GeoJsonProperties, request: IsochroneOverlayRequest): Record<string, unknown> {
    const area: unknown = properties?.area;
    const population: unknown = properties?.total_pop;

    return {
      ...(typeof area === "number" && Number.isFinite(area) ? { area_text: `${area.toFixed(area < 10 ? 1 : 0)} ${request.units === "metric" ? "km²" : "mi²"}` } : {}),
      ...(typeof population === "number" && Number.isFinite(population) ? { population_text: POPULATION_FORMAT.format(Math.round(population)) } : {}),
    };
  }

  protected callOrsCompatibleJson(operation: string, path: string, body: unknown, requestSummary?: string): Promise<unknown> {
    return this.client.postJson(operation, path, body, requestSummary);
  }
}
