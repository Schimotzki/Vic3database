import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const site of ['site', 'site/vc', 'Victorian Century Database']) {
  const dir = path.join(root, site);
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8');
  const html = read('index.html');
  assert.match(html, /<main class="layout">\s*<section class="home-left-column">/);
  assert.match(html, /id="homeWelcome" class="home-welcome"(?! hidden)/);
  assert.ok(html.indexOf('id="homeWelcome"') < html.indexOf('id="mapPanel"'));
  for (const attr of ['name="description"', 'property="og:title"', 'property="og:description"', 'property="og:url"', 'property="og:type"']) assert.ok(html.includes(attr));
  assert.ok(html.includes(`https://www.vic3database.org/${site === 'site' ? '' : 'vc/'}`));
  for (const marker of ['<aside class="filters"', '<aside id="journalFilters"', '<aside id="decisionFilters"', '<aside id="eventFilters"', 'id="resultCount"', 'id="eventCoverage"']) assert.match(html.slice(html.indexOf(marker), html.indexOf('>', html.indexOf(marker))), /data-nosnippet/);
  assert.doesNotMatch(html.match(/<p id="eventCoverage"[^>]*>/)[0], /data-i18n=/);
  assert.match(html, /id="countryList"[^>]*><p[^>]*data-nosnippet/);
  const node = () => ({ innerHTML: '', textContent: '', dataset: { bound: 'true' }, addEventListener() {}, querySelectorAll() { return []; } });
  const context = vm.createContext({
    dataIndex: { chunks: { region: {}, event: {}, content: {} } }, loadedDataChunks: new Set(),
    standaloneSiteConfig: site === 'site' ? null : {}, groupedGeographicRegions: [], events: [],
    els: { geographicRegionFilters: node(), eventCoverage: node(), eventTypeFilters: node(), eventFlavorFilters: node(), eventTagFilters: node() },
    state: { eventTypes: new Set(), eventFlavorKinds: new Set(), eventTags: new Set() }, EVENT_TAG_KEYS: [],
    t: (key, vars) => key === 'ui.loadingDataset' ? `loading ${vars.dataset}` : key === 'board.event.coverage' ? `count ${vars.count}` : key,
    escapeHtml: String, localizedNumber: String, localizedCompare: (a,b) => a.localeCompare(b), geographicRegionGroupOrder: [],
  });
  for (const file of ['app/data.js', 'app/filters.js', 'app/events.js']) vm.runInContext(read(file), context, { filename: file });
  vm.runInContext('renderGeographicRegionFilterOptions(); renderEventFilterOptions()', context);
  assert.match(context.els.geographicRegionFilters.innerHTML, /loading/);
  assert.match(context.els.eventCoverage.textContent, /loading/);
  context.loadedDataChunks.add('region'); context.loadedDataChunks.add(site === 'site' ? 'event' : 'content');
  vm.runInContext('renderGeographicRegionFilterOptions(); renderEventFilterOptions()', context);
  assert.match(context.els.geographicRegionFilters.innerHTML, /没有匹配地理区域/);
  assert.equal(context.els.eventCoverage.textContent, 'count 0');
  context.events.push({});
  vm.runInContext('renderEventFilterOptions()', context);
  assert.equal(context.els.eventCoverage.textContent, 'count 1');
}
console.log('SEO static DOM and chunk loading/empty state checks passed');
