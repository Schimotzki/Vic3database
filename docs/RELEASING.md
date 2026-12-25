# 发布与网站版本号规矩

本文件定下两件事：**网站版本号怎么编、每次部署必须做什么**。写于 2026-11-18，依据是 `docs/worklog/ERRATA.md` 里记下的事故（C1 至 C6）和 11-05、11-13、11-17 三次发布的做法。

## 一、网站版本号：`site-1.x.xxx`

| 部分 | 含义 | 规则 |
|---|---|---|
| `site-` | 前缀 | 固定。与游戏版本（`1.13.11`、`1.15.1`）区分，不靠补零区分 |
| `1` | 第一代网站 | 固定，只有整个网站推倒重来才改 |
| `x` | **大版本** | 新增数据板块、新增子站、架构变化时加一。见下面的"大版本表" |
| `xxx` | **小版本** | 三位补零，每个大版本从 `000` 起；**每次生产部署加一**；换大版本时归 `000` |

用户已定：写成 `site-1.x.xxx`，`4` 与 `013` 只是示意。

- **每次生产部署，小版本加一，不论改动大小。** 部署是计数单位，不是"值得宣布"的改动。
- 一个版本号对应**一次原子切换**（`deploy-vicdata.sh` 的一次 `mv`）。主站、`/vc/`、`/explorable-real-world-resources/` 随整站一起编号，不各编一套。
- 比较一律按数字：`git tag --sort=version:refname`（已在 git 2.52 上验证：`site-1.5.009 < site-1.5.010 < site-1.5.100 < site-1.6.001 < site-1.9.999 < site-1.10.000`）。
- 补零的小版本在 shell 里**不能直接做算术**（`$((013 + 1))` 当八进制，`008` 报错）。用 `10#`：

  ```sh
  last=$(git tag --sort=version:refname -l 'site-1.*' | tail -1)   # 例如 site-1.5.012
  major=${last#site-1.}; major=${major%.*}                          # 5
  minor=${last##*.}                                                 # 012
  next=$(printf 'site-1.%s.%03d' "$major" $((10#$minor + 1))) # site-1.5.013
  ```

- 小版本满 `999` 之前换大版本。按台账（07-29 至 11-17 有时间戳的切换 51 次，最密一天 11 次），单个大版本也要很久才会到 999。
- 历史版本**不逐次补编**（07-29 一天 11 次、07-30 一天 7 次多是同日修补，补出来的号没有信息量）。首版从哪个大版本哪个小版本起算，由用户定，见"待定"。

### 版本号写在哪里

1. **git 标签**：`site-1.x.xxx`，打在被部署的那个提交上。标签是版本号的**唯一权威来源**（服务器回退目录会被清理，不能当历史）。
2. **页面里能看见**：放在 HTML（`no-cache`）或一个**每次部署都换 `?v=` 令牌**的小文件里，不要放进长缓存脚本。界面写"网站 1.5.013"，游戏版本写"游戏 1.15.1"，两个标签并列，不混用。
3. **代码里的字段叫 `siteRelease`**，不要再用 `version`（它已被用作游戏版本，如 `data.meta.victoria3_version`、`versions.js` 的 `default_version`）。
4. **先改"关于"浮窗**：`site/app/boards.js` 的 `renderAboutDialogContent()` 里 `about.currentVersion`（"当前版本"）现在显示的是**游戏版本**（`data.meta?.victoria3_version`）。要先把它改名为"游戏版本"（`about.gameVersion`），再新增"网站版本"，否则用户会把两者混为一谈。中英文语言包（`site/locales/ui.zh-Hans.js`、`ui.en.js`）同时改。

### 大版本表（用户 2026-11-18 已确认）

| 大版本 | 起点 | 标志 |
|---|---|---|
| 1.0 | 07-17 | 服务器上线、科技树、域名 HTTPS |
| 1.1 | 07-29 | VC 独立站 `/vc/` |
| 1.2 | 08-02 | 多语言 + 建筑/商品/生产方式经济板块 |
| 1.3 | 08-10 | 利益集团、内容板块（日志/事件/决议）、全局搜索、公司工具、1.13.10/1.13.11 |
| 1.4 | 08-28 | 整合时间计算器、宗教、国家详情重做、人口统计、科技重做 |
| 1.5 | 11-05 | 1.15 系列、真实资源子站、UI 大改 |
| 1.6 | 11-23 | 政党板块（新增数据板块）、条件解读器 v2（**待用户确认**这一行；若不认可，改回 `site-1.5.004`） |

