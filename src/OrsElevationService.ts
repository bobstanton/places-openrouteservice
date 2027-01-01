import { isRecord } from "places-shared/utils";
import { Coordinate } from "places-shared/geo";
import { IPlaceExtensionSettings } from "places-shared/settings";
import { LonLatElevationTupleServiceBase, loggedRouteHttpClient } from "places-shared/services";
import { ORS_ELEVATION_PATH, OrsClient } from "places-openrouteservice/core";

export class OrsElevationService extends LonLatElevationTupleServiceBase {
  private readonly client: OrsClient;

  constructor(extensionSettings: IPlaceExtensionSettings) {
    super(extensionSettings);
    this.client = new OrsClient(extensionSettings, loggedRouteHttpClient);
  }

  protected getBatchSize(): number {
    return 2000;
  }

  protected async fetchLonLatElevationTuples(coordinates: Coordinate[]): Promise<unknown> {
    const response = await this.client.postJson("elevation", `${ORS_ELEVATION_PATH}/line`, {
      format_in: "polyline",
      format_out: "geojson",
      geometry: coordinates.map((coord) => [coord.longitude, coord.latitude]),
    });

    return isRecord(response) && isRecord(response.geometry) ? response.geometry.coordinates : undefined;
  }

  getProviderName(): string {
    return "openrouteservice";
  }

  protected override getProviderDisplayName(): string {
    return "openrouteservice";
  }
}
