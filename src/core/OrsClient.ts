import { assertProviderApiKey, executeRateLimited, formatProviderApiError, type ProviderSettings, type RouteHttpClient, type RouteHttpRequest } from "places-shared/services";
import { orsUrl } from "./OrsEndpoints";
import { orsRateLimits } from "./OrsRateLimits";

export class OrsClient {
  constructor(private readonly settings: ProviderSettings, private readonly http: RouteHttpClient) {}

  postJson(operation: string, path: string, body: unknown, requestSummary?: string): Promise<unknown> {
    return this.send(operation, { url: orsUrl(this.settings, path), method: "POST", body: JSON.stringify(body) }, requestSummary);
  }

  getJson(operation: string, path: string, query: string): Promise<unknown> {
    return this.send(operation, { url: `${orsUrl(this.settings, path)}?${query}`, method: "GET" });
  }

  private async send(operation: string, request: RouteHttpRequest, requestSummary?: string): Promise<unknown> {
    assertProviderApiKey(this.settings.apiKey, 'OpenRouteService');
    const headers: Record<string, string> = { Authorization: this.settings.apiKey };

    if (request.method === "POST") headers["Content-Type"] = "application/json";
    const response = await executeRateLimited(orsRateLimits, operation, () => this.http({ ...request, headers }));

    if (response.status >= 400) {
      throw new Error(formatProviderApiError({ provider: "openrouteservice", operation, status: response.status, json: response.json, text: response.text, requestSummary }));
    }

    const data: unknown = response.json;

    return data;
  }
}
