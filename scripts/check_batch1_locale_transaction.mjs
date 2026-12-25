import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Exercise the real runtime in isolation; script transport and DOM are controlled boundaries.
const roots = ['site', 'site/vc', 'Victorian Century Database', 'site/explorable-real-world-resources', 'site/tr-rr-compat', 'site/ra'];
async function runtime(root) {
  const location = new URL('https://example.test/zh-Hans/company');
  const classes = new Set();
  const control = { value: 'zh-Hans' };
  const alerts = [];
  const failures = new Set();
  const gates = new Map();
  const hits = new Map();
  let route = ['company'];
  let context;
  const document = {
    currentScript: null,
    documentElement: { lang: 'zh-Hans', removeAttribute() {} },
    body: { classList: { add: (v) => classes.add(v), remove: (v) => classes.delete(v), contains: (v) => classes.has(v) }, dataset: {} },
    querySelector: (q) => q === '#navigationDrawerLanguage' ? control : null,
    querySelectorAll: () => [],
    createTextNode: (v) => v,
    createElement: () => ({ remove() {} }),
    head: { appendChild(script) {
      const path = new URL(script.src, location).pathname.split('/').at(-1);
      hits.set(path, (hits.get(path) || 0) + 1);
      Promise.resolve().then(async () => {
        await gates.get(path)?.promise;
        if (failures.has(path)) { script.onerror(); return; }
        const locale = path.includes('zh-Hans') ? 'zh-Hans' : 'en';
        if (path.startsWith('ui.')) {
          context.VICDATA_UI_LOCALES[locale] = { messages: { 'ui.localeLoadFailed': 'Language load failed: {locale}', 'ui.loadingLocale': 'Loading {locale}' } };
        } else {
          const key = path.split('.')[0];
          context.VIC3_LOCALE_CHUNKS[`${key}-${locale}`] = { locale, messages: { [`${key}.name`]: `${locale}:${key}` } };
        }
        script.onload();
      }).catch(script.onerror);
    } },
  };
  const index = { chunks: { company: { files: [] }, country: { files: [] } }, locales: { chunks: {} } };
  for (const locale of ['zh-Hans', 'en']) {
    index.locales.chunks[locale] = Object.fromEntries(['company', 'country'].map((key) => [key, { files: [{ path: `${key}.${locale}.js`, id: `${key}-${locale}`, sha256: key }] }]));
  }
  const sandbox = {
    URL, URLSearchParams, Intl, Set, Map, console: { warn() {} }, document, location,
    navigator: { languages: ['zh-CN'] },
    alert: (message) => alerts.push(message),
    localStorage: { getItem: () => null, setItem() {} },
    history: { replaceState(_s, _t, url) { location.href = new URL(url, location).href; } },
    requestAnimationFrame: (fn) => fn(), queueMicrotask,
    VICDATA_LOCALE_CONFIG: { storageKey: 'language', supported: ['zh-Hans', 'en'].map((id) => ({ id, label: id, ui: `ui.${id}.js`, collator: id === 'en' ? 'en' : 'zh-CN' })) },
    VICDATA_UI_LOCALES: {}, VIC3_LOCALE_CHUNKS: {},
    dataIndex: index, loadedDataVersion: 'test', loadedDataChunks: new Set(['company', 'country']), dataChunkLoadPromise: null,
    data: {}, mapData: null, standaloneSiteConfig: {}, state: {}, els: {},
    parseCurrentRoute: () => ({ parts: route, query: '' }),
    parsePathnameSegments: () => ({ pathLocale: location.pathname.split('/')[1] }),
    isHistoryRoutingEnabled: () => true,
    buildAppUrl: (path, { locale }) => `/${locale}${path}`,
    siteRouteAvailable: () => true, siteViewAvailable: () => true,
    hideTransientOverlays() {}, scrollTo() {}, scrollY: 0,
  };
  sandbox.window = sandbox;
  context = vm.createContext(sandbox);
  const run = (code) => vm.runInContext(code, context);
  for (const name of ['i18n.js', 'data.js', 'ui.js']) {
    vm.runInContext(await readFile(new URL(`../${root}/app/${name}`, import.meta.url), 'utf8'), context, { filename: `${root}/${name}` });
  }
  // Rendering is not the subject here; failures at this boundary exercise transactional rollback.
  run('applyLoadedDataset = () => {}; renderFilterOptions = () => {}; syncViewLabels = () => {}; render = () => {}; dataChunksForCurrentRoute = () => parseCurrentRoute().parts;');
  run('hideTransientOverlays = () => {};');
  return {
    run, context, alerts, control, location, failures, hits, classes,
    route(value) { route = value; },
    gate(path) {
      let release;
      const promise = new Promise((resolve) => { release = resolve; });
      gates.set(path, { promise });
      return release;
    },
    async untilHit(path) {
      for (let i = 0; i < 100; i++) { if (hits.has(path)) return; await Promise.resolve(); }
      assert.fail(`Transport did not request ${path}`);
    },
  };
}

