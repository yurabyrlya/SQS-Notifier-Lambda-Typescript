/**
 * Looks up the apps a customer can be billed for.
 */
export interface AppCatalog {
  /**
   * @returns the app's name as listed on the Atlassian Marketplace
   */
  appName(appKey: string): Promise<string>;
}
