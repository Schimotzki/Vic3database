# Vic3 Data Base（vic3database.org）2.x 升级计划文档

> **文档用途**：供 Antigravity 接手 `<repo_root>` 进行 2.x 架构重构与功能迭代的执行蓝图。
>
> **编制日期**：2026-12-22（2026-12-23 补充 Vic3 官方全 11 语多语言规划）
>
> **当前基线**：Base Game `1.15.3`｜五站生态（主站 `/`、VC `/vc/`、ERWR `/explorable-real-world-resources/`、RA `/ra/`、TR-RR Compat `/tr-rr-compat/`）｜本地 `main` 已完成 `site-1.16.004` 筹备（`763e0049`）与产值计算器/产业链规划器补强（`fa479ba8`），尚未作为最终 1.x 基线发布。

## 一、2.x 核心定位与升级目标

1.x 阶段已经把「数据全、脚本解析准、五子站同步、五大实用工具」的底子打牢。进入 **2.x**，升级重点不再是零散堆板块，而是完成两件事：

1. **产品层**：从「静态百科查询站 + 几个独立工具」升级为「数据互通的局内规划工作台」——查完数据能直接带入计算，海陆军配编能直接喂给产业链配平，中后期还能拖入本地 `.v3` 存档直接做局内参谋。

2. **工程层**：从「5 份手写 `index.html` + 35\~50 个同步 `<script>` 瀑布流 + 全局 `state` 与 `innerHTML` 整块重绘」升级为「单一外壳 + 声明式站点清单 + Vite/ESM 按需加载 + 统一领域数据层 + 纯 CSS Token 主题体系」，压低维护成本，方便后续接入历史公司 Mod（RWC）等新子站。

## 二、既有代码盘点：复用、重构与兼容性红线

### 1. 模块处置分类

| 处置策略 | 涉及模块 / 文件 | 说明 | 
| ----- | ----- | ----- | 
| **直接复用（包一层 ESM 导出）** | `company-solver-core.js`、`company-composer-core.js`、`economy-calc.js`、`pops-calc.js`、`country-start-name.js` | 纯算法与领域计算内核，弱依赖或不依赖 DOM，逻辑成熟，直接复用。 | 
| **直接复用（扩充配置）** | `router.js`、`app/site-manifest.js` | 干净路径与旧 `#/` 兼容稳健；2.x 将写死的 `/zh|en/` 改为读取统一 11 语清单，清单模式补全 `eventChunk`、地图热力分档等字段。 | 
| **直接复用（改为懒加载）** | `paradox-script-interpreter.js`（11,946 行 / 646 KB）、`paradox-script-localization.js`（2.46 MB）、`paradox-script-modifier-icons.js`（255 KB） | 1.15 已做到零回退覆盖，**切勿重写规则引擎**；2.x 将 `paradox-script-localization.js` 按语种拆分为独立懒加载 JSON（`pdx-loc.<lang>.json`），解释器本体按需 `import()` 移出首屏主包。 | 
| **必须重构** | `<script>` 加载管线 & `VIC3_DATA_CHUNK` 全局单槽位加载器（`app/data.js`、`app/i18n.js`） | 改为 Vite/ESM + 并行 `fetch` JSON/模块分片，根除并发踩踏与 `RA` `preloadAllChunks` 首屏 12 分片串行阻塞。 | 
| **必须重构** | 散落 5 处的资源储量/零值计算、730 行内联 Diff 脚本、`vc_change_kind` 借壳字段 | 收拢为统一 `RegionResourceEngine` 与通用 `mod_change` 数据契约，清理核心层 110+ 处子站特判。 | 
| **必须重构** | 巨型模块（`runtime.js`、`ui.js` 5,312 行、`boards.js` 4,625 行、`map.js` 4,562 行、`components.js` 3,862 行） | 拆分 160+ 字段上帝对象 `state` 为全局态 + 板块独立态；将 `map.js` 拆为底层像素引擎与上层业务图层。 | 
| **必须重构** | `shell.css`（200 处 `body[data-*]`）、`vc-theme.css`、`erwr-theme.css`、`trrr-theme.css` | 拔除资源子站对旧版 `vc-theme.css` 的寄生引用，合并 99.6% 重复的 1,390 行主题文件（清退 162 处 `!important`），收敛为语义 Token + `< 100` 行薄皮肤。 | 

