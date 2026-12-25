# Vicdata（vic3database.org）项目须知

每次会话开始先读本文件。详细规则在 `docs/`，这里只放最容易出错的几条。

## 授权（最高优先级）

- **提交、推送、部署、删除（含服务器回退目录）必须有用户明确授权。** 上一次授权不延伸到下一次；"整理交接"不是授权。
- 用户一次说"提交、补公告、部署"即同时授权这三件，按 `docs/RELEASING.md` 一次做完。
- 不改已有 UI（布局、颜色、图标、交互），除非用户明确要求；UI 改动先说明范围，得到确认再做。见 `docs/AGENT_WORKFLOW.md` 第 2、3 章。
- 已冻结的设计：`docs/DESIGN_LANGUAGE.md`、`docs/worklog/2026-11-22-party-board-redesign-handoff.md`。改动需用户批准。
- 全站 UI 设计规范：`DESIGN.md`（新增页面、重构组件或优化样式前必读；遵循既有五站 `--vic-*` 语义变量与已冻结设计）。

## 版本与发布（`docs/RELEASING.md`）

- 版本号 `site-1.x.xxx`，**每次生产部署小版本加一**，git 标签打在被部署的提交上，标签是版本号的唯一权威来源。
- 每次部署必须带**中英双语公告**：改 `announcements.md`、`announcements.en.md`，运行 `node scripts/build_announcements_data.mjs`，**不要手改** `site/announcement-data.js`。
- 内容变了的静态资源，必须在引用它的 HTML 里换新的 `?v=site-1.x.xxx` 令牌（线上缓存 30 天且不可变）。
- 先换主站令牌，再重建 VC 站。`site/vc/`、`Victorian Century Database/` 是生成物（被 git 忽略），部署清单要显式列入；改了主站共用文件（如 `site/app/*.js`）要同步复制到这两处。
- **只传明确清单里的文件**，不要整站 `--delete` 同步（见 `docs/worklog/ERRATA.md` C6）。
- 部署：`scripts/deploy_release.sh prepare|switch <版本> <清单>`，部署后 `node scripts/verify_live.mjs <版本> <清单>`；再按 `RELEASING.md` 的核验表补本次改动的内容级检查。
- 服务器回退目录由脚本生成，清理需用户授权。
- VC 大版本更新前先 `node scripts/backup_vc_major.mjs backup <标签>`，更新完成并验证后 `prune <新标签>` 移除上一个大版本的备份，见 `RELEASING.md`。

## 环境

- 本机 PATH 没有 `node`。可用：`<NODE_22_BIN>`（v22）。浏览器检查用 `C:/Program Files/Google/Chrome/Application/chrome.exe`。
- 本机预览：`node scripts/serve_site.mjs site 4950`（VC：`site/vc` 4951，ERWR：`site/explorable-real-world-resources` 4952）。预览响应头是 no-store，看不出缓存问题。
- SSH/rsync 必须用 MSYS2 自带的 `ssh.exe` 配 `rsync.exe`，不能混用 Windows 原生 ssh。

## 检查（改动后至少跑相关项）

`check_announcements`、`check_publish_bundle`、`check_deploy_vicdata_script`、`check_party_board`、`check_party_database`、`check_party_victorian_century`、`check_party_board_browser`（需 Chrome）、`check_qa_audit_browser`（三站 112 项，约 6 分钟，可放后台）。

## 工作习惯

- **官方本地化术语强制校准红线（严禁自造译名）：** 涉及任何游戏内专有名词、概念、机制术语、国家类型/位阶、外交/附属关系、地区/资源分类与 DLC 名称（如 `The Great Wave`、`State and Revolution`）时，**必须先核对游戏原版/模组 `localization/simp_chinese/` 或站点既有 `locales/ui.zh-Hans.js` 词库**，严禁凭英文直译或个人理解自造译名（例如严禁出现「去中心化国家」「分裂州」「裂州」「受承认/未受承认」等非官方用词；须严格使用官方译名如「松散部族/松散政权」「分属地区」「受认可国家/未受认可国家」「受保护国」「附庸」「幻想中的国家」等）。官方简中未译或保留英文的条目须原样保留英文；每轮前端改动交付前必须对新增/改动中文文案执行一次术语自检扫描。见 `docs/AGENT_WORKFLOW.md` 第 1.2、2.4 节。
- **子板块网页标签标题规范：** 拥有独立子板块（如法律下的「修正案」）的页面，切换至子板块时网页标签（`document.title` / `#pageTitle`）应显示为 `<子板块名> - Vic3database`（英文同步对应子板块英文名），而非停留在父板块标题。见 `docs/AGENT_WORKFLOW.md` 第 3.4 节。
- **Mod 变更标记归属铁律（严禁跨实体冒泡传染）：** 只有**实体自身定义发生新增、删除或本体字段修改**时，才允许展示 `VC` / `RA` 等 Mod 变更标记；**严禁将关联实体或派生统计的变动冒泡传染到宿主实体**——例如：Mod 仅新增/修改了某条修正案，只给该**修正案**加 `VC` 标记，**不得**给关联法律加 `VC` 标记；Mod 仅修改了公司或生产方式，只给公司/生产方式加标记，**不得**给关联建筑加标记；Mod 新增国家或文化导致 `country_coverage_total` / `same_trait_group_cultures` / `related_countries` 等派生计数变化，**不得**给未改动的原版意识形态或文化加标记。所有 2.x 页面必须统一通过 `normalizeModChange(record, siteId)` 读取变更状态（禁止绕过直接读取 `vc_change_kind`）。
- 外部模型或旧文档对图片、文件的描述不可直接当事实，用到的图标/素材先打开原文件核对。
- 文件多为 CRLF；编辑后不要无意改换行符。git 会提示 LF/CRLF 警告，属已知现象。
- 每次部署写一份 `docs/worklog/YYYY-MM-DD-site-<版本>-deploy.md`。
- 工作区里 `todolist.md` 是用户未提交的整理版，不要擅自提交或覆盖。
- **页面改动交付须自带本地预览：** 完成前端页面、样式或交互改动并向用户交付验收时，须主动通过后台守护方式启动本地预览服务（主站 `node scripts/serve_site.mjs site <端口>`，涉及 VC / ERWR 时一并启动对应站点），并在回复中附上受影响页面的可直接点击预览链接（如 `http://127.0.0.1:4950/index.html#/...`）。Windows 环境下严禁使用 PowerShell `Start-Process` 启动后台服务；若默认端口被占用须自动切换端口，且交付后保持服务运行以便用户直接查看。
- **阶段收尾附带下一轮模型与会话建议：** 每完成一个阶段、提交交接记录或输出最终报告时，必须在末尾明确标注：（1）**下一轮推荐模型与思考强度**（架构设计/复杂算法用高强度旗舰，规范定型后的批量实施用中强度或编排模式，小修/翻译用低强度或轻量）；（2）**下一轮是否建议新开会话**（跨大阶段、需要切换模型/强度或上下文较长时建议新开会话，避免同会话中途切换造成缓存失效）。见 `docs/AGENT_WORKFLOW.md` 第 10.2、10.4、13 章。
