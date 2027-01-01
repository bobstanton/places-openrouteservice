import { ProviderRateLimitTracker } from "places-shared/services";

export const orsRateLimits = new ProviderRateLimitTracker(0, "openrouteservice");