### 2. 迁移前必须守住的 4 条兼容性红线

1. **URL 与工具分享链接零破坏**：必须保留三套既有链接的兼容——主站/子站干净路径（`/zh/vc/company/...`）、旧版 Hash 链接（`/?lang=en#/state-region/...`）以及所有工具的 Query 分享参数键名（`company-solver`、`company-composer`、`culture/incorporation`、`region/statistics`、`building/output`、`building/planner`）。

2. **自底向上拆 ESM，避免循环依赖**：当前 35+ 个脚本共享全局词法作用域，直接逐文件加 `import/export` 必爆循环依赖死锁。必须先抽离只读 `Store` 与纯工具层，再逐层向上迁。

3. **历史版本快照兼容（Legacy Chunk Adapter）**：主站 `versions.js` 挂着 `1.13.9`–`1.15.3` 共 7 个历史版本快照，分片仍为 `window.VIC3_DATA_CHUNK = ...` 且存在 `events`/`contentEvents`、`historicalCharacters`/`characters` 历史结构差异。若不重跑旧版导出器，2.x 数据层必须保留沙盒化 Legacy Adapter。

4. **本地开发与移动端内存边界**：切 ESM + `fetch` 后不再支持浏览器直接 `file://` 打开，本地预览统一走静态 Dev Server；`map.js` 解码 `4096×1808` 像素缓冲（约 740 万像素）在移动端 Safari 内存吃紧，叠加多图层和 Delta 缓存时必须复用 `Uint16Array` 等 `TypedArray`，防止 OOM 闪退。

## 三、启动前收尾：1.x 遗留隐患清零清单（Phase 0）

在正式切出 `2.x` 分支（或 2.x 首个 Milestone）前，优先把审计与实测中已定位的高性价比 Bug 清零，避免带病重构：

* **多版本语言缓存污染**（`app/data.js`、`app/i18n.js`）：`loadVersion` 切版本时同步清空 `localeRuntime.loadedChunks` 与 `localeRuntime.dataMessages`（或缓存键增加 `${loadedDataVersion}:` 前缀）。

* **地域统计按持有国口径漏算**（`app/state-statistics.js` L173–178）：`ownerSummary.discoverableResources` 补齐 `discovered_amount` 累加，与全局统计对齐。

* **子站跨文件裸调保护 & 元数据修正**：给 `app/boards.js` 中的 `clamp()`（L1856）和 `popGlobalSearchEntries()`（L4422）加安全兜底；修正 `tr-rr-compat/data-index.js` 中残留的 `Explorable Real-World Resources` 与 `3459869359` 元数据。

* **跨板块筛选状态泄漏**（`app/ui.js` `changeBoard`）：切换顶层板块时清理共享的 `strategicRegions`、`resourceFilters`、`victorianCenturyChangeKinds`（保留带参跳转地图场景）。

* **资源子站内联 Diff 监听错位**：`ERWR` / `TR-RR Compat` 现有内联 `startDiffObserver` 监听目标从 `.results` 修正为 `#detail`（2.x 中再彻底用数据层替换）。

* **发布脚本修复**（`scripts/prepare_release.mjs`）：修复覆盖 88 个 ERWR 独立 `erwr.*` 语言键的问题，并补齐 `tr-rr-compat/` 同步。

* **VC 补给船导出负数 Bug**（`vc/data-military.js`）：修复 `ship_type_supply_ship` 把 VC Mod 的 `INJECT:` 增量扣减直接覆盖成负数耗材（谷物 `-0.75`、硬木/布匹 `-105`）的导出累加逻辑。