线上今天实际是 1.5 的**靠后版本**，但它被 C6 拖回了不完整的状态（见 ERRATA）。第一个 `site-1.x.xxx` 标签从哪个小版本起算，用户尚未定（见"待定"）。

## 二、每次部署必须带公告

用户已定：**每次部署（小版本加一）都带一条公告。** 没有公告就不部署。

### 公告怎么写

沿用现有流水线（`docs/公告维护指南.md`）：编辑根目录 `announcements.md`，运行 `node scripts/build_announcements_data.mjs` 生成 `site/announcement-data.js`。**不要手改 `site/announcement-data.js`。** 格式：

```markdown
## 2026-11-18｜站点 1.5.013
这次部署的一句话改动说明。
```

- 标题里带上网站版本号（`站点 1.5.013`），让公告与 git 标签一一对应。
- 一次部署一条。同一天多次部署，用不同的小版本区分，标题里的版本号不同。
- **改动说明写用户能感知的变化**（新增什么、修了什么、哪个板块），不写"同步"这类空话。纯内部改动（脚本、文档）也要有一句话，例如"修复英文界面显示原始键名"。
- 公告只有中文，没有英文版（`announcement-data.js` 每条只有一份 `body`）；英文界面显示的也是同一段中文。是否做双语，见"待定"。

### 公告必须同时换缓存令牌

`site/announcement-data.js` 属于静态资源，线上 `Cache-Control: public, max-age=2592000, immutable`（已实测响应头），浏览器按 URL 缓存，**30 天内不会重新取**。`site/index.html` 里引用它的令牌 `announcement-data.js?v=20260829-religion-board1` **自 08-29 起一次都没换过**（`git log -G` 对 `site/index.html` 只有 08-29 及更早的提交，`main` 与线上现在都是这个令牌），而同一个 URL 先后返回过 4、6、7、9 条公告（08-29、09-02、09-18、10-17 的提交）。按缓存规则推断：已缓存旧内容的回访用户，最长 30 天内看不到新增的公告。这是推断，我没有在真实浏览器缓存里复现。

每次部署：
1. 把 `site/index.html` 中 `announcement-data.js?v=` 改成含网站版本号的新令牌，例如 `announcement-data.js?v=site-1.5.013`。
2. **同步修改** `scripts/check_announcements.mjs` 第 52 行钉住的旧令牌（现在写死 `20260829-religion-board1`，会让检查失败）。工作树里的版本已经改成通配（`v=[^"\s]+`），采用那个写法最稳。
3. 运行 `node scripts/build_announcements_data.mjs`、`node scripts/check_announcements.mjs`、`node scripts/check_publish_bundle.mjs`。

### VC 站与真实资源站的缓存令牌（2026-11-19 起）

