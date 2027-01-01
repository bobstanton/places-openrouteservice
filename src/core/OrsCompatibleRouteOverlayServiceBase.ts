import { checkedResponse, arrayOf, optional, isFiniteNumber, isText, shape } from 'places-shared/utils';
import { isGeoJsonFeatureCollection } from 'places-shared/geo';
import type * as GeoJSON from 'geojson';
import type { IPlaceExtensionSettings } from 'places-shared/settings';
import {
  appendDirectionsRouteFeatures,
  buildDirectionsRouteFeature,
  buildRouteLegMetrics,
  decorateIsochroneFeatureProperties,
  formatIsochroneFeatureName,
  formatRouteDistance,
  getIsochroneStyleColors,
} from 'places-shared/services';
import type { DirectionsOverlayRequest, IsochroneOverlayRequest, ProviderRouteConditionKind, RouteWaypoint, RouteOverlayCapabilities, RouteOverlayService } from 'places-shared/services';
import { assertDirectionsRequestSupported, buildRouteConditionFeatures, type RouteConditionSpan } from 'places-shared/services';
import { ORS_COMPATIBLE_PROFILES, type OrsCompatibleRoutingProfile } from './OrsCompatibleSnapServiceBase';
import { assertProviderApiKey, mapTravelMode } from 'places-shared/services';

const isOptimization = shape({
  routes: optional(arrayOf(shape({ steps: optional(arrayOf(shape({ type: optional(isText), job: optional(isFiniteNumber) }))) }))),
  unassigned: optional(arrayOf(shape({ id: optional(isFiniteNumber) }))),
});

export abstract class OrsCompatibleRouteOverlayServiceBase implements RouteOverlayService {
  protected constructor(protected extensionSettings: IPlaceExtensionSettings) {}

  abstract getProviderName(): string;

  getCapabilities(): RouteOverlayCapabilities {
    return {
      routeOptimization: this.getOptimizationPath() !== undefined,
      distanceIsochrones: true,
      polygonIsochrones: true,
      roundTrips: this.supportsRoundTrips(),
      routeConditions: this.getRouteConditionKinds(),
    };
  }

  async getDirectionsOverlay(request: DirectionsOverlayRequest): Promise<GeoJSON.FeatureCollection> {
    assertProviderApiKey(this.extensionSettings.apiKey, this.getProviderName());

    const optimizationPath = request.optimize ? this.getOptimizationPath() : undefined;

    if (request.optimize && optimizationPath === undefined) {
      throw new Error(this.getRouteOptimizationUnsupportedMessage());
    }

    assertDirectionsRequestSupported(this, request);

    const features: GeoJSON.Feature[] = [];

    for (let index = 0; index < request.routes.length; index++) {
      const route = request.routes[index];

      if (route.length < (request.roundTrip ? 1 : 2)) continue;

      const profile = mapTravelMode(request.mode, ORS_COMPATIBLE_PROFILES);
      const orderedRoute = optimizationPath !== undefined
        ? await this.optimizeRoute(route, profile, optimizationPath)
        : route;
      const result = checkedResponse(await this.callOrsCompatibleJson(
        'directions',
        this.getDirectionsPath(profile),
        this.getDirectionsBody(orderedRoute.map((point) => [point.longitude, point.latitude]), request),
        request.roundTrip
          ? `${request.mode}, round trip of ${formatRouteDistance(request.roundTrip.lengthMeters, request.units)}`
          : `${request.mode}, ${orderedRoute.length} waypoint${orderedRoute.length === 1 ? '' : 's'}`,
      ), isGeoJsonFeatureCollection, 'openrouteservice');

      const routeGeometry = result.features?.[0];

      if (!routeGeometry || routeGeometry.geometry?.type !== 'LineString') continue;

      const routeProperties = routeGeometry.properties as { summary?: { distance?: number; duration?: number }; segments?: Array<{ distance?: number; duration?: number }>; ascent?: number; descent?: number } | null;
      const summary = routeProperties?.summary;
      const legs = buildRouteLegMetrics(orderedRoute, (routeProperties?.segments ?? []).map(segment => ({
        distanceMeters: Number(segment.distance ?? 0),
        durationSeconds: Number(segment.duration ?? 0),
      })), request.units);

      const routeFeature = buildDirectionsRouteFeature({
        request,
        provider: this.getProviderName(),
        routeIndex: index,
        route: orderedRoute,
        geometry: routeGeometry.geometry,
        optimized: request.optimize === true,
        distanceMeters: Number(summary?.distance ?? 0),
        durationSeconds: Number(summary?.duration ?? 0),
        legs,
        ...(typeof routeProperties?.ascent === 'number' ? { ascentMeters: routeProperties.ascent } : {}),
        ...(typeof routeProperties?.descent === 'number' ? { descentMeters: routeProperties.descent } : {}),
      });
      const conditions = request.colorBy && request.colorBy !== 'grade' ? buildRouteConditionFeatures(routeFeature, request.colorBy, this.readRouteConditions(routeGeometry, request.colorBy, request)) : [];

      await appendDirectionsRouteFeatures(features, routeFeature, request, conditions);
    }

    return { type: 'FeatureCollection', features };
  }