* **产业链规划器 Beta 实测遗留项复核**：逐项确认 `1.16.004` / `fa479ba8` 后是否仍存在以下未合入项——空余耕地自给农田挤占未写入列昂惕夫矩阵、VC 56 家公司繁荣 `goods_output_*_mult` 未接入、时代 1 误选鲱鱼粉/鱼罐头/剥削劳工、上游目录未校验建筑本体解锁时代、单项补足未计存量规模经济增量、财政支出混入产业利润、威望排名 `> 150` URL 截断、英文漏翻 key（`ui.cancel` 等）。

## 四、2.x 分阶段实施路线图

### Milestone 1：工程底座重构与数据层收口（架构基建）

**目标**：建立可持续扩展的 2.x 工程框架，将子站首屏 JS 体积压降 **80% 以上**，彻底消除五站代码复制与 CSS 覆盖泥潭。

1. **Vite + ESM 单壳多站构建管线**

   * 将 5 份独立 `index.html` 合并为同一套模板，根据 `site-manifest` 在构建期或路由级动态 `import()` 加载对应板块代码与分片。

   * 将 **3.36 MB** 的 Paradox 脚本解释器三件套移出首屏主包，仅在展开脚本解读/触发条件时按需加载。

   * 废除全局单槽位 `window.VIC3_DATA_CHUNK` 串行加载，改为静态 JSON / ESM `fetch` 并发加载，并为 `1.13.9`–`1.15.x` 保留 Legacy Chunk Adapter；取消 `RA` 站 `preloadAllChunks: true` 的全量阻塞行为。

2. **统一领域模型：`RegionResourceEngine` + `mod_change`**

   * 抽离纯数据层 `RegionResourceEngine`，统一封装单州 `capped`、`discovered`、`undiscovered`、`totalPotential`、`arable` 及 `> 0` 零值判定，让交互地图、列表筛选、州统计器、产业链规划器全部调用同一接口。

   * 彻底废除 `ERWR` / `TR-RR Compat` 里的 730 行内联 `MutationObserver` DOM 补丁脚本，改为数据层直接读取 `baseline (vanilla)` 与 `current (mod)`，原生输出 `{ current, baseline, delta, status }`。

   * 导出器与前端统一将 `vc_change_kind` / `vc_change`（含 RA 借壳用法）重构为 Mod 无关的 `mod_change: { source, kind, fields, baseline }`；清理核心层 110+ 处 `standaloneSiteConfig` / `resourcesOnlySite` / `charactersOnlySite` 硬编码特判，全部收口到 `site-manifest` 声明式能力字段。

3. **板块级状态隔离 + 纯 CSS Token 皮肤**

   * 将 `runtime.js` 拆分为 `globalState`（语言、游戏版本、全局搜索、当前导入存档）+ 按板块挂载的 `boardState[view]`，并建立与 URL Query 的双向同步。

   * 基于根目录 `DESIGN.md`、`docs/DESIGN_LANGUAGE.md` 和 `theme-palette.css` 重构样式层：删掉 `ERWR`/`Compat` 对旧 `vc-theme.css` 的引用与 1,390 行克隆样式，五站各自只保留一份 `< 100` 行的语义变量覆写文件；清退 `shell.css` 里的 `body[data-*]` 跨层显隐耦合。

