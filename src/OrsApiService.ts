import type { IPlaceExtensionSettings } from "places-shared/settings";
import { loggedRouteHttpClient, PhotonSearch } from "places-shared/services";
import { ORS_GEOCODING_PATH, OrsClient } from "places-openrouteservice/core";

export class OrsApiService extends PhotonSearch {
  constructor(settings: IPlaceExtensionSettings) {
    const client = new OrsClient(settings, loggedRouteHttpClient);
    super(settings, "openrouteservice", "© openrouteservice.org by HeiGIT | OpenStreetMap contributors", (path, params) => {
      if (params.getAll("countrycode").some(code => !/^[A-Z]{2}$/.test(code))) {
        throw new Error("Update the openrouteservice country setting to use two-letter codes.");
      }
      return client.getJson("geocoding", ORS_GEOCODING_PATH + path.replace(/\/$/, ""), params.toString());
    });
  }
}
