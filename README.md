# Vicdata

Vicdata 是一个面向《维多利亚 3》的静态资料查询网站。当前本地构建默认使用 Victoria 3 `1.15.1` 数据，提供 15 个资料板块和 4 个工具，支持浏览、筛选、搜索、关联详情和地图查看。公开站点版本以实际部署为准。

项目与 Paradox Interactive 没有关联。仓库中的游戏数据、地图、图像、名称和商标来自《维多利亚 3》文件解析与网页资源整理，只用于让页面显示对应资料。项目代码的授权不包含这些游戏内容。

## 内容范围

网站入口是 `site/index.html`。版本配置在 `site/versions.js`，默认版本的数据入口和地图文件为：

```text
site/versions/1.15.1/data-index.js
site/versions/1.15.1/map-data.js
site/versions/1.15.1/provinces.png
```

页面首批提供简体中文与英语。右上角的 Languages 图标可以切换语言，分享链接可使用 `?lang=zh-Hans` 或 `?lang=en`；语言切换保留当前板块、详情、筛选和滚动位置。结构数据与语言包按资料板块加载，全局搜索同时匹配中文名、英文名和内部键。

主站保留 `1.15.0`、`1.13.11`、`1.13.10`、`1.13.9` 历史版本切换。Victorian Century 使用独立的 `site/vc/` 站点，已按最新安装的模组内容与原版 1.15.1 基线重建。

仓库保留页面实际会加载的图标、地图图片、站点脚本和样式。完整本地游戏目录、数据库中间文件、开发过程输出和调试文件不属于公开站点内容。生成数据目录受 `.gitignore` 管理，本地构建完成不代表已提交或部署。

## 本地运行

需要本机安装 Node.js。仓库根目录下运行：

```powershell
node scripts/serve_site.mjs site 8876
```

然后打开：

```text
http://127.0.0.1:8876/
```

如果端口被占用，可以换一个端口：

```powershell
node scripts/serve_site.mjs site 8878
```

## 成就资料与图标

原版 1.15.1 的基础数据库、页面数据和成就图标按以下顺序生成：

```powershell
node scripts/extract_vic3_countries.mjs --game-path "D:\SteamLibrary\steamapps\common\Victoria 3" --version 1.15.1 --out output\vic3_1.15.1 --database database\vic3_1.15.1
node scripts/build_wiki.mjs --database database\vic3_1.15.1 --out site\versions\1.15.1
node scripts/build_achievement_assets.mjs --database database\vic3_1.15.1
```

成就图标转换需要 Python 与 Pillow，可通过 `--python` 指定解释器。`database/` 和 `output/` 为本地生成资料，不纳入提交；站点实际使用的 WebP 图标位于 `site/assets/achievements/`。完整重建还需生成日志、事件、决议、科技关联、地图和旗帜（详见 `scripts/build_*.mjs`）。

## 建筑与商品资料

建筑、商品、名贵商品和生产方式从同一份 1.15.1 数据库提取。基础数据库生成后，运行：

```powershell
node scripts/build_economy_assets.mjs --database database\vic3_1.15.1 --site site
node scripts/check_economy_assets.mjs --database database\vic3_1.15.1 --site site
```

经济图标使用按键命名的 WebP 文件，分别位于 `site/assets/buildings/`、`site/assets/goods/`、`site/assets/prestige-goods/` 和 `site/assets/production-methods/`。发布前还需运行 `node scripts/check_publish_bundle.mjs`。

## 检查

发布前可以运行：

```powershell
node scripts/check_publish_bundle.mjs
node scripts/check_ui_ideology_contracts.mjs
node scripts/check_about_page.mjs
node scripts/check_country_map_selection.mjs
node scripts/check_site_asset_coverage.mjs
node scripts/check_filter_order.mjs --file site/index.html
node scripts/check_multilingual_bundles.mjs --site-version site/versions/1.15.1
node scripts/check_multilingual_legacy_fields.mjs
node scripts/check_content_extraction.mjs vic3_1.15.1 1.15.1
node scripts/check_vanilla_115_upgrade.mjs
git diff --check
```

其中 `check_site_asset_coverage.mjs` 会对照本地游戏资源检查站点图片覆盖情况。没有本地游戏文件时，这项检查可能无法完成。`check_vanilla_115_upgrade.mjs` 校验新版数据和关键兼容行为；存在重建前保护清单时，还会逐文件核对 VC 与历史版本未发生变化。启动本地服务后可运行 `node scripts/check_version_upgrade_browser.mjs http://127.0.0.1:8876/` 检查页面和版本切换。

## 站内公告

首页公告由仓库根目录的 `announcements.md` 维护。每条公告使用 `## YYYY-MM-DD｜标题` 作为标题行，标题后写正文；正文可以用空行分段。编辑完成后运行：

```powershell
node scripts/build_announcements_data.mjs
node scripts/check_announcements.mjs
node scripts/check_publish_bundle.mjs
```

三个命令通过后再上传 `site/` 目录。发布检查会拒绝与 `announcements.md` 不一致的 `site/announcement-data.js`。

## 部署

仓库包含 GitHub Pages 工作流。公开仓库启用 Pages 后，可以使用 `.github/workflows/pages.yml` 发布 `site/` 目录。

项目准备使用的公开域名是：

```text
https://vic3database.org/
```

## 反馈

希望网站新增的功能可以发送到：

```text
vic3database@outlook.com
```

## 版权与声明

- **原创代码版权（All Rights Reserved）**：本仓库中由作者原创的站点源码、构建脚本与工具代码均**保留所有权利**（不采用开源许可证），仅公开供浏览学习与问题反馈；未经作者明确书面许可，禁止二次分发、商用或另行部署镜像站点。
- **游戏与模组资产声明**：Victoria 3 是 Paradox Interactive 的注册商标与游戏作品。Vicdata 是玩家制作的数据浏览与规划工具，与 Paradox Interactive 没有从属、授权或合作关系；仓库内解析或引用的游戏数据、本地化文本、图标与第三方模组内容版权仍归原版权方与对应模组作者所有。
