# Vicdata · Victoria 3 Database (`vic3database.org`)

> **面向《维多利亚 3》（Victoria 3）的多站点百科、11 图层高清交互地图与战术规划工作台（v2.x · 12 语种）**
>
> 线上地址：**[https://www.vic3database.org](https://www.vic3database.org)** · 反馈邮箱：`vic3database@outlook.com`

---

## 目录 / Contents

- [站点矩阵（5 站合一）](#站点矩阵5-站合一)
- [核心功能与 2.x 亮点](#核心功能与-2x-亮点)
- [项目结构与技术栈](#项目结构与技术栈)
- [本地开发与测试](#本地开发与测试)
- [English Overview](#english-overview)
- [版权与声明 / Copyright & Disclaimer](#版权与声明--copyright--disclaimer)

---

## 站点矩阵（5 站合一）

所有站点共享统一的 2.x React + TypeScript 前端底座、Clean History 路由与 12 语种体系，当前主数据基线为 **Victoria 3 `1.15.3`**（原版站同时保留历史版本切换）：

| 站点 | 路径前缀 | 说明 |
| :--- | :--- | :--- |
| **原版主站（Vanilla）** | `/<lang>/` | 完整《维多利亚 3》原版百科、交互式地图、10 大计算与规划工具、`.v3` 存档参谋与历史版本对比 |
| **Victorian Century（VC）** | `/<lang>/vc/` | Victorian Century 大型模组完整资料站，自带全实体 Mod 变更标记（新增/修改）与专属数据 |
| **真实资源储量 & 耕地（ERWR）** | `/<lang>/explorable-real-world-resources/` | Explorable Real-World Resources 模组专题站，提供与原版逐州储量/耕地差值图层及 8K 离线地图包 |
| **Realism & Authenticity（RA）** | `/<lang>/ra/` | RA 历史时间线人物资料专题站，覆盖数千名历史人物、特质、立绘与姓名池检索 |
| **Tech&Res × 真实资源兼容包** | `/<lang>/tr-rr-compat/` | Tech & Res 与真实资源兼容补丁数据站与地图差值对比 |

---

## 核心功能与 2.x 亮点

### 1. 12 语种与多语词条检索
- 完整支持 **12 种官方语种**：简体中文（`zh`）、繁體中文（`zh-hant`）、English（`en`）、日本語（`ja`）、한국어（`ko`）、Русский（`ru`）、Deutsch（`de`）、Français（`fr`）、Español（`es`）、Polski（`pl`）、Português (BR)（`pt-br`）、Türkçe（`tr`）。
- **多语词条查表（`/loc`）**：按本地化键名或译文反查 12 语种官方文本、保留 P 社格式标签对照，并支持**浏览器本地导入自定义 `.yml` 本地化包**（IndexedDB 存储、零上传）。

### 2. 20+ 资料板块与 P 社脚本解读
- 覆盖 **国家、州/战略/地理区域、建筑、生产方式、商品与名贵商品、公司、科技树、法律与修正案、利益集团、意识形态、政党、日志条目、事件、决议、文化与姓名池、宗教、历史人物与特质、陆海军兵种与将领命令、人群需求、成就墙、修正词条反向总览（`/modifiers`）、开发日志与公告**。
- 内置自研 **Clausewitz / Jomini 脚本解读器**：自动将 `trigger`、`effect`、`weight` 等 P 社脚本翻译为人类可读结构化说明，并配备全站嵌套悬停浮窗（Nested Tooltip）与跨实体关联胶囊。

### 3. 11 图层高清交互式地图
- 支持 **所属国、战略区域、资源与耕地储量、MAPI、地形、地区特质、整合时间、原版/模组差值（Delta）、文化分布、文化筛选、宗教分布** 共 11 种业务图层。
- 矢量边界与高分辨率双尺度数值标注，支持框选统计与 **8K 信息卡离线导出**。

### 4. 10 大经济与战术工具工作台
- **建筑产值计算器（`/building/output`）**：多方案对比、PM/修正/减就业联动、价格敏感度矩阵与可回放分享链接。
- **产业链规划器（`/building/planner`）**：基于 Leontief 投入产出矩阵的产业链平衡求解，支持 Markdown 摘要与多表 `.xlsx` 导出。
- **公司组合求解器（`/company/solver`）** & **公司建筑配编器（`/company/composer`）**：Web Worker 并发组合搜索与覆盖度分析。
- **科技研究模拟器（`/technology/simulator`）**：创新点、科技扩散队列与目标科技研究时间线推演。
- **人群资质与晋升模拟器（`/pop/qualifications`）** & **州人口经济统计（`/region/statistics`）**。
- **陆军配编器（`/military/army/composer`）**、**命令与战况（`/military/army/tactics`）** & **舰队配船器（`/military/navy/composer`）**。
- **版本与模组对比（`/diff`）**：逐实体对比不同游戏版本与 Mod 间的数值、机制与脚本变化。

### 5. 纯前端 `.v3` 存档参谋 & 美术画廊
- **局内存档参谋**：零服务器上传，使用 Web Worker 在浏览器本地流式解析 `.v3` 存档，生成局内快照并一键灌入产值计算器、产业链规划器、公司工具与科技模拟器。
- **美术画廊与事件动画（`/gallery`）**：集中浏览游戏载入画面、事件插画、概念艺术与高清事件动画（MP4/WebP）。
- **隐私友好轻量统计**：零 Cookie、零 IP 落盘、防广告拦截误杀，采用 Python 3.11 + SQLite WAL 聚合功能使用分布。

---

## 项目结构与技术栈

```text
vic3database/
├── web/                  # 2.x SPA 前端源码（React 19 + TypeScript 5.8 + Vite 6 + Vitest 3）
│   └── src/
│       ├── core/         # 路由、12语 i18n、地图引擎、各领域计算引擎、.v3 存档解析、埋点 SDK
│       ├── components/   # 通用壳层、全局搜索弹窗、高清地图画布、P社脚本卡、嵌套浮窗、存档条
│       └── pages/        # 30+ 独立懒加载资料板块与工具页面
├── scripts/              # 游戏脚本解析、5 站数据与 12 语分片构建、SEO 生成与自动化契约检查脚本
├── server/               # 轻量服务端组件
│   ├── meta-server.mjs       # 路由级 SEO / OpenGraph / hreflang 注入服务（Node.js）
│   └── telemetry-server.py   # 零依赖隐私友好聚合统计与内部运维看板（Python 3.11 + SQLite WAL）
├── deploy/               # Nginx 2.x 配置与 systemd 服务单元模板
├── site/                 # 站点入口、静态基础资源与公告数据（大型生成数据分片由 .gitignore 管理）
├── brand/                # 五站品牌图标与视觉源文件
└── docs/                 # 架构设计、设计规范（DESIGN.md / DESIGN_LANGUAGE.md）与发布指南
```

---

## 本地开发与测试

需要本机安装 **Node.js 22+**（前端构建与脚本）及 **Python 3.11+**（统计服务端与部分资源构建脚本）。

```powershell
# 1. 安装前端依赖并启动 Vite 热更新开发服务
npm --prefix web install
npm --prefix web run dev

# 2. 类型检查、单元测试与生产构建
npm --prefix web run typecheck
npm --prefix web run test
npm --prefix web run build

# 3. 本地静态预览（主站默认 4950）
node scripts/serve_site.mjs site 4950
```

---

## English Overview

**Vicdata (`www.vic3database.org`)** is a multi-site database, interactive 11-layer world map, and tactical/economic workbench for **Victoria 3** (baseline `1.15.3`, v2.x architecture built with React 19, TypeScript 5.8, and Vite 6).

- **5 Integrated Sites**: Base Game Vanilla (`/`), *Victorian Century* (`/vc/`), *Explorable Real-World Resources* (`/explorable-real-world-resources/`), *Realism & Authenticity* (`/ra/`), and *Tech&Res × Real Resources Compat* (`/tr-rr-compat/`).
- **12 Official Locales & Custom `.yml` Import**: Full UI & game data coverage across `zh`, `zh-hant`, `en`, `ja`, `ko`, `ru`, `de`, `fr`, `es`, `pl`, `pt-br`, and `tr`, plus a 12-locale lookup workbench (`/loc`) and client-side custom `.yml` localization pack overlay.
- **Interactive 11-Layer Map**: Owners, Strategic Regions, Resource & Arable Land Reserves, MAPI, Terrain, State Traits, Incorporation Time, Vanilla-vs-Mod Delta, Cultures, Culture Filter, and Religions, with 8K map card export.
- **Tactical & Economic Tools**: Building Output Calculator, Leontief Industry Planner (with `.xlsx` / Markdown export), Company Combination Solver & Composer, Technology Research Simulator, Pop Needs & Qualifications Simulator, Army & Navy Composers, Battle Tactics & Combat Width, Version/Mod Diff (`/diff`), and Modifier Reverse Index (`/modifiers`).
- **Client-Side `.v3` Save Advisor**: Zero-upload browser-local Web Worker parser that feeds your live campaign state (country, states, laws, techs, companies, market prices) directly into site tools.
- **Art Gallery & Privacy-First Telemetry**: Browse loading screens, illustrations, and event cinematics (`/gallery`), backed by a zero-cookie, zero-dependency Python 3.11 + SQLite WAL aggregated telemetry service (`server/telemetry-server.py`).

For feedback or feature requests, reach out at **`vic3database@outlook.com`**.

---

## 版权与声明 / Copyright & Disclaimer

- **原创代码版权（All Rights Reserved）**：本仓库中由作者原创的站点源码、工具算法、脚本与文档均**保留所有权利**（不采用开源许可证），仅公开供浏览学习与问题反馈；未经作者明确书面许可，禁止二次分发、商用或另行部署镜像站点。
  *All original source code, algorithms, scripts, and documentation in this repository are **All Rights Reserved** (no open-source license is granted). The repository is made public solely for viewing, learning, and issue reporting; redistribution, commercial use, or re-hosting without explicit written permission is prohibited.*
- **游戏与模组资产声明**：*Victoria 3* 是 **Paradox Interactive AB** 的注册商标与游戏作品。Vicdata 是玩家自制的数据查询与规划工具，与 Paradox Interactive 没有任何从属、授权或合作关系。仓库中解析或引用的游戏数据、本地化文本、图标、美术素材及第三方 Mod 内容版权均归 Paradox Interactive 与对应 Mod 作者所有。
