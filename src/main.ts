import { App, Plugin } from "obsidian";
import { IPlaceExtensionSettings, IPlacesExtensionHostSettings } from "places-shared/settings";
import { IPlacePluginExtension, IPlacePluginExtensionExports, registerPlaceExtensionLifecycle, settingsOnlyExports, PLACES_EXTENSION_API_VERSION, type ExtensionSettingsGroup } from "places-shared/obsidian/services";
import { scalarToString, configureRequestLogging } from "places-shared/utils";
import { loggedRouteHttpClient } from "places-shared/services";
import { apiKeySettingItem, baseUrlSettingItem, countrySettingItem, settingsPageStatus } from "places-shared/obsidian/ui";
import { OrsApiService } from "./OrsApiService";
import { PROVIDER_ICON } from "./provider-icon";
import { OrsElevationService } from "./OrsElevationService";
import { DEFAULT_ORS_BASE_URL, OrsRouteOverlayService, OrsSnapService } from "places-openrouteservice/core";

const DEFAULT_SETTINGS: IPlaceExtensionSettings = {
  country: "us",
  baseUrl: DEFAULT_ORS_BASE_URL
};

export default class OpenRouteServicePlugin extends Plugin implements IPlacePluginExtension {
  readonly settingsDefaults = DEFAULT_SETTINGS;
  override onload() {
    registerPlaceExtensionLifecycle(this, PROVIDER_ICON);
  }

  getPlaceExports(_app: App, extensionSettings: IPlaceExtensionSettings, mainSettings: IPlacesExtensionHostSettings): IPlacePluginExtensionExports {
    configureRequestLogging(mainSettings.developerMode);

    if (!extensionSettings.apiKey) {
      return settingsOnlyExports(this.settingsGroup(extensionSettings));
    }

    return {
      apiVersion: PLACES_EXTENSION_API_VERSION,
      providers: [
        {
          name: "openrouteservice",
          geocoding: {
            service: new OrsApiService(extensionSettings),
            icon: PROVIDER_ICON
          },
          elevation: new OrsElevationService(extensionSettings),
          routeOverlay: new OrsRouteOverlayService(extensionSettings, loggedRouteHttpClient),
          snap: new OrsSnapService(extensionSettings, loggedRouteHttpClient)
        }
      ],
      settingsGroup: this.settingsGroup(extensionSettings)
    };
  }

  private settingsGroup(settings: IPlaceExtensionSettings): ExtensionSettingsGroup {
    return {
      heading: "openrouteservice",
      ...settingsPageStatus(() => Boolean(settings.apiKey?.trim())),
      reloadOn: ["apiKey", "baseUrl", "country"],
      items: [
        apiKeySettingItem("openrouteservice"),
        baseUrlSettingItem(DEFAULT_ORS_BASE_URL),
        countrySettingItem({ codeLength: '2-3' }),
      ],
      setValue: (key, value) => {
        const text = scalarToString(value);

        settings[key] = key === "baseUrl" ? text || DEFAULT_ORS_BASE_URL : text;
      },
    };
  }
}
