import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const roots = ["site", "site/vc", "Victorian Century Database", "site/explorable-real-world-resources", "site/tr-rr-compat", "site/ra"];
const hostile = `O'Reilly & "quoted" <img src=x onerror=alert(1)>`;
// Decode only the entities emitted by the production attribute encoder.
const decode = (text) => text.replaceAll("&quot;", '"').replaceAll("&gt;", ">").replaceAll("&lt;", "<").replaceAll("&amp;", "&");
const attribute = (html, name) => decode(html.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] || "");

for (const root of roots) {
  let onImageError;
  const context = vm.createContext({
    URL, URLSearchParams, console,
    location: new URL("https://example.test/"),
    standaloneWebpAssetPaths: new Set(["assets/laws/law_test.png"]),
    document: {
      currentScript: { src: "https://example.test/app/components.js?v=site-1.16.003" },
      addEventListener(type, listener, capture) {
        if (type === "error" && capture) onImageError = listener;
      },
    },
    entityText: (entity, _field, fallback) => entity?.name || fallback || "",
    t: (_key, fallback) => typeof fallback === "string" ? fallback : "",
    state: {}, els: { countryList: {} }, byCulture: new Map(), byStateRegion: new Map(),
    hostile,
  });
  const run = (code) => vm.runInContext(code, context);
  for (const file of ["components.js", "military.js", "presentation.js"]) {
    run(await readFile(new URL(`../${root}/app/${file}`, import.meta.url), "utf8"));
  }
  for (const suffix of ["dds", "png", "webp", "tga", "PNG"]) {
    const html = run(`lawIconHtml({icon: 'gfx/law_test.${suffix}', name: hostile})`);
    assert.equal(attribute(html, "src"), "assets/laws/law_test.png");
    assert.equal(attribute(html, "alt"), hostile, "alt must survive exactly one HTML encoding");
    assert.equal(attribute(html, "data-image-error-action"), "remove");
    assert.equal(attribute(html, "onerror"), "");
    assert.ok(!html.includes("<img src=x"), "name must not create markup");
  }
  const queryPath = run('withAssetCacheToken("assets/ideologies/test.png?x=a%26b&v=old&v=older#part")');
  const queryUrl = new URL(queryPath, "https://example.test/");
  assert.equal(queryUrl.searchParams.get("x"), "a&b");
  assert.deepEqual(queryUrl.searchParams.getAll("v"), ["site-1.16.003"]);
  assert.equal(queryUrl.hash, "#part");
  for (const path of ["https://cdn.example.test/a.png?x=1&v=old#part", "//cdn.example.test/a.png", "assets/laws/a.png?x=1#part"]) {
    context.path = path;
    assert.equal(run("withAssetCacheToken(path)"), path);
  }
  const html = run('webpPreferredImageHtml({className: "icon", path: "assets/test.png", alt: hostile, fallbackSrc: hostile})');
  assert.equal(attribute(html, "data-image-fallback"), hostile);
  assert.equal(attribute(html, "alt"), hostile);
  assert.equal(attribute(html, "onerror"), "");

  const classes = new Set();
  let sourcesRemoved = 0;
  let assignments = 0;
  let src = "broken.webp";
  const image = {
    tagName: "IMG", dataset: { imageFallback: "safe.png", imageErrorAction: "broken" },
    classList: { add: (value) => classes.add(value) },
    closest: () => ({ querySelectorAll: () => [{ remove() { sourcesRemoved++; } }] }),
    get src() { return src; }, set src(value) { assignments++; src = value; },
    remove() { this.removed = true; },
  };
  onImageError({ target: image });
  assert.equal(src, "safe.png");
  assert.equal(sourcesRemoved, 1, "picture sources must not block the fallback");
  onImageError({ target: image });
  assert.equal(assignments, 1, "failed fallback must not retry forever");
  assert.equal(classes.has("is-broken"), true);
  image.dataset = { imageErrorAction: "remove" };
  onImageError({ target: image });
  assert.equal(image.removed, true);
  image.dataset = { imageErrorHandler: "military-ship-visual", imageFallback: "emblem.webp" };
  const container = { classList: { add: (value) => classes.add(value) }, hidden: false };
  image.closest = () => container;
  onImageError({ target: image });
  assert.equal(src, "emblem.webp");
  assert.equal(classes.has("is-emblem-fallback"), true);
  onImageError({ target: image });
  assert.equal(container.hidden, true, "second ship failure must stop and hide the visual");

  // Isolate unrelated rendering; exercise the actual country output slots.
  run('renderEntityBadge = conceptTag = countryNameText = rowDetailButton = countryCapitalText = countryTagPills = () => "";');
  run('renderCountryList([{tag: hostile}])');
  assert.equal(attribute(context.els.countryList.innerHTML, "data-country"), hostile);
  assert.equal(attribute(context.els.countryList.innerHTML, "data-map-focus-tag"), hostile);
  run('stateRegionLinks = strategicRegionLinks = countryStartingStateRegionLinks = countryLinks = cultureLinks = () => ""; renderTextSpec = ({message}) => message;');
  const regions = run('countryDetailRegionsContent({tag: "TEST", specialMechanic: hostile})');
  assert.ok(regions.includes(run('escapeHtml(hostile)')));
  assert.ok(!regions.includes("<img src=x"), "specialMechanic is text, not HTML");
  console.log(`PASS ${root}: image URL/encoding, fallback lifecycle, country output slots`);
}
