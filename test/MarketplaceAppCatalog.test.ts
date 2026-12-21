import { expect, test, vi } from 'vitest';
import { MarketplaceAppCatalog } from '../src/applookup/MarketplaceAppCatalog';

test('returnsAppName', async () => {
  const http = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ name: 'ScriptRunner for Jira' }));
  const catalog = new MarketplaceAppCatalog(http);

  expect(await catalog.appName('com.onresolve.jira.groovy.groovyrunner')).toBe('ScriptRunner for Jira');
  expect(http).toHaveBeenCalledWith('https://marketplace.atlassian.com/rest/2/addons/com.onresolve.jira.groovy.groovyrunner');
});

test('throwsWhenTheMarketplaceReturnsAnError', async () => {
  const http = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));
  const catalog = new MarketplaceAppCatalog(http);

  await expect(catalog.appName('does.not.exist')).rejects.toThrow('status: 404');
});
