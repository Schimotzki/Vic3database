# Site Announcements

## 2026-12-25｜Site 2.0.005

Introduced privacy-first, zero-cookie anonymous usage telemetry across all five libraries (no third-party trackers, no cookies or local tracking IDs, no raw IP persistence, and full respect for browser `DoNotTrack`) to guide ongoing localization and tool improvements:

- **Lightweight Zero-Privacy Telemetry**: Uses debounced in-memory batching to record anonymous aggregate counts for page visits, zero-result searches, 11-layer map exploration, and the 10 in-game planning/calculation tools—with zero impact on page layout, performance, or offline behavior.
- **Data-Driven Localization & Search Refinement**: Surfaces zero-result search queries to help backfill missing aliases and entries, prioritizes upcoming multilingual translations for the Paradox script interpreter based on real 12-locale usage, and updates cache tokens to `site-2.0.005` across all five sites.

## 2026-12-25｜Site 2.0.004

Restored missing resource-building icons and heatmap gradients on the Tech & Res - Real Resources Compat subsite (`/tr-rr-compat/`), and audited and fixed six related icon-routing gaps across all five libraries:

- **Tech & Res Compat Resource Icons & Heatmap Palettes**: Mapped all 7 exclusive extractables and utilities (Common Ores Mines, Bauxite Mines, Advanced Ores Mines, Uranium Mines, Rare Earths Mines, Natural Gas Rigs, and Water Plants) to `/tr-rr-compat/assets/buildings/` with matching resource heatmap gradients, fixing missing icons across the Region table, State Region detail tables, selection summaries, and country starting-resource views.
- **Subsistence Building & Pop Acceptance Law Icons**: Restored all 5 vanilla subsistence building icons on State Region detail pages across all five libraries, and switched the Pop Qualifications & Acceptance Calculator from hardcoded `.png` key guesses to unified `lawIconUrl` resolution (fixing mismatched icons such as *Subjecthood*, *Millet System*, and Victorian Century's *Pan-Islamism*).
- **RA / VC Subsite-Exclusive Routing & Script Interpreter Icons**: Added subsite-aware icon routing for Realism AI exclusive laws (102 icons), technologies, and religions (18 icons), Victorian Century exclusive diplomatic actions and treaty articles in technology references, and Paradox script interpreter cards across VC, RA, and Tech & Res Compat; expanded `check_v2_data_health.mjs` to enforce 1:1 runtime icon-routing parity across all five sites.

## 2026-12-25｜Site 2.0.003

Launched full employment-reduction (`employee_mult`) modeling across both the Output Calculator and Industry Chain Planner, complete with Victorian Century technology toggles, backward-compatible URL sharing, bidirectional cross-tool handoff, and direct Urban Center selection:

- **Full Employment Modifier (`employee_mult`) Support in Output Calculator & Industry Planner**: Added per-building and global employment modifier (%) inputs using draft-state text controls (supporting direct minus signs, decimals, `ArrowUp`/`ArrowDown` stepping with `Shift` for `±5%`, quick presets from `0%` to `-50%`, and a safe `-95%` / `×0.05` floor). Combines state traits, company prosperity, technology, global, and per-building modifiers additively, updating workforce totals, productivity, estimated weekly profit, state labor checks, comparison snapshots, and Leontief balancing previews in real time.
- **Victorian Century (`/vc/`) Employment Technologies & Direct Urban Center Selection**: Automatically surfaces matching employment-reduction technologies (such as VC Urban Center's *Organized Sports*, *Elevator*, and *Paved Roads*) with one-click toggles while staying hidden when none apply; added *Urban Center* directly to the Output Calculator picker and the Planner's special-buildings toggle (while keeping services excluded from automatic upstream balancing) with URL fallback rendering in the selector.
- **Backward-Compatible URL Sharing, Bidirectional Handoff & Mobile Polish**: Extended planner and calculator share URLs (`ge`, `tech`, and per-building employment slot; zero defaults stay omitted and legacy links remain 100% compatible) with full bidirectional parameter handoff between Output Calculator and Industry Planner; distinguished workforce reduction vs. increase visual cues, improved mobile 3-column modifier grids, and updated all 12 locale bundles and `site-2.0.003` cache tokens across all five libraries.

## 2026-12-25｜Site 2.0.002

Restored the grouped building-icon filter for Companies and the Company Composer, fixed Victorian Century (`/vc/`) military stats caused by `INJECT` overwrites, and hardened 2.x cache busting, subsite localization, and stability across all five libraries:

- **Grouped Building-Icon Filter for Companies & Company Composer**: Added a 7-group building icon filter matrix (Mines, Other resources, Agriculture, Light industry, Heavy industry, Military industry, and Infrastructure & other—dynamically adapting to mod buildings while excluding Gold Fields and Subsistence Buildings) to both `/company` and `/company/composer`, complete with an "Include industry charters" toggle for extension buildings, a label toggle, bidirectional `?building=&charter=` URL sync, and a React Hooks fix resolving blank-screen transitions between the company list and detail pages.
- **Victorian Century (`/vc/`) Military Stats Fix & Army Composer Fix**: Rebuilt the VC military dataset with additive `INJECT` merging so Trench/Squad/Mechanized Infantry defense (`45 / 55 / 65`), Light Tanks offense/defense (`50 / 40`), unit and mobilization upkeep/recovery stats, ship stats and Troop Ship range modifications, Supply Ship construction/materiel costs (`25 / 25 / 0.25`), and 1.15 extended military metadata all match in-game values; also fixed Army Composer omitting cavalry `unit_occupation_mult` from `battle_modifiers`.
- **Site-Wide Cache Busting, Subsite Downloads & Data Hygiene**: Added versioned cache-busting query tokens and failure recovery to data indexes, data/locale shards, vector maps, and flag bundles; restored 8K map/dataset download bundles and Steam Workshop links on the Explorable Real-World Resources and Tech & Res Compat home and about pages; backfilled missing RA English labels and character portraits, sanitized local paths in data chunks, and improved binary save parsing, deferred character search, clipboard fallbacks, and split 12-locale sitemaps.

## 2026-12-25｜Site 2.0.001

Fixed an issue introduced in 2.0 where browser tab icons (favicons) on mod subsites remained on the vanilla main-site icon:

- **Subsite Browser Tab Favicons Restored Across All Five Libraries**: Updated static entry HTML, server-side metadata injection, and SPA runtime switching so Victorian Century (`/vc/`), Explorable Real-World Resources (`/explorable-real-world-resources/`), Realism AI History Line (`/ra/`), and Tech & Res Compat (`/tr-rr-compat/`) always expose their own `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png`, and `data-site` theme attribute—both on direct page loads and when switching libraries inside the app.

## 2026-12-25｜Site 2.0.000

Vic3database 2.0 is now live: the entire database has been rebuilt on a modern React + TypeScript architecture with native 12-language routing, introducing the local Save-Game Advisor, Art Gallery, Version & Mod Diff, 12-Locale Localization Lookup, Modifier Reverse Index, and Technology Research Simulator across all five libraries (Vanilla, Victorian Century, Realism AI, Explorable Real-World Resources, and Tech & Res Compat):

- **Pure-Frontend Save-Game Advisor (`.v3`)**: Parse Victoria 3 `1.15.3` text, compressed, and binary save files directly in your browser (zero uploads), switch playable countries, and feed live save state into the Industry Chain Planner, Output Calculator, Company Solver, Tech Research Simulator, Incorporation Calculator, and State Statistics.
- **Art Gallery & Event Cinematics (`/gallery`)**: Browse loading screens, event illustrations, concept art, and HD MP4 event cinematics with category and DLC emblem filters plus a full-bleed lightbox viewer.
- **New Research Simulator, Version Diff, 12-Locale Lookup & Modifier Reverse Index**: Added the 5-era Technology Research Simulator (`/technology/simulator`), field-level Version & Mod Diff comparator (`/diff`), 12-language official Localization Lookup workbench (`/loc`), and site-wide Modifier Reverse Index (`/modifiers`).
- **Military & Site-Wide UX Upgrades**: Added Army Composer, Navy Composer, and 1.15 Commander Orders / Battle Conditions / Combat Width panels; streamlined the Industry Chain Planner with a collapsible presets/saves drawer and single-line EoS control, added callout badges for narrow Pop Needs ranges, upgraded the Religion board to a desktop split map-and-cards layout, and refined mobile tabs across Country Detail and Gallery.
- **12-Language Routing & Asset Precision**: Added clean URLs and on-demand shard loading across 12 languages; evaluated in-game `[GetDefine(...)]` (`100K` pops per infrastructure) and all 22 vanilla `[GetBattleCondition(...).GetName]` macros, aligned icon resolvers across all five subsites, and completed missing VC English modifier labels with zero broken images or 404s.

## 2026-12-23｜Site 1.17.002

Synced the **Tech & Res - Real Resources Compat v2.4.0** rebalanced mineral datasets, 8K distribution maps, and formula-driven Excel download bundles to the `/tr-rr-compat/` subsite:

- **Tech & Res Compat Subsite Updated to v2.4.0**: Updated all 676-state reserves for the 6 Tech & Res extractables (Bauxite, Uranium, Rare Earths, Natural Gas, Common Ores, and Advanced Ores) under the tuned v2.4.0 power-law parameters—gently smoothing extreme low-population enclave peaks back into mid/small mining regions and raising 1836 discovered Common Ores from 3,016 to 6,826 levels.
- **Refreshed Bilingual Download Bundles & Cache Tokens**: Rebuilt all 7 formula-driven Excel workbooks (`.xlsx`) and 7 lossless 8K distribution maps (`.png`) inside the `/tr-rr-compat/` EN/ZH download packs, and aligned `site-1.17.002` static cache tokens across all subsites.

## 2026-12-23｜Site 1.17.001

Follow-up bugfix and usability release for `1.17.000`, addressing Output Calculator crashes, state-trait and company-prosperity employment reduction, per-good output controls for multi-output buildings, and missing SEO routes:

- **Output Calculator Bugfixes**: Fixed the single-scenario 5×5 profit matrix crash (and duplicate `£` prefix) when an average weekly wage is entered; fixed auto company throughput displaying `+—%` due to an argument mismatch; fixed first-time column-axis swapping and the missing corner backslash in the 5×5 matrix; and fixed 16 mismatched English i18n keys for decrees, power bloc principles, and country ranks (including the `resources` decree ID).
- **State Trait & Company Prosperity Employment Reduction**: Added `employee_mult` support in `economy-calc.js` for both state traits (47 port traits across VC/ERWR/TR-RR) and company prosperity modifiers, updating employment, productivity, estimated weekly profit, price thresholds, and the 5×5 matrix; indexed employment-only prosperity companies and added goods-output and employment matching to prosperity company recommendations; synced employment modifier counts into the Industry Chain Planner's state-trait toggle.
- **Per-Good Output Bonuses for Multi-Output Buildings**: Added per-good output bonus (%) controls and a reset button for multi-output buildings (such as Synthetics Plants, Chemical Plants, and Food Industries) with full share-URL round-trip support and automatic pruning of stale bonuses when switching production methods.
- **UX Polish & SEO Coverage**: Displayed selected state traits directly under the state picker, pinned the active owning company pill, forwarded owning company throughput configs when opening in the Industry Chain Planner, preserved right-pane `<details>` open states during slider/wage updates, unified debounced IME-safe search and locale-switch clearing, and added 11 tool and subpage routes (`building/output`, `building/planner`, `goods/prestige`, Military, and Qualifications) to SEO metadata and sitemaps.

## 2026-12-23｜Site 1.17.000

Launched the new **Output Calculator** and enhanced the Industry Chain Planner, added law-building restriction/removal data, retired legacy `1.13.x` snapshots, and delivered IME-safe search debouncing, atomic locale rollbacks, five-site theme polish, and unified Explorable Real-World Resources (ERWR) naming:

- **New Output Calculator & Industry Chain Planner Enhancements**: Added the new **Output Calculator** under Buildings and Tools (also available on `/vc/`), supporting custom Economy of Scale caps, throughput and goods-output bonuses, and a 5×5 price sensitivity matrix for net output and productivity analysis; the Industry Chain Planner now also supports output bonuses and custom EoS caps.
- **Law-Building Restrictions & Building Baseline Fields**: Enriched vanilla `1.15.3` and Victorian Century (`/vc/`) law records with disallowed buildings, buildings removed on enactment, and bilingual enactment tooltips, and added Economy of Scale, government-funded, and construction-cost baseline fields to building datasets.
- **1.15.x Snapshot Consolidation & Capability Gating**: Retired legacy `1.13.9`–`1.13.11` snapshots so the main site focuses on `1.15.0`–`1.15.3`; navigation entries, Global Search categories, entity links, and direct routes intersect subsite manifests with the active version's data index to prevent missing-shard errors.
- **Site-Wide Search Debouncing & IME Composition Protection**: Unified 120ms debounced search handling across main boards, Global Search, Prestige Goods, Military, Technology, Characters / Traits / Name Pools, the Incorporation Calculator, and State Statistics; composition sessions pause intermediate filtering and block accidental `Enter` submissions while clearing the input restores results immediately.
- **Atomic Locale Switching & Rollback**: Locale shards are now staged before commit so canceled, superseded, or failed requests cleanly roll back UI language state, URLs, and caches without polluting loaded messages, and Chinese cold starts are no longer blocked if an optional English fallback bundle fails.
- **Runtime Description Refresh & Asset Fallback Hardening**: Refreshed in-game runtime value annotations and inline concept-icon text across vanilla `1.15.3`, Victorian Century (`/vc/`), and Explorable Real-World Resources (ERWR) descriptions, replaced inline image error handlers with declarative fallbacks, and aligned `site-1.17.000` static cache tokens across all subsites.
- **Unified ERWR Naming & Download Bundle Redirects**: Standardized theme stylesheets, locale keys, high-resolution map bundles (`erwr-theme.css`, `erwr-maps-zh.zip` / `erwr-maps-en.zip`), and build pipelines across the Explorable Real-World Resources and Tech & Res Compat subsites, with `301` permanent redirects preserved for legacy map bundle links.
- **Site-Wide UI Polish & Five-Site Theme Consistency**: Enabled `tabular-nums` alignment across Military, Pop Needs, Country Detail, and general record views; fixed mid-word English title wrapping across boards; replaced hardcoded colors in shared stylesheets with `--vic-*` semantic tokens and consolidated all five site palettes into `theme-palette.css`; and replaced heavy glassmorphism, oversized shadows, and hover-scale jitter with cleaner borders and surface elevation.

## 2026-12-19｜Site 1.16.001

The Incorporation Time Calculator now accounts for cultural traditions, the Industry Chain Planner received a round of fixes and enhancements, and several language-loading, cross-library navigation, and subsite stability issues were fixed:

- **Traditions in the Incorporation Time Calculator**: Cultures sharing a tradition now qualify for 15-year incorporation, tradition gains/losses from incorporation events are shown, and traditions can be temporarily attached to selected cultures by hand.
- **Industry Chain Planner (Beta) Fixes & Enhancements**: Fixed solver drift caused by subsistence farms occupying arable land; Victorian Century companies now support goods-output prosperity effects; industry profit is shown separately from government goods/wage costs; added a state-trait bonus toggle (on by default for single states); and fixed era-branch switching.
- **Library Switching Keeps Your Plan**: Switching libraries between the main site and `/vc/` while in the Industry Chain Planner now stays in the planner with your current plan instead of returning to the home page.
- **Stability Fixes**: Switching data versions now clears stale locale caches to prevent mismatched translations or errors; data chunks are committed through a queue to avoid concurrent-load conflicts and duplicated country lists; State Statistics "by owner" totals now include discovered resource amounts; switching top-level boards clears the region board's strategic-region, resource, and VC-change filters; home-page search jumps on the Real-World Resources and Compat sites now wait for the region board to finish loading, and "Compare with vanilla" markers persist on detail pages.
- **Subsite Data Cleanup**: Removed local path information from data indexes and corrected the Tech & Res Compat metadata to the compat pack's name, version, and Workshop source.

## 2026-12-18｜Site 1.16.000

Launched the new **Industry Chain Planner (Beta)** planned-economy simulator (also available on `/vc/`), alongside fixes for Qualifications, the Company Solver, and State Resource & Population Statistics:

- **New "Industry Chain Planner (Beta)" Planned Economy Simulator**: Compose building levels and production methods freely, batch-switch primary PMs and automation by technology era, solve closed-loop upstream ratios via Leontief I/O, and project annualized baseline GDP, GDP per 100 construction points, average productivity, and workforce composition; includes Economy of Scale caps, State Decrees, Power Bloc Principles, Company own (auto-computed by country rank/prestige with ownership share) and prosperity throughput bonuses, concrete state resource/arable/auto-subsistence checks, and full-state URL sharing. Currently in Beta — start in 3 steps ("Pick a preset or add buildings → Click Solve Upstream → Apply Rounded Solution") and share feedback with a Share Link.
- **Qualifications, Company Solver & State Statistics Fixes**: Fixed decaying qualification modifier stacking, Company Solver deduplication sorting, on-demand country shard loading in State Statistics, and starting flavor country-name edge cases.

## 2026-12-17｜Site 1.15.000

Launched the new top-level **Qualifications** board, revamped the Company Industry Solver, Company Building Composer, Incorporation Time Calculator, and State Resource & Population Statistics tools, and completed zero-fallback Paradox Script Interpreter v3 coverage across all remaining boards:

- **New Top-Level "Qualifications" Board**: Covers all Victoria 3 `1.15.3` profession qualification rules, an interactive qualification calculator, cultural/religious acceptance effects, and modifier source lookup (also available on `/vc/`).
- **Revamped Company Industry Solver & Company Building Composer**: Consolidated onto a single data-driven core engine with played-country perspective, custom Mod slots, rule exclusions, and `1.15.3` incorporation-time sorting (with starting core-state and hard-prerequisite badges), plus a 3-column layout, mobile polish, and support for all 241 companies on Victorian Century (`/vc/`).
- **Revamped Incorporation Time Calculator & State Resource & Population Statistics**: Upgraded layouts and interactive statistics tools, and introduced the starting flavor country-name engine.
- **Zero-Fallback Paradox Script Interpreter v3 Across All Remaining Boards**: Integrated laws, ideology weights/requirements, interest group flavor rules, country variants (flags/names/map colors), and dynamic state names into the v3 interpreter with unified rich entity provenance pills, alongside priority-sorted, deduplicated country variant cards with collapsible flag galleries.
- **Cross-Subsite Routing Fix**: Fixed path misparsing under `file://` and non-History URLs without a hash when switching subsites, preventing landings on an empty country view.

## 2026-12-15｜Site 1.14.009

Rebuilt the Victorian Century (`/vc/`) database against the latest Steam Workshop update with remastered icons and script fixes, alongside Interest Group flavor disambiguation and layout polish for the Interest Groups and Religion boards:

- **Victorian Century (`/vc/`) Rebuild Against Latest Workshop Update**: Synced with the 2026-12-12 update (Manifest `787676924637671979`, Victoria 3 `1.15.3` baseline), updating remastered icons for `24` Prestige Goods, `10` Companies, `6` Laws (`256×256`), event/journal icons, and the `256×256` VC emblem; incorporated updates to the French National Birthrate journal line, law amendments (`amendment_fra_maternity_allowance`, etc.) and bilingual localization, American Civil War events, and British/Qing journal scripts, while refreshing the Paradox Script Interpreter bilingual dictionary (sanitizing 5 residual VC event-title macros) and VC SEO sitemap.
- **Interest Group Flavor Disambiguation & Board Layout Polish**: Automatically appended `_2`, `_3` suffixes to distinguish duplicate-named country Interest Group flavor variants with distinct trait/ideology setups; refined Interest Group card icon sizing, title wrapping, and 3-column grid layout on medium viewports (`761px–1180px`), plus Religion detail page padding and card border-radius polish.

## 2026-12-10｜Site 1.14.008

Expanded the Paradox Script Interpreter v3 to Decisions, Events (including all options and `after` blocks), and Achievements—achieving zero raw script fallbacks across all nine major boards—alongside Journal interpreter polish and a full content-board audit:

- **Zero-Fallback v3 Interpreter Across Decisions, Events & Achievements**: Unified Plain / Annotated / Raw three-view interpreter cards across Decisions, Events, and Achievements with zero raw script fallbacks across 34,328 event cards (68,280 sections), 2,686 journal cards, 336 decision cards, and 608 achievement cards; enriched vanilla `1.15.3` event builds with `trigger`, `immediate`, `cancellation_trigger`, `after`, and option `ai_chance`, and populated concrete modifier values for 4,397 Victorian Century event options.
- **Cross-Library Variable Provenance & Rich Achievement Entity Pills**: Added cross-library provenance for 2,453 script variables, 965 localization entity lookups, and 2,630 validated character templates; Achievement descriptions and criteria now automatically link historical characters, journal entries, buildings, goods, laws, technologies, and countries as clickable concept pills, while `VIC3_SEARCH_INDEX` restores country names and hover tooltip headers on lazy-loaded pages.
- **Journal Interpreter Polish & Content-Board Audit Fixes**: Hardened narrow-drawer overflow handling, 3-level nesting indentation, duplicate scripted-button grouping, inline scope macro sanitization, and unified Raw-tab code display for Journal entries; upgraded Achievement DLC filtering, search-snippet matching, lazy-loaded icons, Event 2,326-icon lazy loading, clickable triggered-event pills across Decisions/Events/Journals, and automatic fallback for invalid cross-version detail routes.

## 2026-12-10｜Site 1.14.007

Post-1.14.006 audit fixes for Victorian Century (`/vc/`) journal loading and shard caching, Prestige Goods card/heading typography, and consistent site version labeling on `/ra/`:

- **Faster VC Journal & Decision Loading + Shard Caching Fix**: Journal and Decision list views now load only the `content` shard upfront (cutting initial download size by ~67%) and silently load `country` and `character` context in the background when opening a detail page; removed redundant timestamp query parameters from versioned data shard URLs so browser and CDN caching works properly, and replaced the misleading `0 journals` / empty message during loading with the loading indicator.
- **Fixed English Prestige Goods Card Truncation & Badge Overlap**: Switched Prestige Goods cards to a vertical flex layout without 2-line hard clamping so long English names display completely above `Added in VC` / `Adjusted in VC` badges without overlap or clipping; adjusted narrow English single-column base-good group headings to wrap cleanly without truncating labels such as `Aeroplanes`, `Ammunition`, and `Luxury Furniture`.
- **Unified Site Version Label on `/ra/`**: Added the `Site v1.14.007` prefix to the Realism AI History Line (`/ra/`) homepage footer badge (`Site v1.14.007 · RA 10.9 · Victoria 3 1.15.3`), matching the Real-World Resources and Compat subsites.

## 2026-12-10｜Site 1.14.006

This update launches the **Prestige Goods** subboard under Economy, upgrades the **Paradox Script Interpreter** to v3 across five existing boards and **Journal Entry** detail pages, and fixes on-demand country tier filtering:

- **New Economy "Prestige Goods" Subboard & Detail Pages (with Remastered VC Art)**: Directly accessible from the Economy navigation bar with a base-good/category photo-wall layout, associated company and sibling-variant links, unified 11-palette concept pills for related military units and consuming buildings (hiding the deprecated Ironclad Ships entry), plus 24 remastered `256×256` prestige good icons on Victorian Century (`/vc/`).
- **Paradox Script Interpreter v3 Engine Upgrade**: Rebuilt semantic analysis pipeline supporting dotted scope chains, full arithmetic formula evaluation, quantified/ordered iterators, clean dynamic-reference badges, and deep nesting flattening; refreshed official bilingual term tables (30,259 entries) and static modifier icons, achieving zero raw script fallbacks across all 16,010 bilingual sections in Companies, Parties, Law Amendments, Historical Characters & Traits, and Military.
- **Journal Entry Detail "Mechanics & Script" Interpreter**: Mounted the v3 full-script deconstruction card (Plain / Annotated / Raw views) on both the main site and `/vc/`, covering all 1,343 vanilla (`1.15.3`) and VC journal entries including activation/involvement gates, scripted progress bar formulas, normalized random pulse event weights, and 1.15+ multi-branch outcomes.
- **Country Tier Filtering & Dynamic Button Fix**: Fixed empty results when filtering by on-demand country shard attributes (such as country tier) and restored dynamic button click handling.

## 2026-12-05｜Site 1.14.005

Hotfix for Victorian Century (`/vc/`) `index.html` encoding corruption and strengthened post-release live verification:

- **Fixed VC `index.html` Mojibake & Broken DOM Structure**: Regenerated `/vc/index.html` cleanly in UTF-8 from the main template, eliminating initial-load garbled text, stray overlapping filter labels, replaced Hero titles, and collapsed filter sidebars on VC Journal/Event pages.
- **Hardened Live Release Verification**: Extended `verify_live.mjs` to check all five subsites (including the Tech & Res Compat subsite) for UTF-8/no-BOM encoding and intact HTML closing tags/attributes, plus DOM assertions for the VC home Hero title and Journal filter sidebar.

## 2026-12-05｜Site 1.14.004

Completed post-1.14.003 audit fixes and cross-site UI polish across the main site, VC, Explorable Real-World Resources, RA, and the Tech & Res Compat subsite:

- **Complete English State Trait Category Labels Across All Four Sites**: Added localized English labels for all 11 state trait category tags (including `Infrastructure & Market`, `Terrain & Climate`, `MAPI`, `Port`, `Disease & Colonization`, and `State Modifier`) across state detail cards and concept tooltips, eliminating raw snake_case keys on Main, VC, ERWR, and Compat, and added explicit English fields in the data extractor.
- **Instant Floating Tooltips for Region Map Resource Filters**: Added a lightweight `#filterIconTooltip` overlay supporting hover and keyboard focus across all map resource filter icons (including the 7 Tech & Res Compat minerals and Water Plants) with localized bilingual names, and removed native `title` attributes from icon buttons to prevent double tooltips on desktop browsers.
- **Main Homepage 2×2 Sister-Site Card Language Sync**: Synchronized titles, `aria-label` attributes, and language-preserving `href` links across all four homepage sister-site cards (including Explorable Real-World Resources) for both direct `?lang=en` entry and in-page language toggles.
- **Cross-Site UI Polish & Version Prefix Cleanup**: Improved L2 sub-navigation tab spacing and count-pill contrast (fixing cramped labels on `/ra/`), widened the desktop library switcher on ERWR and Compat so all five site names display without truncation, and removed the duplicate `site-` prefix from the Compat footer and badge tooltip (`Site v1.14.004`).

## 2026-12-05｜Site 1.14.003

Added end-to-end extraction and display for state trait `technology_modifier` blocks across all sites, and completed the Anatolian Plateau trait alias mapping for the **Tech & Res × Explorable Real-World Resources Compat** pack and subsite:

- **State Trait Technology Modifiers Across All Sites**: State trait detail cards, resource subsite lists, and concept tooltips now render technology-gated modifiers (such as post-Dynamite construction efficiency bonuses). Rebuilt region datasets for the main site (Victoria 3 1.15.3), Victorian Century (`/vc/`), Explorable Real-World Resources (`/explorable-real-world-resources/`), and the Compat subsite (`/tr-rr-compat/`).
- **Anatolian Plateau Alias Mapping in Compat Mod & Subsite**: Mapped `state_trait_anatolian_plateau` to the Real-World Resources key `state_trait_anatolia_plateau` (33 renewable power plant terrain fixes in total) and rebuilt `/tr-rr-compat/`, applying the `+15%` Renewable Energy Power Plants Throughput bonus to Ankara and Konya (31 patched traits across 139 state instances), while updating the compat subsite badge, version lines, and bilingual downloadable bundles to **v2.3.2** (read dynamically from `metadata.json`).

## 2026-12-05｜Site 1.14.002

Rebuilt **Explorable Real-World Resources** (`/explorable-real-world-resources/`) against the latest Steam Workshop update (2026-12-05 01:20, Manifest `6057764127650532836`) on the **Victoria 3 1.15.3** baseline, and rebuilt the **Tech & Res × Explorable Real-World Resources Compat** subsite (`/tr-rr-compat/`) in sync:

- **State Regions & Arable Land Fixes**: Added Banana Plantations as an arable land building type in Cape Verde and the Canary Islands; removed duplicate Anatolian Plateau traits from Konya and Ankara, and removed the misplaced Krasnoyarsk Leadfield trait from Tobolsk and Ob.
- **Mountain & River State Trait Updates**: Updated base construction and construction-sector max-level modifiers on Šar Mountains, Wasatch Range, Mount Lebanon, Taihang Mountains, and Qinling Mountains (with 44 mountain/plateau traits in the mod aligned to vanilla's Dynamite penalty-reduction mechanics), and added owned-province battle defense modifiers to Maritsa River, Neva River, Oka River, Pechora River, Moldova River, Ural River, and Lena River.
- **Tech & Res Compat Subsite Sync (`/tr-rr-compat/`)**: Rebuilt the compat subsite on top of the updated Real-World Resources dataset, inheriting all state region and trait updates while preserving all 7 recalculated resources, 676-state Water Plants, 116-state Hydroelectric Potential traits, and 32 renewable power plant terrain fixes.

## 2026-12-05｜Site 1.14.001

Rebuilt the **Victorian Century (VC)** database (`/vc/`) against the latest Steam Workshop update (2026-12-05 00:52, Manifest `119297078407326729`) on the **Victoria 3 1.15.3** baseline:

- **Expanded "French National Birthrate" Content**: Added the "Regulation of the Wet-Nursing Trade" journal entry (895 → 896 journal entries) and reworked the "French National Birthrate" journal entry; added 9 new French events ("The Welfare State", "The Revival of Traditional Values", "The Monot and Brochard Reports", "Decree Amending Articles 745, 815 and 1075 of the Civil Code", "The Assistance to Large Families Act", "On the Depopulation of France and the Remedies Therefor", "The Concordat", "Decree Amending Article 317 of the Penal Code", and "National Assembly Decree No. 1707"; 3,090 → 3,099 events); added 6 French birthrate law amendments ("Partage Égal", "Attribution Préférentielle", "State Monopoly of the Wet-Nursing Trade", "State Infant Protection Service", "Assistance to Large Families Act", and "Bachelor Tax", along with 5 "Political Concessions" amendments; 121 → 132 law amendments) and updated France's starting Monarchy amendment to "Partage Égal".
- **New Abolition Decisions (104 → 106 decisions)**: Added dedicated decisions "Abolish the Household Registration System" and "Abolish the Danka System" to prevent them from being reintroduced once abolished through normal means.
- **State Traits, Cultural Obsessions & Script Fixes**: Added Banana Plantations to Cape Verde and Canary Islands and gave Yue culture a starting Meat obsession; removed duplicate Anatolian Plateau traits from Konya and Ankara and Krasnoyarsk Leadfield from Tobolsk and Ob; adjusted construction/max-level modifiers on Wasatch Range, Taihang Mountains, Qinling Mountains, Mount Lebanon, and Shar Planina, along with script polish for "Grand Council", "Springtime of the Peoples", "Rebuild the seat of Parliament", and "French Journal Guide".

## 2026-12-05｜Site 1.14.000

This major release launches the standalone **Tech & Res × Explorable Real-World Resources Compat** database subsite (`/tr-rr-compat/`), integrates five-site navigation and SEO metadata, and fixes an issue where the home Hero section could disappear after returning from non-home routes:

- **New Tech & Res × Real Resources Compat Subsite (`/tr-rr-compat/`)**: Built on the Real-World Resources framework with a deep manganese violet & matte titanium gold dark palette and B2 brand crest, preserving 100% of vanilla real-world deposits and 676-state arable land without override drift; recalculates Bauxite (16,499), Uranium (5,998), Rare Earths (19,997), Natural Gas (30,002), Common Ores (30,001), Advanced Ores (38,001), and 676-state Water Plants (32,009) from USGS, IAEA/OECD-NEA, EI, and FAO AQUASTAT datasets, alongside 116-state Hydroelectric Potential traits, 5-state copper historical floors, and 32 renewable power plant terrain trait fixes; includes interactive resource maps, state resource/population statistics, bilingual search, and a combined bundle packaging Real-World Resources (10 Excels + 12 8K maps) with Compat (7 Excels + 7 8K maps).
- **Five-Site Integration & SEO Indexing**: Expands the main homepage sister-site wall into a 2×2 distinct-palette grid (VC royal burgundy, ERWR deep pine green, RA burnt amber, Tech & Res Compat manganese violet), connects all five subsites across the top-bar library switcher, and generates bilingual SEO metadata plus `sitemap-trrr.xml`.
- **Site-Wide Home Hero Visibility Fix**: Clears the `data-initial-non-home` attribute on `<html>` once initial routing and first render complete (and in startup error fallback), resolving the bug where entering or refreshing on a non-home route and then clicking the brand logo to return Home left `#homeWelcome` hidden across all five sites.

## 2026-12-04｜Site 1.13.001

This release unifies the site-wide sub-navigation architecture and fixes four post-1.13.000 audit issues across vanilla (`1.15.3`), Victorian Century (VC), Real-World Resources (ERWR), and Realism AI History Line (`/ra/`):

- **Unified L2 Underline Rail & L3 Segmented Track**: Extracted shared sub-navigation primitives across Main, VC, and RA for **Characters** (`Historical Characters` / `Character Traits` / `Name Pools`, gated by Site Manifest), **Military** (L2 `Army` / `Navy` / `General` paired with L3 unit/mobilization/ship/modification switches), and **Laws** (`Laws` / `Amendments` promoted above the 3-column layout with zero double-stacked count badges).
- **4-Site Theme Alignment & `@container` Responsive Toolbars**: Aligned L2 rails cleanly to the main content container width with horizontal scroll on narrow screens, added `@container` toolbar wrapping for long English labels, and inherited Main / VC / RA / ERWR semantic theme tokens throughout.
- **ERWR English Home Localization Fix**: Restored the missing `erwr.*` English/Simplified Chinese dictionary entries and dynamic re-render bindings so `/explorable-real-world-resources/index.html` renders all hero titles, intros, search placeholders, and navigation cards cleanly in English.
- **VC Changelog Sync & Canonical Subsite Links**: Updated `build_announcements_data.mjs` to sync `announcement-data.js` into VC builds and normalized cross-site switcher, `sitemap.xml`, and router subsite links to canonical `index.html` entry paths.
- **Cross-Module View Cleanup & Image Fallbacks**: Immediately clears stale views with a loading placeholder during cross-module chunk fetches, collapses/replaces empty navy ship art boxes with class emblems when large illustrations are absent, and adds `onerror` fallbacks for character portraits and interest group/DLC icons.

## 2026-12-03｜Site 1.13.000

This architectural release upgrades routing and subsite isolation while bringing Victorian Century (VC) up to parity with the new modules and polishing cross-site UI details across vanilla (`1.15.3`), VC, ERWR, and Realism AI History Line (`/ra/`):

[New]
· Declarative **Site Manifest** architecture: centralizes enabled boards, global search scopes, linkable entity whitelists, and subsite UI overrides across all four sites. References to disabled boards degrade automatically into character filter pills or static badges without dead links.
· Dual-mode unified router: upgrades routing to support both clean `History API` URLs and full legacy `#/` hash compatibility with synchronized language/history navigation, ready for server-side clean URL activation while keeping `#/` links working seamlessly on static hosting.
· Static SEO metadata & sitemaps: builds bilingual OpenGraph / Twitter Card metadata definitions (including flag and WebP portrait cards), `robots.txt`, and multi-site `sitemap.xml` indexes across all enabled boards.
· Full **Military (Phase 1)** & **Name Pools** datasets on Victorian Century (VC): generates VC military chunks (19 combat units, 18 mobilization options, 22 ship types, 271 ship modifications) and 325 culture name pools (36,236 entries).

[Fixes]
· Fixed top blank spacing above military boards on medium viewports (681px–1200px), right-edge clipping of ship-modification technology pills, and line wrapping on the Phase 2 roadmap tag in Military General.
· Fixed an async chunk-loading lock where navigating across boards to Name Pools could stay stuck behind background silent prefetching, and prevented transient version-gate warnings while the military chunk loads.
· Synced the ERWR footer site version badge, replaced full-width Chinese colons `：` in English law condition headers, prevented brief zero-count flashes on VC Chinese Ideology initial load, kept `57 technologies` inline on the English Technology overview card, and shortened clipped English search placeholders in Military and `/ra/` Traits.
· Fixed concept tooltip triggers on synthesized hover events in `/ra/`, restored missing concept icons in ERWR, and completed shared bilingual UI locale keys.

## 2026-12-03｜Site 1.12.000

This major feature and map-rendering release covers the vanilla main site (`1.15.3`), Victorian Century Database (VC), Explorable Real-World Resources (ERWR), and Realism AI History Line (`/ra/`) across Simplified Chinese and English (incorporating the unpushed `1.11.002` polish fixes):

[New]
· New **Military** board (Phase 1): launches the **Army**, **Navy**, and **General** subviews covering all 19 combat unit types (4 groups) with cultural unit art variants, 18 mobilization options (6 groups), 22 naval ship types (4 groups, defaulting to mid-tier base stats), and 271 ship modifications (7 slot categories) with side-by-side stat and modifier breakdowns.
· **Name Pools** & random character name generator: populates all 322 cultures with 35,422 name entries (25,164 unique localization keys, 0 missing in ZH/EN), supporting bilingual filtering by culture and one-click random name generation for any culture or the global pool.
· **Law Amendments** sub-board: integrates all 82 law amendments with parent law-group links, bilingual localization, and Paradox Script condition/modifier explanations.
· Redesigned hover concept tooltips & map popovers: unified gold-bordered frames, clear headers, and 11-palette entity chips with scrollable nested previews; clicking a trait inside map popovers now jumps directly to its filtered view.

[Improvements]
· Interactive map & crisp numeric labels overhaul (main site, VC & ERWR): computes interior label poles for every state using a dual-scale 2D Chamfer distance transform, bundles the **Inter Bold** numeric webfont with a 1px outline and 1:1 pixel/baseline snapping, resolves collisions once in world coordinates for zero overlaps, and reveals all labels cleanly once zoomed past `0.68×`; removes the 56.8MB legacy ocean flatmap textures in favor of a clean pale slate-blue sea and hidden sea-sea borders.
· 8K high-resolution map export rewrite: runs asynchronously without freezing the UI, names downloads cleanly by active language, dataset (Vanilla / VC / ERWR), and subject, and embeds a bilingual info card, legend tier notes, and release/date watermark.

[Fixes]
· Fixed inline formatting in site announcements and summaries: safely escapes HTML while rendering **bold** and `code` badges cleanly.
· Tightened the `/ra/` characters-and-traits boundary: updated `/ra/` search placeholders; streamlined the About dialog to show visible `/ra/` counts only; rendered disabled-board references as static `<span>` badges instead of dead links; added bilingual parsing for dynamic `country_<culture>_cultural_acceptance_add` (`_mult`) modifiers, custom `.png` ideology icon fallbacks, readable RA decision names such as `HNA_HNA`, English names/descriptions for all 84 RA-added traits, and a default-on Settings toggle to hide player easter-egg characters and traits.
· Fixed button overflow on English `#/technology` overview cards, shortened narrow sidebar search placeholders on English `#/law` and VC Chinese `#/ideology`, hid transient `0 laws` counts while loading, and improved history back navigation.

## 2026-12-03｜Site 1.11.001

This combined feature and maintenance release launches the new **Realism AI History Line — Characters** standalone subsite (`/ra/`), integrates library-switcher and homepage links across all four sites, and ships 5 post-1.10.000 fixes across the **Characters** and **Character Traits** boards:

[Added]
· New **Realism AI History Line — Characters** subsite (`/ra/`): authorized by the RA authors and **dedicated exclusively to characters, portraits, and 211 character traits** (excluding other Realism AI History Line mod systems such as events, laws, countries, and economy). Built from vanilla `1.15.3` merged with RA v10.9, it catalogs 3,404 historical and event characters, 1,920 rendered portraits, and 1,557 RA Added / Modified indicators behind a centered portal homepage with instant search, linked from the main homepage sister-site cards and the top-bar library selector across all sites.

[Fixes]
· Fixed duplicated `common/dna_data/` path prefixes in DNA source file paths on character detail pages.
· Improved **On Created** script interpretation on character detail pages to eliminate duplicated `set_variable set_variable` labels and render readable variable, modifier, event trigger, conditional branch, and career length statements.
· Fixed half-frame portrait flashes and aspect-ratio jumps during loading on the Portrait Gallery and character detail pages by adding a `4:5` skeleton placeholder and revealing full `640×800` portraits smoothly after decoding.
· Added proper English names and descriptions for 3 VC-added character traits (`special_ottoman_fatih`, `special_prince_governor`, and `special_yellow_flood_leader`).
· Fixed a cold-start race condition that could leave `#/character` stuck on `0 characters`, hid zero result counts until character data finishes loading, and moved the common law/ideology checkbox out of the Law Groups accordion.

## 2026-12-02｜Site 1.10.000

This major release launches the new **Characters** and **Character Traits** boards across both the main site (`1.15.3`) and Victorian Century Database (VC), overhauls character filtering and two-tier navigation shortcuts, adds a 11-color tag legend and concept-link guide to the About dialog, and fixes several script-interpreter icon, name-order, and layout issues.

[New]
· New Characters & Character Traits boards: catalogs 2,083 historical characters (including 640 with custom DNA portraits) and 127 character traits on the main `1.15.3` site, plus 2,630 characters and 139 traits on VC; includes viewport-adaptive zero-scrollbar pagination, portrait galleries, compact cards, and bidirectional cross-links with Country, Company, Event, Journal Entry, and Decision pages; Character Traits feature valence tinting, grouped trait-family tiers, and role filters.
· Two-tier navigation & upcoming sub-boards: adds indented submenu and in-board shortcuts for **Character Traits**, **Name Pools**, **Law Amendments**, **Pop Needs**, and the **Wealth Needs Table**, while introducing placeholder sub-boards for **Name Pools** and **Law Amendments** (content coming in future updates).
· Tag color legend & concept-link guide: adds a game-concept link guide and an 11-palette tag legend to the About / Usage dialog so country, culture, ideology, trait, law, and modifier tags can be distinguished at a glance.

[Improvements]
· Overhauled character filter sidebar: uncollapses primary filters, condenses spawn method, character role, and interest group options into compact or icon-only rows with glowing halo active states, replaces the spawn window selector with a custom inclusive start/end year range, arranges DLC filters into two tidy rows, hides empty third card lines, and tunes VC badge sizing.

[Fixes]
· Fixed missing inline SVG icons inside the Paradox script condition interpreter.
· Fixed event-page filter sidebar overlap, reversed Japanese historical character name ordering (such as Hirobumi Ito → Ito Hirobumi), and minor localization collisions.

## 2026-12-02｜Site 1.9.002

This release adds recent-update badges, multi-version filtering, and before/after diff breakdowns to the Companies board across the main site and Victorian Century Database (VC), refines company browsing and filtering, and restores the full Royal Burgundy theme palette across VC alongside icon and localization fixes. Core entity counts are unchanged.

[New]
· Company recent-update badges & multi-version filtering: adds recent-update badges to the Companies board on `1.15.3` and VC, with multi-version filters (`1.15.3`: 39, `1.15.2`: 2, `1.15.0`: 25; empty versions such as `1.15.1` are hidden automatically) and multi-tag display, while filtering out syntax-only script rewrites and AI-only changes (AI willingness, AI construction targets, and AI weight).
· Before/after diff section on company details: adds a "Recent update diff" section at the bottom of updated company pages, showing reverse-chronological natural-language comparisons for primary/extension buildings, prestige goods, prosperity modifiers, ownership categories, required technologies, and scripted conditions with collapsible raw script diffs.

[Improvements]
· Company list & filter refinements: places icon-wall badges below company names with larger typography and increases compact-mode name size; removes outer frames from building and DLC filter icons to match ownership icons; makes Company Type and Prestige Goods filters mutually exclusive.
· Streamlined VC Regions UI: displays "Victorian Century" on a single line in the resource-map header bar and hides redundant "Adjusted in VC" badges on VC state-region rows and headings (state-trait badges remain).

[Fixes]
· Full VC theme palette restoration: fixes the VC entry page falling back to the main site's steel-blue palette and replaces leftover hardcoded blue/green backgrounds across building/goods/achievement detail drawers, the Paradox script interpreter, map overlays and legends, the technology board, pop-needs wealth tables, and filter panels with the Royal Burgundy & Pure Charcoal palette.
· Icons, localization & cache busting: restores 4 missing prestige-good icons including Fiskars Tools, adds missing bilingual entries including `State and Revolution` (`dlc019`) and the cross-strategic-region tooltip, and appends release cache tokens to dynamic data-chunk loads.

## 2026-12-01｜Site 1.9.001

This release updates the default Victoria 3 base-game dataset to **1.15.3** (keeping 6 historical versions from 1.15.2 down to 1.13.9) and rebuilds both **Victorian Century Database (VC)** and **Explorable Real-World Resources Database (ERWR)** against the 1.15.3 baseline.

[Data Update]
· Base-game default switched to `1.15.3` (checksum `c055`): 735 countries, 322 cultures, 782 state regions, 231 companies, 148 laws, 179 technologies, 152 achievements, 103 buildings, 54 goods, 76 prestige goods, 36 treaty articles, 449 journal entries (447 gameplay), 2,407 events (2,379 gameplay), and 62 decisions.
· Victorian Century (VC) and Explorable Real-World Resources (ERWR) are rebuilt on the `1.15.3` baseline with refreshed vanilla diff data; added the `1.15.3` hotfix entry to the News board.

[1.15.3 Highlights]
· Companies (41 companies updated; total remains 231):
  · Building & extension updates (6): Friedrich Krupp replaces Arms Industries with Munition Plants as a main industry (with matching requirements and AI targets); Schneider et Cie changes extensions from Automotive Industries & Shipyards to Electrics Industries & Tooling Workshops; Allatini Mills shifts to Wheat Farms + Food Industries (extensions: Rye Farms + Glassworks); Companhia Geral da Agricultura das Vinhas do Alto Douro shifts to Vineyards + Ports (extensions: Food Industries + Glassworks); Confédération générale des vignerons adds Glassworks; Forges et Chantiers de la Méditerranée adds Ports.
  · New prestige goods (2): Jakub Klein a spol. gains Craft Paper and Oesterreichisch-Alpine Montangesellschaft gains Refined Steel with matching unlock triggers.
  · Ownership, requirements & regions: 9 companies (FAMAE, La Rosada, Fundição Ipanema, Imperial Ethiopian Railway Company, Kaiping Mining, Manufacture d'Armes de Saint-Étienne, Sunhwaguk, Fábrica de Armas de Trubia, Zastava Arms) set to `bureaucrat_owned`; 6 companies update tech prerequisites (e.g. Joint-Stock Companies instead of Central Planning for Argentinian Wine and Sunhwaguk, Open Hearth Process for Ilva, Telephone for Siemens & Halske); 5 companies update `potential` strategic regions; Imperial Ethiopian Railway Company conditions reworked around Oromia and Eritrea; Bombay Burmah Trading Corporation fixes trade privilege treaty checks; 13 companies gain explicit `is_incorporated = yes` checks; Kinkozan Sobei and Mantero Seta fix background illustrations.
· Other Data Changes:
  · Added 2 treaty articles (`establish_protectorate` and `establish_tributary`, 36 total with icons);
  · Updated 25 laws and 7 ideologies; Mass Propaganda gains `country_liberate_without_secession_movement_bool` and Dynamite adds the mountain construction tooltip;
  · Updated 11 state regions (including Canary Islands arable land 7 → 33 and arable resources/homelands) and 6 countries (starting laws/religion for Bhopal, Paraguay, South Australia, etc.);
  · Added 1 event (`french_pretenders.11`; gameplay events 2,378 → 2,379) alongside script adjustments to existing events and journal entries.

## 2026-11-30｜Site 1.9.000

This major release redesigns the home Hero section and unified Features grid across the Victoria 3 Database, Victorian Century Database, and Explorable Real-World Resources Database, while standardizing site titles, public branding, and responsive wrapping. Core dataset counts are unchanged.

[Improvements]
· Unified Features panel & responsive tile grid: replaced the five oversized category cards and separate "Tools" section with a unified "Features" panel containing the 16 reference tiles above the 4 tool cards, using CSS container queries to switch orientation cleanly without mid-word breaks and auto-spanning Bento tiles for legacy versions with non-multiple-of-four module counts.
· Streamlined Hero headers & bottom disclaimer: removed redundant kickers, subtitles, and duplicate guide buttons across all three home Heroes, moved the unofficial Paradox disclaimer out of the Hero into a footer below the Features grid and mod actions, and kept the left home column smoothly scrollable.
· Quotes, icons, and standardized Vic3database branding: standardized site titles across both languages (`Victoria 3 Database`, `Victorian Century Database`, `Explorable Real-World Resources Database`) and unified public-facing branding to `Vic3database`; added the developer quote and enlarged tagless sister cards on the main hub, added the borderless transparent crest icon and warm-gold highlighted quote on Victorian Century Database, updated the Explorable Real-World Resources home page with the full two-paragraph overview plus 2×2 described action cards, and restored locale-aware high-res map download links.

[Fixes]
· Keep Hero strictly on the home view: enforced hiding rules so `#homeWelcome` never lingers above board or tool pages after navigating away from Home.

## 2026-11-30｜Site 1.8.004

This release redesigns the home entry area on both the main site and Victorian Century (VC) into a clean two-tier layout (Tools on top + a unified Reference Tile Wall below), improving above-the-fold density and alignment across screen sizes. Core dataset counts are unchanged.

[Improvements]
· Two-tier home entry wall: removed the five oversized category wrappers and section headers, arranging all 16 reference modules in a clean 4×4 grid in their familiar order (Domestic, Society, Economy, Technology, Game content) without extra category badges.
· Responsive Tools grid: displays the 4 tools in a 2×2 grid on standard desktops (or 2×1 in legacy versions), expands to a single 4-column row on ultrawide displays (≥1680px), and stacks vertically on narrow viewports.
· Container-aware tile wall & no mid-word breaks: uses CSS container queries to switch the tile orientation by available wall width—horizontal icon-left tiles when wide, 4-column vertical centered tiles at medium widths, and a 2-column vertical tile wall on mobile—while disabling mid-word line breaks so English labels never split mid-word.
· Bento wide-tile auto-fill: when the number of available modules is not a multiple of 4 (such as 15 modules in legacy 1.13.9), high-priority entries (such as Regions) automatically span 2 columns to keep every row flush with no orphan cells.

## 2026-11-30｜Site 1.8.003

This release fixes unresolved event-description placeholders and the brief Simplified Chinese flash on the English entry of Explorable Real-World Resources found during the 1.8.002 review, while cleaning up similar localization remnants across versioned data and Victorian Century (VC). Core dataset counts are unchanged.

[Fixes]
· Event descriptions and localization placeholder cleanup: expanded `[Concept(...)]`, `[Glossary(...)]`, formatted concept references such as `$concept_great_powers|q$`, and interest-group variant tokens in both the localization pipeline and frontend dynamic-text fallback, removing raw placeholders from event descriptions (such as `egyptian_crisis_events.2` and `gg_afghanistan.1`) and modifiers and refreshing the affected chunk hashes.
· Eliminating the initial Chinese flash on non-Chinese loads: all three sites now resolve the initial language synchronously before first paint and keep untranslated static Chinese copy hidden until the target UI locale loads—removing the brief flash of Chinese loading text on `?lang=en` pages such as Explorable Real-World Resources—and adding the missing Simplified Chinese label for mobile Law filters.

## 2026-11-30｜Site 1.8.002

This release fixes issues found during the 1.8.001 review across the main site, Victorian Century (VC), and Explorable Real-World Resources—covering the map backdrop and load blocking, cross-site and subpage language switching, navigation during loading, and mobile layouts. The data itself is unchanged.

[Fixes]
· Explorable Real-World Resources map backdrop and loading: aligned the map viewport and canvas backdrop with the dark pine palette so entering the map no longer flashes a large light-parchment area; decoded vector state regions now render and become interactive immediately while the 41.7 MB paper-map texture loads asynchronously in the background.
· Cross-site language sync and subpage switching: opening Explorable Real-World Resources with `?lang=en` from the main site now shows the English home page right away instead of starting in Simplified Chinese; locale data chunks now download concurrently with immediate menu dismissal and loading feedback, fixing cases such as VC's Company Composer where switching to English did not refresh the page promptly.
· Global search during loading: clicking a global search result on the main site or VC while initial or board data is still loading now finishes rendering the target detail page instead of leaving the URL updated on the old view.
· Loading-state visual polish: moved the centered loading pill from the top of the screen to the bottom so it no longer overlaps tabs in the Explorable Real-World Resources Statistics tool; preloaded the developer avatar in the About dialog and updated the region counter in place so opening About early no longer leaves a blank avatar frame.
· Mobile layout and Company board default:
  · The Company board on mobile now defaults to the icon wall, and Compact mode switches from 3 columns to a single column on narrow screens so company names are no longer squished vertically.
  · Fixed mobile layouts where Technology detail was squeezed into a narrow right strip, Ideology filters were crushed and its detail pushed to the bottom, Company detail kept filters visible above it, long region keys crushed state names with extra space above the map, and dynamic tokens overflowed the right edge on the Event list.

## 2026-11-30｜Site 1.8.001

This is a visual overhaul across all three sites: the main site, Victorian Century (VC), and Explorable Real-World Resources now adopt a unified dark colour palette system, along with matching brand crests and browser tab icons for each site. The data itself is unchanged.

[Improvements]
· Unified dark visual system: all three sites share a consistent dark lightness baseline so switching libraries no longer shifts screen brightness abruptly, while top bars and accents distinguish each site:
  · Main site: steel-slate blue top bar with neutral charcoal panels and antique brass-gold accents.
  · Victorian Century (VC): royal burgundy top bar with pure neutral charcoal panels and warm antique-gold accents.
  · Explorable Real-World Resources: switched from the light parchment theme to a dark pine-and-slate topographic palette, with dark-mode contrast updates across maps, lists, pills, and monochrome icons.
· Brand and tab icon refresh: kept the existing crest layout and lettering (full `Vic3 Data Base` mark and compact single-letter `V` favicon) and recoloured each site to match its theme—steel-slate with brass gold for the main site, royal burgundy with antique gold for VC, and deep pine green with warm ivory lettering and a soft sage inner border for Explorable Real-World Resources so tabs are easier to tell apart.

## 2026-11-30｜Site 1.7.006

This release fixes missing Copper Mines in the company industry solver on base game 1.15.2 and in the region resource filters on the Explorable Real-World Resources site, covering the main site, Victorian Century (VC) and the real-world resources site. The data itself is unchanged.

[Fixes]
· Company industry solver: after the main site moved to 1.15.2, Copper Mines were hidden from the building grid because the version check had missed 1.15.2. They now appear again and can be selected to solve company combinations (historical 1.13.11 continues to hide Copper Mines).
· Real-world resources region filters: fixed Copper Mines being hidden in the map filter panel for the same reason, and updated the Copper Mines version check so future 1.15.x and newer versions are not missed again.

## 2026-11-29｜Site 1.7.005

This release fixes a batch of issues found in a site review, covering the main site, Victorian Century (VC) and the Explorable Real-World Resources site. The data itself is unchanged.

[Fixes]
· Global search: typing a query (Chinese or English) on the main site and VC used to show no results, and Enter did nothing. Results now appear as you type (including with a Chinese input method), and Enter opens the highlighted result. After ticking "Detailed search" and waiting for it to load, the search re-runs with what you already typed. Closing the search and switching sections no longer leaves the query behind.
· Page switching: fixed the case where the address had changed and loading had finished but the page stayed on the old view until you clicked again. It was most visible when clicking "Region resource map" on the real-world resources home page, and some switches on the main site and VC were affected too.
· Real-world resources region map: fixed the filter button at the top left not opening the panel (at sizes such as 1280×900 the filter panel used to sit after the 782-row region list). The base map no longer waits for every state-trait icon to download before it appears, so it no longer spins for a long time on entry.
· About dialog: the region count no longer shows 0 (676 land regions).
· English interface: the "Tools" menu in the top bar no longer overlaps the library dropdown on the right; the base-game option there is shortened from "Victoria 3 Base Game 1.15.2" to "Base Game 1.15.2".
· The "Colonization technologies" label on region detail pages no longer wraps onto two lines.

[Improvements]
· Company building composer: company cards show the company name directly instead of only on hover, and the row spacing is tighter.
· Real-world resources site: the top bar and the home page footer now show the site version, so you can check whether the sites are in sync.
· VC home page: the right column gains a "VC Changelog" panel that lists only the site announcements that mention VC, with the external links kept below it.
· Main site Regions page: on wide desktop windows the world map now fills the map area vertically, without a light strip of empty space at the bottom.
· Company and building icons are now decoded asynchronously and have a light backing box, to reduce empty squares while they load.

[Note]
· The blank developer avatar in the main site's About dialog, and the occasionally blank icons in the main site's company list and in the VC region page's headquarters preference, could not be reproduced in our local preview (the image files and paths are fine). This release only adds safeguards: the avatar falls back to a backup path if it fails to load, and icons get a placeholder backing box. Whether this fully resolves it needs to be watched after release.


## 2026-11-28｜Site 1.7.004

This release only corrects inaccurate wording in the previous (1.7.003) announcement. The site itself is unchanged.

[Correction]
· The previous announcement said the region pages "download about 80 MB of data each time, now about 16 MB" and that pages "open faster and use less bandwidth". More precisely:
  · Those two figures are the size of the data after decompression, not what is downloaded over the network; the server compresses these files in transit.
  · The decompressed data fell from about 84 MB to about 20 MB (including about 4 MB of map data, which is unrelated to the slimming), a reduction of about three quarters.
  · Network transfer: measured at about 2.1–2.4 MB after the slimming. It was not measured before; with the same compression it is estimated at about 7 MB, a reduction of about two thirds.
  · What shrank is mainly the data the browser has to download, parse and hold in memory. We did not measure page open time, so the earlier claim that pages "open faster" had no evidence behind it and is withdrawn.
· Page content and the interface are unchanged, and the home page loads the same amount as before.


## 2026-11-28｜Site 1.7.003

This release slims down the data that the Explorable Real-World Resources site loads on its region pages. Content and interface are unchanged; pages simply open faster and use less bandwidth. The main site and Victorian Century are not affected.

[Improvements]
· The region pages of the real-world resources site (resource map, state details, statistics calculator) used to download about 80 MB of data each time, about 58 MB of it country data, while these pages only use a country's name, colour, capital and starting ownership. Only those fields are kept now, and the region pages load about 16 MB.
· Also removed: the "same-culture lists" on cultures, the script source and source paths of companies and technologies, and interest-group and other unrelated entries from the country language packs, none of which these pages use.
· The home page loads the same amount as before.

[Note]
· Visible content is unchanged: the same routes (resource maps, calculator, states, strategic and geographic regions) were compared in both the Chinese and English interface and match the pre-slimming pages character for character.
· The real-world resources site does not offer the country, culture or interest-group boards; if they are ever opened, the removed fields would need to be restored.

## 2026-11-28｜Site 1.7.002

This release supplements and corrects the previous (1.7.001) announcement using the official Victorian Century (VC) Workshop update notes, and also updates the Explorable Real-World Resources site.

[Corrections]
· Names of laws, amendments and companies in the previous announcement now follow the game's official English names: Freedom of Conscience, Total Separation, Wealth Voting, Census Suffrage, Single-Party State, Official Nationality, Imperial Examination and Devout; the amendments are Catholic Emancipation Act 1829 and Dreiklassenwahlrecht; the company is John Brown & Company. The Welsh culture's language is Anglophone (it was previously Brythonic), in the Germanic language group (previously Celtic).
· The modifier previously described as "political-movement radicalism" is officially "Political Movement Activism", and "supply-ship" is officially "Supply Ships". The Devout interest group's bonus is "Devout Political Strength".
· The trait previously called "East European Plains" is officially "East European Plain", and "West European Plains" is officially "Western European Plain"; the region is "Wallonia".

[VC changes (from the official update notes and a mod-file comparison)]
· Official update notes (author Asuna, 27 November):
  · The 100% Orthodox Church power bonus moves from the journal to the Official Nationality law, so Russia's church power no longer collapses after completing the journal.
  · Rheinmetall's steel output is raised to match other companies with steel output modifiers (5% to 10%).
  · More river traits are added in Eastern Europe and Siberia.
  · The October Revolution journal now triggers only after the Russian revolution journal.
  · Fixed the Readmit the Secessionist States journal's completion condition not matching its text and map display.
  · Fixed about 6 bugs, such as being unable to use "Permit Prince Alexander to Visit Western Europe".
  · Egypt's starting state gains a modifier that makes it harder for the Ottomans to reduce its autonomy; the display and button tooltips of the French overseas department journals are improved.
  · Britain's gains from shipbuilding journals are reduced; the German states fare better during the Springtime of Nations; two tooltip bugs are fixed. These three changes cannot be verified item by item in the site data and are recorded from the official notes only.
· Amendments: the Catholic Emancipation Act 1829 gains +10 Acceptance from State Religion; the Dreiklassenwahlrecht's Electoral Confidence Impact changes from -10% to -15%.

[Region data (VC and Explorable Real-World Resources)]
· 82 regions change: trait values are adjusted in 73 regions, and the number of traits changes in 20 of them.
· Resource caps change in 10 regions: Eastern Norway, Wallonia, Bohemia, Tyrol, Saxony, Venetia, Croatia, Kenya, La Paz and Lima.
· Wallonia's sulfur changes from discoverable to a fixed cap of 5; Lima's discoverable Gold Fields entry is removed and its gold cap rises from 3 to 4.
· The Explorable Real-World Resources site was still on its 19 November data and is updated in this release.

[Note]
· The VC comparison is based on the mod files installed on this machine, not a word-for-word copy of the Steam page.

## 2026-11-28｜Site 1.7.001

This release syncs the latest Victorian Century (VC) Workshop content and rebuilds the VC site on the 1.15.2 baseline. The main site and the Explorable Real-World Resources site are unchanged.

[VC changes]
· Wales: the Welsh culture's language changes from Brythonic to English (language group from Celtic to Germanic); the primary-culture language shown on the Wales (WLS) country page follows.
· Regions: trait values change in 75 regions. In 41 regions the East European Plains trait raises infrastructure from 5 to 20, and in 17 regions the West European Plains trait raises it from 20 to 25; some river and forest trait modifiers are added or removed. Resource caps change in 10 regions, and mineral reserves change in 2 (Wallonia, Lima).
· Laws: Official Nationality gains a Devout political-strength bonus; Imperial Examination loses its political-movement radicalism bonus; the Catholic Emancipation Act and Prussian Dreiklassenwahlrecht amendments are adjusted, affecting Freedom of Conscience, Total Separation, Wealth Voting, Census Voting and Single-Party State.
· Companies: John Brown's national ship bonus changes from supply-ship to cruiser construction efficiency; Rheinmetall's steel output bonus rises from 5% to 10%.

[VC journals, events and decisions]
· Journals: 21 have script changes. "Bolshevik Rebellion" now requires the Russian Revolution to have concluded; the Belgium interest journal drops its neutrality modifier; the French Central, North and West Africa province journals are now pinned by default; the Irish famine journals and the Tenpō famine journal now check decrees; the American Civil War reincorporation journal uses VC's own modifier and loyalist threshold; the Egypt and "Peter the Great of Turkey" journals handle the Egyptian khedive modifier; "Victorian Morality" now checks a character template; the weight of the Alexander II Western Europe visit event changes from 50 to 100.
· Decisions: the Ottoman public debt decision now requires the Central Banking technology; the Alexander II visit decision and "A spouse for Her Majesty" now check character templates.
· Events: 4 events change. Three British events, including "Wedding of the Century", now identify Alexander II and Queen Victoria by character template; the age condition of "To My People and the German Nation" changes from 14 to 16.
· Totals are unchanged (895 journals / 3,089 events / 104 decisions).

[Note]
· These differences come from a file-level comparison between the mod files and the previous VC site data; they do not include the update notes on the Steam Workshop page.

## 2026-11-23｜Site 1.7.000

This release adds a standalone News board and tidies the right column of the home page.

[New]
· A new "News" button (megaphone icon) in the top-right corner, on both the main site and Victorian Century: site updates, patch notes, developer diaries and official videos in one place, filterable by category and year, searchable by title, version or number. A red dot appears on the button when there is a new announcement and disappears once you open the News board.
· Site announcements can be read in full inside the News board; addresses look like #/news/site-1.7.000 and can be copied and shared.
· Source links differ by language: the Chinese interface prefers Bilibili posts, the English interface prefers Steam, and the other language is kept as a backup source.

[Improvements]
· The home page "Announcements" and "Game news" panels are merged into one "News" panel with category tabs, showing the latest 8 items and leading to the full News board.
· "Links" is now a row of icons under the News panel instead of occupying the lower left of the home page, so entries that were pushed out of view are visible again; hover for the name. The Chinese interface groups them as Official (Steam, Bilibili, official forum), Wikis (Victoria 3 Wiki) and Community & mods (Tieba, QQ channel, Workshop); the English interface as Official (Steam, Discord, YouTube), Wikis, and Community & mods (Reddit, Workshop, Paradox Mods).
· The News board sidebar has the same grouped list of external links, each with an icon.
· The Victorian Century entry on the home page now uses the mod's thumbnail (the Crystal Palace) at twice the size; the "Data and disclaimer" section of the About dialog now credits the external-link icons and states their ownership.

## 2026-11-23｜Site 1.6.002

This release fixes the missing Parties entry and changes its icon.

[Fixes]
· The "Parties" entry now appears in the top bar's Domestic menu and on the home page (it had been hidden, reachable only by direct URL).

[Improvements]
· The home page "Parties" entry now uses a ballot box icon.

## 2026-11-23｜Site 1.6.001

A follow-up fix after 1.6.000.

[Fixes]
· The Flavor tab of the country detail page now shows "Party flavor names" even when opened directly (it used to appear only after the Parties board had been visited first).

## 2026-11-23｜Site 1.6.000

This release adds the Parties board and rewrites how conditions are displayed.

[New]
· New Parties board (Domestic → Parties): the 12 parties of the vanilla 1.15.2 game (including the Revolutionary Coalition), laid out by party color. Each party page shows country validity, interest-group availability, join weight (base value and weights) and the country flavor names (321 trigger branches in total; branches with the same name share one page).
· The 5 Taikunate-era Japanese party names and Portugal's revolution-month party names are generated by game scripts at runtime; their flavor pages explain the mechanism.
· The Flavor tab of the country detail page now has "Party flavor names", linking straight to the matching party flavor page.
· The Victorian Century (VC) site has the Parties board too, and marks the 4 parties that VC adjusts.
· Game versions 1.15.1 and earlier have no complete party data, so the Parties board is hidden when one of them is selected.

[Improvements]
· Condition text on company, party and other pages now uses the new "condition interpreter" cards: official Simplified Chinese / English terms, entities shown as icon pills, nested "any / all" conditions merged into a clearer hierarchy, and modifiers shown with the game's own icons.
· Unusual constructions (multi-layer diplomatic pacts, several buildings in the same region, trait and level thresholds, etc.) are condensed into one natural sentence, and missing translations for acceptance levels and diplomatic-relation thresholds were filled in.
· The company "Visible condition" label is now "Attainable condition."

## 2026-11-21｜Site 1.5.003

A follow-up fix after 1.5.002.

[Fixes]
· After jumping from a global search result, switching to another section no longer leaves a "Global: …" filter hint behind.
· The news category labels on the English home page (Patch Notes, Developer Diaries) are now in English.

[Improvements]
· Clicking the magnifier in the top bar now opens the search dialog at once and searches immediately (it used to wait over ten seconds for all site data to load); raw script data is only loaded on demand when "Detailed search" is checked.
· While large data loads for the first time (for example clicking "Region resource map" on the real-world resources site, or while the map base image downloads), a "Loading data, please wait…" hint is shown at the top of the page so it no longer looks stuck.
· The back arrow on the real-world resources state detail page now renders at full opacity.

## 2026-11-21｜Site 1.5.002

This is a bug-fix update covering the main site, Victorian Century and the Explorable Real-World Resources site.

[Fixes]
· State resource statistics (VC and the real-world resources site): mineral amounts now count "discovered + undiscovered" and match the region list; each resource row now shows its name.
· The state detail page works again at window sizes such as 1280×900 and 1024×768; the Achievements page and the company solver no longer leave half a screen of blank space at the top.
· On those window sizes the home page no longer has the left column covering the announcements or the links covering cards; the filter and list collapse buttons on the real-world resources region page work again.
· Global search: after entering a keyword, press Enter once more to open the highlighted result; clicking a result now closes the dialog before navigating.
· The "?" separators in culture list subtitles are fixed; the About dialog shows the real numbers of countries, states, cultures, companies and ideologies.
· Search text no longer carries over when switching sections; the "Search" button no longer breaks into two lines on narrow screens; the company page filter sections are always open.
· The vanilla site no longer shows the Victorian Century source filter; test entries were removed from VC journals.
· Opening #/search now returns to the home page and opens the search dialog.

[New and improved]
· The VC Events page has a new "VC added / VC adjusted" filter and badges, and the narrow-screen country and culture filters gain a "VC changes" category.
· Hidden in-game events (no title or description, background effects only) now carry a "Hidden event" marker with an explanation.
· A thin progress bar shows while large data loads for the first time; the map shows a loading indicator while its base image downloads.
· Home page announcements are now shown in English in the English interface; home page links are translated.
· The incorporation calculator title is now consistent, and on narrow screens "Start" switches to the map; the "Start statistics" button on the real-world resources site is easier to read.

## 2026-11-20｜Site 1.5.001

This update brings the site to Victoria 3 1.15.2, syncs the latest Victorian Century and Explorable Real-World Resources content, and restores a batch of features and display fixes that were missing from the live site.

[Game versions]
· Vanilla data is now on 1.15.2 (the default version); 1.15.1, 1.15.0 and the 1.13 history versions are still available.
· Victorian Century and the real-world resources site now follow the latest Steam Workshop versions and are rebuilt on the 1.15.2 baseline.
· The game news list now includes the 1.15.2 hotfix.

[Fixes]
· The "Conditions" explanation in company details is back.
· The English interface no longer shows raw keys such as building_xxx; missing English event text has been filled in; $xxx$ markers in event text are now expanded.
· Four ideology icons (Communist, Socialist, Authoritarian, Communist Leader) now match the game.

[New and improved]
· The resource map (main site and VC) has a new "Export HD map" button, plus resource amount and MAPI colour legends.
· Companies page: filters can be collapsed, new "Holding category" and "Founding restriction" filters, and three display modes (image wall / compact / detailed).
· The Laws page gets a filter bar on narrow screens; the Technology page gets era columns and zoom button styling.
· Map pages get a "Fullscreen" button on wide screens; the "Back to top" button only appears after scrolling down; the top bar no longer wraps onto two lines at laptop widths; on windows up to 1000px wide (including phones) the top-left logo becomes a small "V" icon.
· The 11-05 and 11-13 announcements have been restored on the home page.

## 2026-11-13｜Updated to 1.15.1

The vanilla site data has been rebuilt for Victoria 3 1.15.1, and Victorian Century has been rebuilt from the latest installed Workshop content. Map, country, culture, company, economy, law, technology, journal, event and decision data were all regenerated; vanilla 1.15.0 and the 1.13 history versions are still available.

## 2026-11-05｜Updated to 1.15.0

Vanilla data has been updated to 1.15.0, adding copper, copper mines, Cossack regiments and more, with the new map, company, law, production method and achievement data synced. Journal details now support the new result branches. The company solver and combiner have been adapted to the new data, and the 1.13 history versions are still available.

Victorian Century stays on its current version for this update.

## 2026-10-17｜Update

Synced the update to match the VC resource changes.

## 2026-09-21｜Update

Added the state resources and population statistics tool. For selected states it shows starting population, arable land, farming buildings, resource caps and discoverable resources. Country details gain a Resources tab showing the resources and population of that country's starting territory.

## 2026-09-16｜Update

Rebuilt the Technology section.

## 2026-09-02｜Update

Rebuilt the country detail page, adding starting technology, laws, diplomacy, interest groups, and journal, event and decision information. Law amendments support jumping to them and effect tooltips, and potential flavor shows only what applies to the current country.

## 2026-08-29｜Update

Added the Religion section and reworked the related content.

## 2026-08-28｜Update

Added the incorporation time calculator: pick cultures freely and calculate how long incorporation takes, with support for the changes to cultural homelands.

## 2026-08-19｜Update

Updated to 1.13.11 and synced Victorian Century; added the company solver and company combiner tools.

## 2026-08-17｜Update notice

Updated to 1.13.10; added the Journal, Event and Decision sections, improved global search, and added population-need information to the Goods section.

## 2026-08-10｜Update

Added the Interest Groups section, improved the section structure, and fixed several global search problems.
