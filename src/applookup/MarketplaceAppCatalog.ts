import { AppCatalog } from './AppCatalog';

const BASE_URL = 'https://marketplace.atlassian.com/rest/2/addons/';

/**
 * Reads app details from the Atlassian Marketplace REST API.
 */
export class MarketplaceAppCatalog implements AppCatalog {
  async appName(appKey: string): Promise<string> {
    const response = await fetch(BASE_URL + appKey);
    const app = (await response.json()) as { name: string };

    return app.name;
  }
}
