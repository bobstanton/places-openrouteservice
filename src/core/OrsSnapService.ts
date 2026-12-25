import type { RouteHttpClient } from "places-shared/services";
import { type OrsCompatibleRoutingProfile, OrsCompatibleSnapServiceBase } from "./OrsCompatibleSnapServiceBase";
import type { IPlaceExtensionSettings } from "places-shared/settings";
import { OrsClient } from "./OrsClient";
import { ORS_ROUTING_PATH } from "./OrsEndpoints";

export class OrsSnapService extends OrsCompatibleSnapServiceBase {
  private readonly client: OrsClient;

  constructor(settings: IPlaceExtensionSettings, http: RouteHttpClient) {
    super(settings);
    this.client = new OrsClient(settings, http);
  }

  getProviderName(): string {
    return "openrouteservice";
  }

  protected getSnapPath(profile: OrsCompatibleRoutingProfile): string {
    return `${ORS_ROUTING_PATH}/snap/${profile}`;
  }

  protected callOrsCompatibleJson(operation: string, path: string, body: unknown, requestSummary?: string): Promise<unknown> {
    return this.client.postJson(operation, path, body, requestSummary);
  }
}