- `scripts/build_victorian_century_site.mjs`、`scripts/build_real_world_resources_site.mjs` **不再写死令牌**：重建时从主站 `site/index.html` 里 `styles.css?v=` 读出当前令牌（例如 `site-1.5.001`），用于它们的 `styles.css`、品牌图标、配置文件、地图数据等引用。所以**先换主站令牌，再重建**；顺序反了，重建出来的站点会带旧令牌。
- **子站构建脚本的边界（2026-12-19 修复后）**：`build_real_world_resources_site.mjs` 只更新生成物（数据分片、共享 `app/*.js`、`styles/*.css`、`assets/` 中非品牌素材）。手工维护的 `index.html`、`styles.css`、`victorian-century-config.js`、`locales/manifest.js`、`locales/ui.*.js`、`site-manifest.js`、`site.webmanifest`、`assets/brand/*` 不会被整份覆盖：`styles.css` 只升级 `@import` 令牌（只升不降、不增删导入行），`site-manifest.js` 只做版本号与令牌的最小替换（`siteVersion` 写不带 `site-` 前缀的 `1.x.xxx`；`map-data.js` / `provinces.png` 内容没变时令牌不动），`site.webmanifest` 与品牌图标已存在就不写。`build_tr_rr_compat_site.py` 的 `styles.css` 以 ERWR 为源，令牌取 ERWR 与主站较大者。改动构建脚本后运行 `node scripts/check_subsite_build_invariants.mjs`。
- `build_victorian_century_site.mjs` 默认只输出到 `Victorian Century Database/`。要同步到 `site/vc/` 可加 `--publish-target site/vc`（已支持）：注意它会先递归删除目标目录再整体复制，属于删除操作，需用户授权；不加该参数时仍需逐文件同步，两处文件集合必须一致。
- 真实资源站的 `index.html` 是**手工维护**的（构建脚本不会覆盖）：每次发布要手工把它里面 `styles.css`、`app/components.js`、`app/i18n.js`（以及内容有变的其它脚本）的 `?v=` 换成同一个新令牌。
- `app/components.js` 与 `app/i18n.js` 会读取**自己**脚本标签上的 `?v=`：前者给意识形态图标的网址加后缀，后者给动态加载的语言包加后缀。所以只要 `index.html` 里这两个文件的令牌换了，图标与语言包的网址就跟着换，不用再记别的地方。
- 本机预览（`scripts/serve_site.mjs`）响应头是 `no-store`，**看不出缓存问题**；老访客是否拿到新文件，只有上传后才能确认。

### 公告列表将被改造（用户 2026-11-18：晚点细说）

下面这套"每次部署一条公告、写在 `announcements.md`"的做法是**现行机制**。用户打算改造首页的信息列表，具体方向待定，已记入 `todolist.md` 的 D2。改造前不要动 `renderHomeBoard()` 里的公告渲染，也不要自行加"只显示最近 N 条"。

### 公告会越来越长

首页公告栏最大高度是 `min(48vh, 560px)`，超出滚动，**条数不限**。每次部署都加一条的话，公告会按部署次数增长（仅 11-17 一天就有 5 次生产切换，07-29 一天 11 次）。建议：首页只显示最近 N 条（例如 8 条），旧公告留在 `announcements.md` 里；这需要改 `site/app/boards.js` 的 `renderHomeBoard()`，**未做**，见"待定"。

## 三、部署流程

**部署、提交、推送、删除文件，每次都要用户明确授权**（`docs/CLAUDE_HANDOFF.md`：没有明确授权时，不要提交、推送、部署或删除文件）。"整理交接"不构成授权；上一次授权不延伸到下一次。

### 部署前的硬性条件

1. **要部署的内容必须已提交到 git，并已打好 `site-1.x.xxx` 标签。** 不要从含未提交修改的工作区部署（C6 的根本原因：11-05、11-13 的发布内容来自未提交工作区，之后被 11-17 的整站同步换掉）。
2. **不要用本机 `site/` 对线上做整站同步，除非已确认它包含线上现有的全部内容。** 11-17 的事故（ERRATA C6）不是 `--delete` 删了东西（对 11-13 清单的 12,663 个文件实测，线上一个都没丢），而是整站同步把 822 个内容不同的文件**覆盖**成了 `main` 工作区的版本。默认做法是只传明确清单里的文件；用 `--delete` 属于例外，要先做下面的"线上对账"。
3. `site/versions/1.15.x` 等被 `.gitignore` 忽略的目录要**显式确认**它们在发布清单里（`.gitignore` 第 21 行 `site/versions/*` 忽略了它们）。
4. 生成物 `site/vc/`、`Victorian Century Database/`、`site/explorable-real-world-resources/` 要先重建；ERWR 的 `index.html` 与 `victorian-century-config.js` 是手工维护的，构建脚本已不再覆盖，部署前 `git diff --stat site/explorable-real-world-resources/index.html` 只应看到令牌变化。
5. 本地检查：`node scripts/check_announcements.mjs`、`node scripts/check_publish_bundle.mjs`、`node scripts/check_deploy_vicdata_script.mjs`。已知在未改动的 HEAD 上就失败、与本次无关的检查见 `docs/worklog/2026-11-17-rrr-home-library-switch-diff-restore.md` 第五节，不要把它们当成回归。`check_publish_bundle.mjs` 第 46 行**钉死了默认版本**（`main` 上是 `"1.13.11"`，`.worktrees/homepage-redesign` 里是 `"1.15.1"`）：把 `versions.js` 的默认版本改回 1.15.1 时，必须同时改这一行，否则这个检查会失败。
6. **缓存令牌**：凡内容改动的静态资源（含 `versions.js`、`announcement-data.js`、`@import` 链上每一层 CSS），在引用它的 HTML 里换新的 `?v=`。线上静态资源缓存 30 天且不可变，只有 HTML 是 `no-cache`；`/vc/index.html` 与 ERWR 的 `index.html` 响应里目前**没有** `Cache-Control`，只有 `ETag`，需要补上（要改服务器 nginx 配置，**我只给方案，不会直接动**）。

