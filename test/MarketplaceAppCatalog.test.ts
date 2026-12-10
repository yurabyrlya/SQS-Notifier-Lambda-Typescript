import { expect, test } from 'vitest';
import { MarketplaceAppCatalog } from '../src/applookup/MarketplaceAppCatalog';

const catalog = new MarketplaceAppCatalog();

test('returnsAppName', async () => {
  expect(await catalog.appName('com.onresolve.jira.groovy.groovyrunner')).toBe('ScriptRunner for Jira');
}, 30_000);
