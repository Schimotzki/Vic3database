# 架构说明：声明式 Site Manifest、History API 路由与静态 SEO 元信息注入

本文档记录 `Victoria3_DB`（`vic3database.org`）四站统一架构底座的设计、接入规范、运维方式及本地冷备份回滚方案。

## 1. 架构总览

四个站点共享完全一致的前端逻辑核心（`site/app/*.js`，唯一例外为 ERWR 触发器渲染插件 `site/explorable-real-world-resources/app/trigger-renderer.js`），差异完全由各自根目录下的声明式清单 `site-manifest.js` 驱动，彻底移除历史上的字符串源码补丁（如已废除的 `patchRaAppScripts`、`patchRaLocales`）。

| 站点 | 目录 | `id` | `slug` | `basePath` | `home.mode` | 可点击详情实体 |
| --- | --- | --- | --- | --- | --- | --- |
| 主站 (Vanilla) | `site/` | `vic3` | `""` | `/` | `standard` | `*`（全量） |
| 维多利亚世纪 (VC) | `site/vc/` | `victorian-century` | `vc` | `/vc/` | `standard` | `*`（全量） |
| RA 人物站 (RA) | `site/ra/` | `realism-ai` | `ra` | `/ra/` | `characters` | `character`, `characterTrait`（其余自动降级为筛选/徽章） |
| 真实资源站 (ERWR) | `site/explorable-real-world-resources/` | `real-world-resources` | `explorable-real-world-resources` | `/explorable-real-world-resources/` | `resources` | `region`, `stateRegion`, `strategicRegion`, `geographicRegion`, `stateTrait` |

## 2. 声明式站点能力清单（Site Manifest）

* 公共规范化运行时：`site/app/site-manifest.js`，向外暴露：
  * `getSiteManifest()`：合并 `window.VICDATA_SITE_MANIFEST`（优先）与兼容对象 `window.VICTORIAN_CENTURY_SITE_CONFIG`。
  * `siteViewAvailable(view)` / `siteRouteAvailable(routeKey)`：控制板块入口、工具页与 `applyHash()` 拦截，停用板块不会出现可交互入口。
  * `siteSearchKindAvailable(kind)`：按站点过滤全局搜索结果类型。
  * `siteEntityLinkable(kind)` + `siteFallbackEntityAction(kind)`：控制实体标签降级策略：
    * `fallbackMode: "filter-character"`（RA 站）：国家、文化、宗教、利益集团、意识形态退化为带筛选语义的胶囊/徽章（支持悬停预览与筛选人物，绝不生成指向 `/ra/law/...` 的悬空链接）；事件、日志、决议、公司等退化为纯文本徽章。
    * `fallbackMode: "disable"`（ERWR 站）：非地区类跨板块实体退化为静态标签，避免无效跳转。
  * `localeOverrides`：按语言键就地覆盖UI文案，无需对共享 `locales/ui.*.js` 进行脚本篡改。

### 如何接入新的 Mod 子站

1. 在子站目录放置完整数据分片、`index.html`（引入 `site-manifest.js`、`app/site-manifest.js`、`app/router.js` 及共享 `app/*.js`）。
2. 新建 `<subsite>/site-manifest.js`，配置 `id`、`slug`、`basePath`、`modules.views`、`entities.linkable`、`entities.fallbackMode`、`search.kinds`、`home`、`about`、`settings`、`localeOverrides`。
3. 将新子站注册进 `scripts/build_seo_meta.mjs` 与 `server/meta-server.mjs` 的 `SITE_DEFINITIONS` 后重新构建元信息。

## 3. History API + Legacy Hash 双模式路由器

路由引擎位于 `site/app/router.js`：

1. **自动环境判定（`isHistoryRoutingEnabled()`）**：
   * 仅在 `http(s):` 协议、非 `/index.html` 直接文件访问、且满足 `window.__VICDATA_HISTORY_ROUTING__ === true` 或路径以 `/zh`、`/en` 开头时激活 History API 模式（干净路径，例如 `/zh/law/law_census_voting`、`/en/vc/country/GBR`、`/zh/ra/character/ada_lovelace_template`）。
   * 若通过 `file://`、双开静态文件服务器、或直连 `/index.html` 打开页面，路由器自动退回 `#/...` Hash 模式，保持全离线/单目录零后端兼容性。
