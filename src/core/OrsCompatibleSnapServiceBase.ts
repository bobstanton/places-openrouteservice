import { arrayOf, isFiniteNumber, nullable, optional, shape } from 'places-shared/utils';
import type { IPlaceExtensionSettings } from 'places-shared/settings';
import { type SnapOptionSupport, type ISnapService, type SnapRequest, type SnapResult } from 'places-shared/services';
import { formatProviderResponseShapeError } from 'places-shared/services';
import { mapTravelMode, toSnappedPoint } from 'places-shared/services';

export type OrsCompatibleRoutingProfile = 'driving-car' | 'foot-walking' | 'cycling-regular';

export const ORS_COMPATIBLE_PROFILES: { walk: OrsCompatibleRoutingProfile; bike: OrsCompatibleRoutingProfile; drive: OrsCompatibleRoutingProfile } = {
  walk: 'foot-walking',
  bike: 'cycling-regular',
  drive: 'driving-car',
};

export abstract class OrsCompatibleSnapServiceBase implements ISnapService {
  protected constructor(protected extensionSettings: IPlaceExtensionSettings) {}

  abstract getProviderName(): string;

  getOptionSupport(): SnapOptionSupport {
    return {};
  }

  async snapPoints(request: SnapRequest): Promise<SnapResult> {
    const result = await this.callOrsCompatibleJson(
      'snap',
      this.getSnapPath(mapTravelMode(request.mode, ORS_COMPATIBLE_PROFILES)),
      {
        locations: request.points.map((point) => [point.longitude, point.latitude]),
        radius: request.radiusMeters ?? 300,
      },
      `${request.mode}, ${request.points.length} points, radius ${request.radiusMeters ?? 300}m`,
    );
    const valid = shape({ locations: arrayOf(nullable(shape({ location: optional(arrayOf(isFiniteNumber)) }))) });
    const locations = valid(result) ? result.locations : undefined;

    if (!Array.isArray(locations) || locations.length !== request.points.length) {
      throw new Error(formatProviderResponseShapeError({
        provider: this.getProviderName(),
        operation: "snap",
        expected: "snapped locations",
        expectedCount: request.points.length,
        receivedCount: Array.isArray(locations) ? locations.length : 0,
        json: result,
        requestSummary: `${request.mode}, ${request.points.length} points`,
      }));
    }

    return { points: locations.map((entry, index) => toSnappedPoint(entry?.location, request.points[index])) };
  }

  protected abstract callOrsCompatibleJson(operation: string, path: string, body: unknown, requestSummary?: string): Promise<unknown>;

  protected abstract getSnapPath(profile: OrsCompatibleRoutingProfile): string;
}
