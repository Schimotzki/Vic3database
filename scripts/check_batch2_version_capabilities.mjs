import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Execute the shipped functions, not source-text contracts. Only transport and unrelated rendering are isolated.
const roots = ['site', 'site/vc', 'Victorian Century Database', 'site/explorable-real-world-resources', 'site/tr-rr-compat', 'site/ra'];
const file = (path) => new URL(`../${path}`, import.meta.url);
function control(dataset = {}, value = '') {
  return { dataset, value, disabled: false, title: '', setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; } };
}
for (const root of roots) {
  let route = ['home'];
  const alerts = [];
  const controls = [control({ navView: 'culture' }), control({ navView: 'religion' }), control({ navTool: '/culture/incorporation' }), control({}, 'culture'), control({}, 'religion')];
  const node = () => ({ textContent: '', innerHTML: '', replaceChildren(...children) { this.textContent = children.join(''); }, querySelectorAll: () => [] });
  const context = vm.createContext({
    console, URL, URLSearchParams, Intl, Set, Map,
    location: new URL('https://example.test/index.html'),
    document: { currentScript: null, addEventListener() {}, createTextNode: text => text, querySelector: () => null, querySelectorAll: (selector) => selector.includes('#viewSelect option[value="culture"]') ? controls : [] },
    alert: (message) => alerts.push(message),
    dataIndex: null, data: {}, dataChunkLoadPromise: null, loadedDataVersion: '', loadedDataChunks: new Set(),
    localeRuntime: { current: 'en', loadedChunks: new Set(), dataMessages: {} },
    state: { view: 'home' }, els: { metaLine: node(), resultCount: node(), activeHint: node(), countryList: node(), detail: node() },
    companies: [], mapRuntime: {}, countryFlagData: {},
    parseCurrentRoute: () => ({ parts: route, query: new URLSearchParams() }),
    buildAppUrl: (path) => `#${path}`,
    escapeHtml: (v) => String(v).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
  });
  context.window = context;
  const run = (source) => vm.runInContext(source, context);
  for (const name of ['site-manifest.js', 'data.js', 'ui.js', 'boards.js', 'components.js']) {
    vm.runInContext(await readFile(file(`${root}/app/${name}`), 'utf8'), context, { filename: `${root}/app/${name}` });
  }
  for (const locale of ['zh-Hans', 'en']) run(await readFile(file(`${root}/locales/ui.${locale}.js`), 'utf8'));
  run(await readFile(file('site/versions.js'), 'utf8'));
  context.versionConfig = context.VIC3_VERSION_CONFIG;
  context.t = (key, params = {}) => {
    const value = context.VICDATA_UI_LOCALES[context.localeRuntime.current].messages[key] || key;
    return value.replace(/\{(\w+)\}/g, (_, key) => params[key] ?? `{${key}}`);
  };
  // The real loadVersion owns dataIndex/loadedDataVersion and clears old chunks. Transport supplies real index declarations.
  context.loadScriptValue = async (src, globalName) => {
    if (globalName !== 'VIC3_DATA_INDEX') return null;
    const indexContext = vm.createContext({ window: {} });
    vm.runInContext(await readFile(file(`site/${src.split('?')[0]}`), 'utf8'), indexContext);
    return indexContext.window.VIC3_DATA_INDEX;
  };
  run(`
    loadSearchIndex = async () => {};
    activateInitialLocaleAfterDataIndex = async () => {};
    applyLoadedDataset = (nextData) => { data = nextData; };
    ensureDataChunks = async () => {};
    routeHashParts = () => parseCurrentRoute();
    replaceHash = () => {};
    changeBoard = (view) => { state.view = view; };
    viewLabel = (view) => view;
    achievementBoardAvailable = eventBoardAvailable = economyBoardAvailable = partyBoardAvailable = journalBoardAvailable = decisionBoardAvailable = () => true;
    syncHomeHeroRichContent = syncHomeHeroSisterSites = bindHomeNewsControls = renderMap = () => {};
    renderHomeNewsHtml = renderHomeLinksHtml = () => '';
    conceptDataAttributes = conceptPillIconHtml = () => '';
  `);
  function checkGates(kind, expected) {
    for (const gate of ['siteViewAvailable', 'siteRouteAvailable', 'siteSearchKindAvailable', 'siteEntityLinkable']) {
      assert.equal(context[gate](kind), expected, `${root}: ${gate}(${kind})`);
    }
    assert.equal(Boolean(context.conceptHref(kind, 'test-key')), expected, `${root}: entity link ${kind}`);
  }
  function checkEntries(kind, expected) {
    context.updatePageChrome();
    for (const c of controls.filter((c) => (c.dataset.navView || c.dataset.navTool?.split('/')[1] || c.value) === kind)) {
      assert.equal(c.disabled, !expected, `${root}: navigation ${kind}`);
      assert.equal(Boolean(c.title), !expected, `${root}: navigation reason ${kind}`);
    }
    context.renderHomeBoard();
    const html = context.els.countryList.innerHTML;
    const entry = html.match(new RegExp(`<button[^>]*data-home-view="${kind}"[^>]*>`))?.[0];
    assert.ok(entry, `${root}: home ${kind} remains visible`);
    assert.equal(/ disabled/.test(entry), !expected);
    assert.equal(/ title="/.test(entry), !expected);
    if (kind === 'culture') {
      const tool = html.match(/<button[^>]*data-home-tool-route="\/culture\/incorporation"[^>]*>/)?.[0];
      assert.ok(tool);
      assert.equal(/ disabled/.test(tool), !expected);
      assert.equal(/ title="/.test(tool), !expected);
    }
  }
  for (const entry of context.versionConfig.versions) {
    route = ['home'];
    await context.loadVersion(entry.version, { replaceUrl: false });
    assert.equal(context.loadedDataVersion, entry.version);
    checkGates('culture', true);
    checkEntries('culture', true);
    checkGates('religion', true);
    checkEntries('religion', true);
  }
  // Exercise the absent-religion boundary even though all shipped 1.15.x versions currently declare religion.
  context.dataIndex = { chunks: { culture: {} } };
  checkGates('religion', false);
  checkEntries('religion', false);
  for (const locale of ['zh-Hans', 'en']) {
    context.localeRuntime.current = locale;
    route = ['religion', 'test-key'];
    assert.equal(context.dataChunksForCurrentRoute().length, 0);
    const before = alerts.length;
    await context.applyHash();
    assert.equal(alerts.length, before + 1);
    assert.equal(alerts.at(-1), context.siteDatasetUnavailableMessage('religion'));
    assert.ok(locale === 'en' ? alerts.at(-1).includes('does not provide') : alerts.at(-1).includes('未提供'));
    assert.equal(context.state.view, 'home');
  }
  // Exercise the absent-culture boundary even though all shipped versions currently declare culture.
  context.localeRuntime.current = 'en';
  context.dataIndex = { chunks: { religion: {} } };
  checkGates('culture', false);
  checkEntries('culture', false);
  for (const parts of [['culture'], ['culture', 'test-key'], ['culture', 'incorporation']]) {
    route = parts;
    assert.equal(context.dataChunksForCurrentRoute().length, 0);
    const before = alerts.length;
    await context.applyHash();
    assert.equal(alerts.length, before + 1);
    assert.equal(alerts.at(-1), context.siteDatasetUnavailableMessage('culture'));
  }
  for (const kind of ['cultureTrait', 'cultureTraitGroup']) {
    assert.equal(context.siteSearchKindAvailable(kind), false);
    assert.equal(context.siteEntityLinkable(kind), false);
  }
  context.VICDATA_SITE_MANIFEST = { entities: { linkable: [], fallbackMode: 'filter-character', filterRoutes: ['culture', 'religion'] } };
  context.resetSiteManifestCache();
  for (const href of [undefined, '#/culture/test-key']) {
    const pill = context.conceptPill({ kind: 'culture', key: 'test-key', label: 'Test', href });
    assert.ok(pill.startsWith('<span '));
    assert.ok(!pill.includes('data-filter-route='));
    assert.ok(pill.includes('title="This game version does not provide'));
  }
  delete context.VICDATA_SITE_MANIFEST;
  context.resetSiteManifestCache();
  // A subsequent real version load must restore gates, links, entry state, and route dependencies without reloading the app.
  route = ['religion', 'test-key'];
  await context.loadVersion('1.15.3', { replaceUrl: false });
  for (const kind of ['culture', 'religion']) { checkGates(kind, true); checkEntries(kind, true); }
  assert.ok(context.dataChunksForCurrentRoute().includes('religion'));
  route = ['culture', 'incorporation'];
  assert.ok(context.dataChunksForCurrentRoute().includes('culture'));
  // Dataset declarations cannot enable a feature forbidden by the site's own manifest.
  context.VICDATA_SITE_MANIFEST = { modules: { views: ['home'], routes: ['home'] }, search: { kinds: [] }, entities: { linkable: [] } };
  context.resetSiteManifestCache();
  checkGates('culture', false);
  checkGates('religion', false);
  console.log(`PASS ${root}: index capabilities, gates, routes, links, bilingual reasons, entry restoration`);
}