4. **多语言底座升级：扩展至 Vic3 官方全 11 语**

   * **覆盖范围**：在现有简中（`zh-Hans`）与英语（`en`）基础上，补齐 Vic3 官方其余 9 种语言——日语（`ja`）、韩语（`ko`）、俄语（`ru`）、德语（`de`）、法语（`fr`）、西班牙语（`es`）、波兰语（`pl`）、巴西葡萄牙语（`pt-BR`）、土耳其语（`tr`）；均无 RTL 排版需求。其余非官方语种暂不做，等社区提出需求后再按同一机制扩展。

   * **三层分步落地策略**：

     * **游戏与 Mod 实体数据（全自动导出）**：导出脚本统一提取游戏 `localization/<lang>/` 全 11 语；VC、ERWR、RA、TR-RR 等 Mod 仅导出其已提供的语种，缺漏键走既有「当前语言 → 英语 → 内部 Key」回退链，不做强行机翻。`1.13.9`–`1.15.x` 历史快照保持中英双语（其他语种查旧版时自动回退英文），全 11 语自 2.x 基线游戏版本起覆盖。

     * **网站 UI 文案（`locales/ui.<lang>.js`）**：对照 Vic3 官方各语种术语表由 AI 批量翻译并校验；为俄语/波兰语补齐 `Intl.PluralRules` 对应的 `one / few / many / other` 复数键；顶栏与按钮排版兼容德/俄/波等长词语言（比中英文长 30%–50%）的换行与自适应。

     * **Paradox 脚本解读器（两步走，控制维护成本）**：

       * **Phase A（2.x 首发）**：将 `paradox-script-localization.js` 按语种拆分为按需加载的 `pdx-loc.<lang>.json`（每语约 1.2 MB），确保脚本解读中的所有实体名、修正项与官方 Tooltip 以目标语言渲染，外层逻辑连接句式暂沿用英文框架。

       * **Phase B（后续按需补齐）**：将 `scripts/pdx-interpreter/` 内 181 处 `pdxIsZh()` 二元判断抽离为独立句式模板字典 `pdx-templates.<lang>.json`，按后台统计的语种热度（如日/俄/德/韩优先）逐步补齐。

   * **Milestone 1 同步预留的 4 项工程口子**：

     * **配置驱动路由与 SEO**：`router.js` 废除硬编码 `zh|en`，改为读取统一 11 语清单（路由前缀 `zh`/`en`/`ja`/`ko`/`ru`/`de`/`fr`/`es`/`pl`/`pt-br`/`tr`），同步更新 Nginx `Accept-Language` 302 跳转与 sitemap `hreflang`。

     * **按需初始化语言包**：重构 `i18n.js` 的 `initializeLocale()`，取消无条件预拉 `zh-Hans`，改为仅拉取「当前语种 + `en` 兜底」；`selectInitialLocale()` 按 `navigator.languages` 自动匹配全 11 语。

     * **全局搜索索引按语种拆包**：改为按需加载「当前语种 + 英文 + 内部 Key」索引（`zh-Hans` 继续保留 `pinyin-pro` 拼音检索），避免 11 语合包膨胀。

     * **语言切换器 UI**：由双语按钮升级为展示各语言原名（简体中文 / English / 日本語 / 한국어 / Русский / Deutsch 等）的紧凑下拉菜单。

### Milestone 2：军事板块二期 & 全站工具链互通

**目标**：补齐社区呼声最高的 1.15 海陆军配编与战斗黑盒工具，并把全站 7 个工具串成真正互通的工作流。

1. **军事板块二期（按社区实战痛点重排优先级）**

   * **Sprint 0（数据与计算引擎）**：修复 VC `ship_type_supply_ship` `INJECT:` 累加；抽离纯计算模块 `app/military-calc.js`；从游戏脚本补充导出 `militaryDefines`、将领命令、海军任务、作战条件（Battle Conditions）权重表、省份地形战场宽度乘数与攻防修正、海陆经验等级参数。

   * **Sprint 1（海陆配编双计算器 + 军工账单联动）**：

     * **舰队配船与屏卫/后勤计算器（`/military/navy/composer`）**：单舰改装页一键「加入配船器」、按时代套用中档/顶配改装、URL 分享；实时测算总屏卫覆盖比（防鱼雷艇穿透集火预警）、侦察 vs 潜艇暴露度、木桶移速、总封锁强度、海军部水手池与跨海运力（区分普通营与海军陆战队），并内置 **1.15 寒冷海域（补给船消耗 +50%）开关** 与 95% 补给红线校验。

     * **陆军编制与动员军需计算器（`/military/army/composer`）**：常备/征召配比 + 18 项动员令实时体检（步炮骑 50% 步兵组织度红线、登陆惩罚、中途开关动员令组织度/士气惩罚）；支持名贵商品占比与 5 档经验等级调节；展示 **1.15 修正后的击杀率 vs 康复率死伤比与受扶养人口折算**；对比和平/战时军费，底部提供「一键送入产业链规划器配平军工产能」。

   * **Sprint 2（战斗黑盒拆解 + 地图地形联动 + 通用页重写）**：

     * 在 `/military/army` 和 `/military/navy` 新增「命令与战况」子页：选地形 + 将领命令 + 将领特质，实时计算各作战条件抽卡百分比概率；整理 1.15 海军五大任务属性依赖与海峡海防工事规则。

     * 陆战页置顶**战场宽度迷你速算器**（覆盖基础宽度 $\lceil (5 + 0.5 \times \text{基建}) \times \text{地形乘数} \rceil$、前线分散与人数优势最高 3 倍超宽上限）；在 `app/map.js` 现有 10 种陆地地形图层的 Tooltip 中挂载战斗宽度乘数与专属战况池。

     * 重写 `/military/general`：先落地「军工公司与名贵商品」「海陆 5 档经验等级与换装稀释规则」「军事指挥官特质与军衔速查」；1836 兵力榜、军事条约拆出放中期，旗帜图鉴与舰名库延后。