  async getIsochroneOverlay(request: IsochroneOverlayRequest): Promise<GeoJSON.FeatureCollection> {
    assertProviderApiKey(this.extensionSettings.apiKey, this.getProviderName());
    const features: GeoJSON.Feature[] = [];

    for (const center of request.centers) {
      const colors = getIsochroneStyleColors(request.ranges.length, request.style);
      const ranges = request.rangeType === 'time' ? request.ranges.map((range) => range * 60) : request.ranges;

      const result = checkedResponse(await this.callOrsCompatibleJson(
        'isochrones',
        this.getIsochronePath(mapTravelMode(request.mode, ORS_COMPATIBLE_PROFILES)),
        {
          locations: [[center.longitude, center.latitude]],
          range: ranges,
          range_type: request.rangeType,
          ...this.getIsochroneOptions(request),
        },
        `${request.mode}, ${request.rangeType} ranges ${request.ranges.join(', ')}`,
      ), isGeoJsonFeatureCollection, 'openrouteservice');

      for (const feature of result.features ?? []) {
        const value = Number(feature.properties?.value ?? 0);
        const rangeIndex = Math.max(0, ranges.indexOf(value));
        const contour = request.rangeType === 'time' ? value / 60 : value;
        const color = colors[rangeIndex] ?? colors[0] ?? '#4f46e5';

        features.push({
          ...feature,
          properties: decorateIsochroneFeatureProperties({
            ...this.describeIsochroneAttributes(feature.properties ?? {}, request),
            ...(feature.properties ?? {}),
            name: formatIsochroneFeatureName(request.name ?? center.name, request.mode, request.rangeType === 'time' ? `${contour} min` : formatRouteDistance(contour, request.units)),
            provider: this.getProviderName(),
            metric: request.rangeType,
            contour,
          }, color, request.style),
        });
      }
    }

    return { type: 'FeatureCollection', features };
  }

  protected abstract callOrsCompatibleJson(operation: string, path: string, body: unknown, requestSummary?: string): Promise<unknown>;

  protected abstract getDirectionsPath(profile: OrsCompatibleRoutingProfile): string;

  protected abstract getIsochronePath(profile: OrsCompatibleRoutingProfile): string;

  protected getOptimizationPath(): string | undefined {
    return undefined;
  }

  protected supportsRoundTrips(): boolean {
    return false;
  }

  protected getRouteConditionKinds(): readonly ProviderRouteConditionKind[] {
    return [];
  }

  protected getDirectionsBody(coordinates: number[][], _request: DirectionsOverlayRequest): Record<string, unknown> {
    return { coordinates };
  }

  protected readRouteConditions(_routeFeature: GeoJSON.Feature, _kind: ProviderRouteConditionKind, _request: DirectionsOverlayRequest): RouteConditionSpan[] {
    return [];
  }

  protected getIsochroneOptions(_request: IsochroneOverlayRequest): Record<string, unknown> {
    return {};
  }

  protected describeIsochroneAttributes(_properties: GeoJSON.GeoJsonProperties, _request: IsochroneOverlayRequest): Record<string, unknown> {
    return {};
  }

  protected async optimizeRoute(route: RouteWaypoint[], profile: OrsCompatibleRoutingProfile, optimizationPath: string): Promise<RouteWaypoint[]> {
    if (route.length <= 2) return route;

    const intermediateWaypoints = route.slice(1, -1);
    const result = checkedResponse(await this.callOrsCompatibleJson(
      'optimization',
      optimizationPath,
      {
        jobs: intermediateWaypoints.map((point, index) => ({
          id: index + 1,
          location: [point.longitude, point.latitude],
        })),
        vehicles: [{
          id: 1,
          profile,
          start: [route[0].longitude, route[0].latitude],
          end: [route[route.length - 1].longitude, route[route.length - 1].latitude],
        }],
      },
      `${profile}, ${route.length} waypoints`,
    ), isOptimization, 'openrouteservice');

    const unassigned = result.unassigned ?? [];

    if (unassigned.length > 0) {
      throw new Error(`${this.getProviderName()} optimization could not assign ${unassigned.length} waypoint${unassigned.length === 1 ? '' : 's'}.`);
    }

    const jobIds = (result.routes?.[0]?.steps ?? [])
      .filter((step) => step.type === 'job')
      .map((step) => step.job);
    const expectedIds = new Set(intermediateWaypoints.map((_, index) => index + 1));

    if (jobIds.length !== expectedIds.size || jobIds.some((id) => id === undefined || !expectedIds.delete(id)) || expectedIds.size > 0) {
      throw new Error(`${this.getProviderName()} optimization returned an incomplete or invalid waypoint order.`);
    }

    return [
      route[0],
      ...jobIds.map((id) => intermediateWaypoints[id! - 1]),
      route[route.length - 1],
    ];
  }

  protected getRouteOptimizationUnsupportedMessage(): string {
    return `${this.getProviderName()} route optimization is not supported.`;
  }
}
