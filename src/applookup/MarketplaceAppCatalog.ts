import { AppCatalog } from './AppCatalog';

const BASE_URL = 'https://marketplace.atlassian.com/rest/2/addons/';

/**
 * Reads app details from the Atlassian Marketplace REST API.
 */
export class MarketplaceAppCatalog implements AppCatalog {
  constructor(private readonly http: typeof fetch = fetch) {}

  async appName(appKey: string): Promise<string> {
    const response = await this.http(BASE_URL + appKey);

    if (!response.ok) {
      throw new Error(`Failed to fetch app details, status: ${response.status}`);
    }
    const app = (await response.json()) as { name: string };

    return app.name;
  }
}