2. **全站工具双向工作流打通**

   * **国家页** → 一键带入「公司求解器」「整合时间计算器」。

   * **公司求解器** → 配完公司一键带入「产业链规划器」自动挂载吞吐与繁荣加成。

   * **交互地图 / 地域统计** → 选定核心州一键作为绑定州导入「产业链规划器」。

   * **产值计算器 ↔ 产业链规划器** → 双向互传（含单厂产出、全局产出、自定义规模经济上限）。

   * **产业链规划器** → 算出职业缺口后，一键带目标州与职业跳入「资质计算器」验算招工压力。

   * **跨资料库切换保留路由**：主站与 `/vc/` 互切时保留当前工具路径与 Query 参数，不再重置回首页。

### Milestone 3：交互地图深化、产业链规划器转正 & Diff 对比体系

**目标**：让现有三大核心能力从「能查能算」进化到「多维对比与中后期模拟」。

1. **交互地图升级为多维筛选画布**

   * 底层拆分 `map.js` 为 Canvas/`Uint16Array` 渲染引擎 + 业务图层插件。

   * **多条件交集筛选（AND）**：修正当前写死 OR（并集）及强行劫持排序下拉框的问题，支持同时筛选如「煤 + 铁 + 河流特质」并允许用户自由切换排序方式。

   * **地图多选/框选汇总**：在地图上直接点选或框选多个州，侧栏实时汇总人口、可耕地、各资源储量总账，支持一键导入产业链规划器。

   * **Mod vs 原版储量 Delta 图层**：在 `ERWR`、`TR-RR Compat` 子站一键切出相对原版的资源增减热力图。

2. **产业链规划器（Beta → 2.0 正式版）**

   * **市场价格波动模拟**：引入缺口/过剩导致的供需价格偏离模型，联动重算上下游周利润与人均产值。

   * **人群需求（Pop Needs）闭环**：接入既有财富等级需求表，测算规划出的工人与资本家群体自身能消化多少内需、拉动多少轻工业。

   * **本地方案夹与双方案并排对比**：基于 `localStorage` 保存/管理多套「开局蓝图」（整合目标州 + 公司槽位 + 核心产业链），支持方案 A/B 并排差值对比（如高自动化 vs 保就业）并导出分享链接。

3. **版本变更对比页（Patch Diff）与全站反向索引**

   * 新增专门的版本对比视图（如 `1.15.3` vs `1.16.x`，或 VC/Mod 相对原版），并排高亮建筑数值、法律条文、公司条件、事件权重的增删改。

   * 补齐高频反向索引：商品页列出所有生产/消耗该商品的建筑与 PM；科技页挂出关联日志、决议与公司条件；修饰符可反查全部来源（法律、科技、公司、州特质、人物特质）。