for (const root of roots) {
  {
    const h = await runtime(root);
    h.failures.add('ui.en.js');
    await h.run('initializeLocale()');
    assert.equal(h.run('localeRuntime.current'), 'zh-Hans');
    assert.equal(h.context.document.documentElement.lang, 'zh-Hans');
    h.location.pathname = '/en/company';
    h.control.value = 'en';
    await h.run('handleRouteNavigation()');
    assert.equal(h.run('localeRuntime.current'), 'zh-Hans');
    assert.equal(h.location.pathname, '/zh-Hans/company');
    assert.equal(h.control.value, 'zh-Hans');
    assert.match(h.alerts.at(-1), /Language load failed/);
    h.location.pathname = '/en/company';
    await assert.rejects(h.run('initializeLocale()'));
  }
  {
    const h = await runtime(root);
    const release = h.gate('company.en.js');
    const pending = h.run('switchLocale("en")');
    await h.untilHit('company.en.js');
    await h.run('switchLocale("zh-Hans")');
    release();
    assert.equal(await pending, false);
    assert.equal(h.run('localeRuntime.loadedChunks.size'), 0);
    assert.equal(h.run('localeRuntime.dataMessages.en'), undefined);
    assert.equal(h.classes.has('data-loading'), false);
    assert.equal(await h.run('switchLocale("en")'), true);
    assert.equal(h.run('translateMessage("company.name")'), 'en:company');
    const count = h.hits.get('company.en.js');
    await h.run('ensureDataChunks(["company"])');
    assert.equal(h.hits.get('company.en.js'), count, 'committed cache must avoid refetch');
  }
  {
    const h = await runtime(root);
    const release = h.gate('company.en.js');
    const pending = h.run('switchLocale("en")');
    await h.untilHit('company.en.js');
    h.route(['country']);
    release();
    assert.equal(await pending, true);
    assert.equal(h.run('translateMessage("country.name")'), 'en:country');
    assert.equal(h.run('localeRuntime.loadedChunks.has("test|en:company.en.js")'), false);
  }
  {
    const h = await runtime(root);
    const release = h.gate('company.en.js');
    const pending = h.run('switchLocale("en")');
    await h.untilHit('company.en.js');
    h.run('dataLoadGeneration += 1; resetDataLocaleCaches()');
    release();
    assert.equal(await pending, false);
    assert.equal(h.run('localeRuntime.loadedChunks.size'), 0);
    assert.equal(h.run('localeRuntime.current'), 'zh-Hans');
  }
  {
    const h = await runtime(root);
    await h.run('initializeLocale()');
    h.failures.add('country.en.js');
    h.route(['company', 'country']);
    h.control.value = 'en';
    assert.equal(await h.run('switchLocale("en")'), false);
    assert.equal(h.run('localeRuntime.loadedChunks.size'), 0);
    assert.equal(h.run('localeRuntime.dataMessages.en'), undefined);
    assert.equal(h.control.value, 'zh-Hans');
    assert.match(h.alerts.at(-1), /Language load failed/);
    h.failures.clear();
    assert.equal(await h.run('switchLocale("en")'), true);
    assert.equal(h.run('translateMessage("company.name")'), 'en:company');
    assert.equal(h.run('translateMessage("country.name")'), 'en:country');
  }
  {
    const h = await runtime(root);
    h.run('localStorage.setItem = () => { throw new Error("storage blocked"); }');
    assert.equal(await h.run('switchLocale("en")'), true);
    assert.equal(h.run('localeRuntime.current'), 'en');
    assert.equal(h.location.pathname, '/en/company');
    assert.equal(h.control.value, 'en');
    const formats = h.run('[localeRuntime.collator, localeRuntime.numberFormat, localeRuntime.pluralRules]');
    h.run('render = () => { throw new Error("render failed"); }');
    assert.equal(await h.run('switchLocale("zh-Hans")'), false);
    assert.equal(h.run('localeRuntime.current'), 'en');
    assert.equal(h.run('localeRuntime.messages'), h.run('window.VICDATA_UI_LOCALES.en.messages'));
    assert.equal(h.context.document.documentElement.lang, 'en');
    assert.equal(h.location.pathname, '/en/company');
    assert.equal(h.control.value, 'en');
    assert.equal(h.run('localeRuntime.collator'), formats[0]);
    assert.equal(h.run('localeRuntime.numberFormat'), formats[1]);
    assert.equal(h.run('localeRuntime.pluralRules'), formats[2]);
    assert.equal(h.run('localeRuntime.dataMessages["zh-Hans"]'), undefined);
    assert.match(h.alerts.at(-1), /Language load failed/);
  }
  {
    const h = await runtime(root);
    const release = h.gate('company.zh-Hans.js');
    const pending = h.run('ensureDataChunks(["company"])');
    await h.untilHit('company.zh-Hans.js');
    h.run('dataLoadGeneration += 1; resetDataLocaleCaches()');
    release();
    await pending;
    assert.equal(h.run('localeRuntime.loadedChunks.size'), 0);
    assert.equal(h.run('localeRuntime.dataMessages["zh-Hans"]'), undefined);
  }
  console.log(`PASS ${root}: locale transaction failures, cancellation, cache, route and generation races`);
}