### 线上对账（部署前做，部署后再做一次）

对"本次要覆盖的路径"在服务器上逐文件 `sha256sum`，与本地清单比较。**只有"线上=HEAD 或线上=本次清单"的路径可以放心覆盖**；出现"线上是第三种内容"的路径要先弄清来源。11-05、11-13 的 `output/deploy-*/release-audit.py` 与 `make-manifest.cjs` 已经做了这一步，可以复用：

- `make-manifest.cjs <site 目录> <输出目录>` 生成 `local-manifest.json`（每个文件的 sha256）与 `publish-files.txt`。
- `release-audit.py prepare|plan|verify|published`：`prepare` 记录线上基线并 `cp -al` 出暂存目录；`verify` 核对暂存目录等于"基线加清单"；`published` 核对切换后活动目录等于预期、回退目录等于基线。
- 这两个脚本位于 `output/`（已在 `.gitignore` 中），**不在 git 里**；要沿用的话先复制进 `scripts/` 并提交。

### 部署步骤（已验证过的做法）

```sh
MSYS="<MSYS_BIN>"
STAGE=/home/<deploy_user>/vicdata-stage-YYYYMMDD-说明
SSH_OPTS="-i <SSH_KEY_PATH> -o IdentitiesOnly=yes -o UserKnownHostsFile=<SSH_KNOWN_HOSTS_PATH>"

# 1. 暂存目录 = 线上目录的硬链接副本
$MSYS/ssh.exe $SSH_OPTS <deploy_user>@<server_host> "cp -al /var/www/vicdata/site $STAGE"

# 2. 先干跑，确认变更文件清单符合预期
$MSYS/rsync.exe -az --delete --dry-run --itemize-changes --exclude='debug-*' --exclude='*.log' \
  --rsh="$MSYS/ssh.exe $SSH_OPTS" site/ <deploy_user>@<server_host>:$STAGE/

# 3. 正式传输（去掉 --dry-run）。不要用 --inplace：它会改写与活动目录共享的硬链接内容
# 4. 服务器端原子切换；后面可附带需要存在的相对路径作为部署前校验
$MSYS/ssh.exe $SSH_OPTS <deploy_user>@<server_host> "sh /home/<deploy_user>/deploy-vicdata.sh $STAGE app/paradox-script-interpreter.js"
```

要点：
- 必须配合 MSYS2 自带的 `ssh.exe`，不能用 Windows 原生 `ssh.exe` 与 MSYS2 `rsync` 混搭（会报 `dup() in/out/err failed`）。
- 私钥权限要收紧到当前用户独占读取（`icacls … /inheritance:r /grant:r "Administrator:R"`），否则 OpenSSH 拒绝使用。
- `deploy-vicdata.sh` 的内容由 `scripts/deploy-vicdata.sh` 保存，服务器上那份内容相同（忽略行尾）；必须是 LF，经 Windows `scp` 带 CRLF 曾在 Debian `sh` 的 `set -eu` 处退出。
- 回退目录名 `site.previous-YYYYMMDD-HHMMSS` 是**香港时间**（脚本用服务器本地 `date`，服务器时区 `Asia/Hong_Kong`）。
- 脚本不清理回退目录，也没有保留数量逻辑；服务器无异机备份。当前有 `site.previous-20261117-*` 三个、`site.reverted-20260929-1400`、`site.rollback-current-20260921`。清理由用户授权，不自动做。