4. **特殊文本 / 本地化词条查询（如 `ethno_nationalist_leaders.tt`）**

   * **检索入口**：支持在全局搜索（`Ctrl+K`）及独立查询页按本地化键名（精确/前缀/模糊搜索，如 `*.tt`、`*_tt`、`custom_loc`、游戏概念、事件/日志/触发器/效果提示词条）直查内容，也支持按译文关键词反查对应的本地化 Key。

   * **展示内容**：同时提供「清洗后的可读文本」与「原始本地化原文」（保留 `$macro$`、`[Concept(...)]`、`[SCOPE...]`、颜色/图标等 P 社格式标记），并支持**多语言并排对照**（联动 2.x 全 11 语，可切换对比原版与 Mod 覆写差异）。

   * **来源与引用反查**：标明该词条所属 `.yml` 文件与来源库（原版 / VC 等 Mod），并结合反向索引列出引用到该 Key 的事件、日志、决议或脚本片段；数据层复用 2.x 按语种拆分的懒加载本地化分片（不进首屏主包）。

### Milestone 4：纯前端 `.v3` 存档解析与局内参谋模式

**目标**：零服务器上传、纯浏览器本地解析 `.v3` 存档，把当前局的疆域、法律、科技、公司和真实市场价灌进全站工具。

1. **三层纯前端架构**

   * **解析层（Web Worker + 流式跳过）**：拖入 `.v3` 后在后台线程识别文件头（`text` / `zip_text_all` / `zip_binary_all`），用 `fflate` 解压 `meta` 与 `gamestate`。遇到占体积 70%+ 的 `pops`、`characters`、`history`、`battle_manager` 直接按大括号层级跳过，仅提取 `country_manager`、`states`、`market_manager`、`technology`、`laws`、`companies`（及军事配编器所需的编队块），确保 80–200MB 中后期存档 1–2 秒内出结果。

   * **中间层（标准局内快照 Snapshot）**：将原始存档清洗为几十 KB 的统一 JSON 快照存入 `sessionStorage` / `IndexedDB`（含数字 ID → 脚本 key 映射、未知 Mod 条目宽松跳过并输出导入报告）。顶部导航栏常驻存档状态条（显示国家、日期、一键切换查看其他 AI 国家、一键清除；若检测到档内启用了 VC 或 ERWR，提示一键跳转对应子站导入）。

   * **接入层（工具预设源）**：为公司求解器、产业链规划器、资质计算器、海陆配编器增加「数据来源：当前存档」模式，自动代入已占州、剩余耕地、已建建筑、已解锁科技/PM、当前法律、已有公司与真实市场物价。

2. **分两期落地以控风险**

   * **Phase 1（MVP）**：纯 JS 流式解析 `text` / `zip_text_all` 存档，附简明改文本存档指引，优先跑通「拖入 → 快照 → 灌入工具」全链路。

   * **Phase 2（零门槛支持默认二进制档）**：解析内核切换为 Rust + `jomini` 编译的 WASM，配合每大版本用同日「二进制 + 文本」双档脚本 Diff 提取的最小可用核心 Token 映射表，实现默认压缩存档零配置直读。

### Milestone 5：界面体验升级 & 轻量自建运营统计

1. **界面与交互升级（严格遵守 `DESIGN.md` & `docs/DESIGN_LANGUAGE.md`）**

   * **顶栏减负**：合并现有「7 大分类菜单 + 下方平铺 20 个板块按钮」的两层重复导航，释放首屏高度。

   * **首页转工作台**：将「全局搜索（`Ctrl+K`）+ 常用工具快捷入口 + 最近更新」置顶，五站介绍收紧为紧凑切换卡。

   * **详情页三层视觉层级**：上半区 0.5 秒扫读核心摘要与关键数值，下半区默认折叠完整触发脚本、AI 权重、旗帜/立绘画廊等考据信息。

   * **全站 P 社风格嵌套悬停浮窗（Nested Tooltip）**：扩展现有 `tag-tooltip-definitions`，让正文与脚本胶囊里的科技、法律、商品、建筑、特质均支持悬停预览，减少来回跳转。

   * **工具页与视觉红线**（必须写入 Antigravity 验收清单）：

     * 工具选项/调参区**禁止出现跳转链接（`<a>`）**，防止调 PM 或参数时误跳百科页；

     * 桌面端计算器右侧结果区 `sticky` 吸顶，滑块拖动走局部 DOM 更新不重绘控件；窄屏自动堆叠并提供快捷跳转结果按钮；

     * 保持克制实底与高对比度，禁止半透明叠字、禁止亮底白字硬加黑描边、禁止重毛玻璃与悬停缩放抖动、禁用 emoji（统一用游戏美术资产与 `site/assets/lucide/icons/` SVG）、英文标题禁用 `overflow-wrap: anywhere`（统一 `break-word`）、数值列启用 `tabular-nums`。