2. **向后兼容旧链接**：
   * 打开 `/{zh|en}/#/law/law_census_voting` 时，引导函数 `upgradeLegacyHashToHistory()` 会自动读取原 Hash 路径并通过 `history.replaceState` 原地升级为干净的 `/zh/law/law_census_voting`。
3. **跨层资源加载隔离（`<base href>`）**：
   * 子站深度路径（如 `/zh/ra/character/xxx`）容易使相对路径 `app/*.js` 与 `assets/...` 偏移。
   * 生产环境由 `meta-server.mjs` 在 `<head>` 顶部静态注入 `<base href="/">` / `<base href="/vc/">` / `<base href="/ra/">` / `<base href="/explorable-real-world-resources/">`；各 `index.html` 头部内联前置脚本同时提供纯静态打开时的兜底 `<base>` 注入。

## 4. 构建态 SEO 元信息与零依赖 Meta 服务

* **构建生成器**：`scripts/build_seo_meta.mjs`
  * 读取四站各自 `site-manifest.js`、默认版本数据分片与双语词典，产出：
    * `site/seo-meta/meta-{vic3,vc,ra,erwr}.json`（合计约 8.9 MB，按站点白名单生成，不含未启用板块的幽灵条目）。
    * `site/robots.txt`、`site/sitemap.xml` 与 `site/sitemaps/sitemap-{vic3,vc,ra,erwr}.xml`（含 `zh-Hans`/`en`/`x-default` `xhtml:link` 多语言标注）。
* **服务端注入器**：`server/meta-server.mjs`（零第三方 npm 依赖）
  * 路由职责：
    * `/healthz`：输出已加载站点、词条数量、常驻内存 `rssMB` 等运行状态。
    * `/real-resources/*`：永久 `301` 重定向至 `/explorable-real-world-resources/*`。
    * 无语言前缀的根路径或子站入口（如 `/`、`/vc/`、`/ra/`、`/law/law_census_voting`）：按 `?lang=` 或 `Accept-Language` 返回 `302` 引导至 `/{zh|en}/...`。
    * 有效路由：返回 `200`，动态改写 `<html lang>`、注入 `<base href>`、`window.__VICDATA_HISTORY_ROUTING__=true`、`<title>`、`description`、`canonical`、`hreflang`、`og:*`、`twitter:*` 与 `<noscript class="seo-fallback">`。若带有 `?version=...` 参数，额外注入 `noindex,follow` 且 `canonical` 仍指回无版本参数规范链接。
    * 未启用模块（如 `/zh/ra/law/law_census_voting`）或不存在实体（如 `/zh/law/nonexistent_entity_xyz`）：返回真实 **HTTP `404`** 与 `noindex,nofollow`。
  * 本地预览命令（带元信息注入模式）：
    ```bash
    node scripts/serve_site.mjs site 4173 --meta
    ```
  * 生产路径与无感热重载：
    * 服务器站点根目录 `/var/www/vicdata/site`，服务源码 `/var/www/vicdata/server/meta-server.mjs`（以 `<deploy_user>` 运行在 `127.0.0.1:4180`）。
    * 默认每 5 秒检查一次 `siteDir` 及各站 `index.html` / `seo-meta/meta-*.json` 的 inode 与修改时间戳，一旦 `deploy-vicdata.sh` 完成原子切换目录，进程会自动重载缓存并递增 `/healthz` 中的 `autoReloadCount`；也支持手动 `systemctl reload vicdata-meta` 发送 `SIGHUP` 立即重载。

## 5. 本地冷备份与回滚说明

升级前已将 `site-1.12.000` 基线完整冷备份至工作区外根目录：

* `<local_backup_dir>\`（含 `site/` 全量目录、`scripts/`、Git Bundle `vicdata-1.12.000.bundle` 及校验清单 `BACKUP_MANIFEST.txt`）。

如需回滚至 1.12.000 状态：
1. 可直接从 `<local_backup_dir>\site\` 与 `scripts\` 恢复文件，或通过 `git clone <local_backup_dir>\vicdata-1.12.000.bundle` 检出基线。
2. 原部署配置模板位于 `deploy/nginx/vicdata-history-meta.conf` 与 `deploy/systemd/vicdata-meta.service`。