### 部署后：必须核验（"线上真实内容"，不是 HTTP 200）

11-17 的教训（ERRATA D1）：只验证自己改动的地方，会漏掉既有页面的回退。**核验清单要覆盖既有页面**，每项至少读一次线上实际内容：

| 项 | 怎么验 |
|---|---|
| 版本号 | 页面"关于"浮窗里"网站版本"等于刚打的标签；`git tag` 与公告标题一致 |
| 公告 | 首页公告栏第一条等于本次公告；`announcement-data.js?v=` 的令牌是新的 |
| 游戏版本 | `versions.js` 的 `default_version` 与界面库选择器标签一致；`loadedDataVersion` 等于该版本 |
| 公司详情（主站与 VC） | 打开任一公司，"条件解读"区非空（C1）；`typeof renderCompanyConditionInterpreterHtml === "function"` |
| 资源地图 | `#/region/resource/building_iron_mine`：`#mapExportButton`、`#resourceMapLegend` 存在（C2） |
| 英文界面 | `?lang=en` 打开建筑、国家、公司、成就板块，**原始键名行数应接近 0**（C5）；中英各数一次 |
| 事件文本 | 英文事件页不应出现 `$building_xxx$` 这类未解析标记（C6） |
| 库切换 | 主站→VC→真实资源站→主站，每条路径点一次 |
| 子站首页 | `/vc/`、`/explorable-real-world-resources/` 打得开，ERWR 首页没有板块、diff 开关存在 |
| 公网哈希 | 抽取本次清单里 10 个以上关键文件，线上 sha256 等于本地 |
| 回退目录 | 回退目录内容等于部署前基线（`release-audit.py published`） |

没有任何检查脚本统计"英文界面的空字符串"或"公司详情条件区是否为空"（ERRATA C1、C5），所以上面两项**只能人工核验**，直到补上自动检查。

### VC 数据的大版本备份（用户 2026-11-28 定）

VC 的 `database/victorian_century/`、`output_victorian_century/`、`site/vc/`、`Victorian Century Database/` 都被 git 忽略，丢了无法从仓库恢复，线上也没有数据库和构建输出的副本。所以：

1. **每次更新大版本前先备份**（游戏大版本或 VC 模组大版本；小修不触发）：`node scripts/backup_vc_major.mjs backup <标签>`，标签用被更新前的版本，例如 `1.15.2-pre-update`。备份存在 `backups/vc-major/<标签>/`，附 `MANIFEST.json`（每个文件的大小与 sha256），复制后逐文件校验。同一标签不覆盖。
2. **更新完成并通过验证后，移除上一个大版本的备份**，只保留最近一份：`node scripts/backup_vc_major.mjs prune <新标签>`。`prune` 只删 `backups/vc-major/` 下标签不同的目录，保留的那份没有 `MANIFEST.json` 时拒绝执行，不碰 `backups/` 里的其它内容。
3. 更新失败或中止时不运行 `prune`，旧备份留着。
4. 部署前的本机备份与服务器上的回退目录是两回事：回退目录的清理仍需用户授权。
5. `backups/` 已加入 `.gitignore`，备份不进提交。

## 四、没写进规矩、等用户定的事

1. **首版版本号**：大版本表已确认（1.0 至 1.5）；`site-1.x.xxx` 的第一个标签从哪个小版本起？是否只给每个大版本的首次与末次补标签？
2. **公告机制**：用户已说要改造首页信息列表，细节晚点商量（`todolist.md` D2）。可讨论：是否只显示最近 N 条、分类、英文版、令牌是否随版本号自动生成。
3. **自动检查**：是否补两个检查脚本（英文界面空字符串占比、公司详情条件区非空）并纳入部署前检查？
4. **`/vc/index.html` 与 ERWR `index.html` 的 `Cache-Control`**：是否让我改服务器 nginx 配置（需授权）？
5. **回退目录保留策略**：保留最近几个？由谁清理？