2. **自有服务器轻量统计（隐私友好、防广告拦截）**

   * **只记聚合功能事件，不碰个人隐私、无 Cookie 横幅**；高频操作（搜索打字、滑块拖动、地图拖拽）必须防抖或只在确认/停顿节点上报。

   * **核心埋点**：5 站访问与 11 语种分布占比（兼作脚本解读器 Phase B 语种翻译优先级依据）、各看板切换次数、各工具「打开 vs 真正点击计算/生成分享链接」转化、全局搜索词与**无结果搜索词 TOP 榜**、地图各图层切换分布。

   * **技术选型（二选一，部署前确认）**：

     * **方案 A（省事）**：自有服务器 Docker 部署开源 **Umami**，Nginx/Caddy 反代到主站普通路径（如 `/v/s.js` 与 `/v/api/send`，避开 `analytics`/`track` 等易被 uBlock 拦截的关键词），适合服务器内存 `>= 2G`。

     * **方案 B（极简定制）**：几十行 Node/FastAPI + 本地 **SQLite（WAL 模式）** 接收 `navigator.sendBeacon()` 上报，Nginx Basic Auth 保护极简报表页，内存占用十余 MB，最便于做“无结果搜索词 TOP 20”等 Vicdata 定制查询。

## 五、交接给 Antigravity 的执行约束与待拍板项

### 给 Antigravity 的工程纪律

1. **动工前必读仓库规范**：根目录 `DESIGN.md`、`docs/DESIGN_LANGUAGE.md`、`AGENTS.md` 以及 `site/styles/theme-palette.css` 为样式与交互唯一真理源，任何新页面/重构页必须严格对齐 `--vic-*`、`--text-*`、`--card-radius: 8px`、5px 11 色语义胶囊与 Lucide 图标体系。

2. **数据与文案边界**：同步共享代码到 5 个子站时，严禁覆盖 `ERWR`、`RA`、`TR-RR Compat` 各自的独立语言包；所有新增 UI 文案须同步补齐 `zh-Hans` 与 `en` 基线并纳入全 11 语同步/回退校验，避免中文 fallback 漏到其他语种界面。

3. **每阶段必跑验证**：

   * 静态与契约检查：`node --check`、`scripts/check_industry_planner_core.mjs`、`scripts/check_economy_board_contract.mjs`、`scripts/check_two_level_navigation.mjs`、`check_announcements`（以及 2.x 新增的单元测试与 11 语回退校验）；

   * 双端真机/无头浏览器实测：至少覆盖桌面端（`1440×1000`）与移动端（`390×844`）的中英文及长词代表语种（如 `de` 或 `ru`）场景，核查零控制台报错、零断图、零横向溢出、工具选项区 0 跳转链接、URL 分享链接回放完全一致。

### 开工前需人工拍板的 4 个决策点

1. **1.x 封版节点**：是否先把当前本地 `main`（`763e0049` + `fa479ba8`）推送并发布为 `site-1.16.004` 线上稳定基线，再单开 `2.x` 开发分支？

2. **2.x 前端技术栈取舍**：Vite + 原生 TypeScript/ESM（零重框架、迁移平滑、与现有 `*-calc.js` 契合度最高），还是引入轻量组件框架（如 Preact / Svelte / Solid）来承接后续复杂交互（地图画布、存档状态条、嵌套浮窗）？

3. **后台统计路径**：自有服务器走 **Docker 自建 Umami（同域反代）** 还是 **轻量接口 + SQLite**？（取决于服务器当前内存余量与是否已跑 Docker）

4. **`.v3` 存档解析节奏**：按路线图先上 **Phase 1 纯文本/压缩文本 MVP** 快速验证，还是直接立项 **Phase 2 Rust/WASM 默认二进制档**？
