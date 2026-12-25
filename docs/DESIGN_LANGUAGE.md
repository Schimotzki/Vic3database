# 全站实体胶囊设计语言（Design Language）

**状态**：已冻结（2026-11-20，用户逐轮看图确认）。来源交接：`docs/worklog/2026-11-20-pdx-interpreter-design-handoff.md`。
改动本文件任何规则须先取得用户批准（`docs/AGENT_WORKFLOW.md` 第 2 章）。
实装位置：`site/styles/pdx-interpreter.css`（CSS 变量 `--pdx-c1` … `--pdx-c11`）。

## 1. 胶囊外观

| 项 | 值 |
| --- | --- |
| 解读正文 | `16px`，行高 `1.9` |
| 胶囊字号 | `14.5px` |
| 圆角 | `5px` |
| 背景 | 色系基色 `alpha 0.16` |
| 边框 | `1px solid` 色系基色 `alpha 0.37` |
| 文字色 | 色系基色与暖白 `#eee8dd` 约 `45%` 混合 |
| 图标 | 透明图直接落在胶囊底色上，**严禁**加边框、底色方盒、阴影 |

## 2. 像素级汉字垂直居中（必守）

严禁 `vertical-align: baseline`（`inline-flex` 内含 `<img>` 会改变合成基线，有图胶囊会比无图高 6px）。统一：

```css
.pdx-pill {
  display: inline-flex; align-items: center;
  height: 26px; line-height: 1;
  vertical-align: middle; position: relative; top: -1.5px;
}
```

Chromium 1.5x DPR 实测：思源宋体 16px 汉字上下留白均为 8px，有图/无图胶囊高度差 0px。

## 3. 图标尺寸

- 统一锁高：`height: 19px; width: auto; max-width: 76px; object-fit: contain;`。舰船图标约 3.7:1～4:1，不得锁死 `width: 19px`。
- 外部素材（`D:\视频素材\素材库重置\`）入库须按 `alpha >= 64` 裁掉半透明阴影圈：正方类居中补成正方形，宽幅类保留比例。脚本：`scripts/build_concept_icons.py`，输出 `site/assets/concept-icons/`。
- 尽可能为所有可识别实体配图标。

## 4. 11 色系

| # | 色系 | 基色 HEX | 实体 |
| --- | --- | --- | --- |
| 1 | 主权国家 · 赤陶暖红 | `#d9806a` | 国家（前置 3 字 TAG 等宽徽标 + 国名，不放小国旗） |
| 2 | 地理与自然 · 青松鼠尾草绿 | `#7fb08a` | 地域 `state.png`、战略区域 `active_interest.png`、地理区域 `maplist_btn.png`、地区特质 `state-traits/*` |
| 3 | 产业与贸易 · 红铜暖琥珀 | `#d9985a` | 建筑/建筑组、生产方式/组、商品、名贵商品、公司、公司特许权 |
| 4 | 制度与法令 · 古典黄铜金 | `#cfb15e` | 法律、法律修正案、机构 `schools.png`、法令 `decree_*` |
| 5 | 内政派系 · 皇家靛蓝 | `#8f95e0` | 利益集团、集团风味、**利益集团特质**、政党、政党风味、政治运动 |
| 6 | 外交与国际 · 深海青 | `#62b4bd` | 国家集团 `all_powerblocs.png`、条约/条款 `diplomatic_treaties.png`、外交行动、附属国类型 |
| 7 | 科技 · 青瓷天蓝 | `#7eb6dc` | 生产/军事/社会科技 |
| 8 | 军事与动员 · 战地橄榄军绿 | `#9aa65a` | 陆军兵种、海军舰型（宽图标）、动员选项 |
| 9 | 思潮与角色 · 烟熏梅紫 | `#b58bbd` | 意识形态、角色特质、史实角色（统一 `character.png`） |
| 10 | 人文与社会 · 暖藕荷丁香 | `#c79aa9` | 文化（本土盾 `state_homelands.png`）、文化特质/组（五瓣花 `culture_icon.png`）、宗教、人群职业、姓名池 |
| 11 | 叙事、目标与系统 · 羊皮纸暖灰 | `#b9ae96` | 日志、事件（优先用脚本自身 `icon`）、决议、成就、状态修正、DLC |

特殊约定：法令/动员选项用各自真实图标，严禁误用 `decree_lens_option.png`；暂无独立详情页的实体渲染为同款胶囊 + 悬停气泡，不挂死链；已有路由的实体同时支持悬停与点击。

## 4.1 全站统一归类、属性/状态层与三类特例（2026-12-02 增补）

全站样式实装位置：`site/styles/theme-palette.css`（按 `styles.css` 最后加载层统一覆盖并同步至 VC 站）。

1. **全站游戏实体胶囊**：全站所有游戏实体胶囊（含列表、详情页与解读器）通过 `data-concept-kind` 与语义类名统一映射至 `--pdx-c1` … `--pdx-c11`，采用同一配色公式（背景基色 `alpha 0.16`、边框 `1px solid` 基色 `alpha 0.37`、文字色为基色与暖白 `#eee8dd` 约 `55%` 混合；可点击链接悬停时提升为背景 `alpha 0.28`、边框 `alpha 0.7`、文字 `#fff8e6`）。
2. **属性 / 状态标签层**：非独立游戏实体的属性、分类、状态标签统一使用低饱和度中性灰底（`rgba(185, 174, 150, 0.12)`、边框 `rgba(185, 174, 150, 0.28)`、文字 `#dcd6c8`，不带图标）；仅少数状态保留高辨识语义色：
   - `开局`（`.pill.good`）：语义绿 `#78b37c`
   - `重大统一 / 次要统一`（`.pill.warn`）与 `MAPI`（`.pill.tag-mapi`）：语义琥珀 `#d9b56a`
   - `彩蛋 / 特殊 / 双传承`（`.pill.special` / `.pill.tag-special` / `.pill.tag-dual`）：语义紫红 `#c97b8b`
   - VC 变更（`.tag-vc`）与近期版本更新（`.tag-recent-update` / `.tag-recent-added` / `.tag-recent-adjusted`）保持独立高辨识色。
3. **三类「对应页面保留专用色、其他页面归 11 色系」特例**：
   - **文化传承 / 语言 / 传统**：在国家页（`country`）与文化页（`culture`）保留三色区分——传承归 ⑩ 暖藕荷丁香 `#c79aa9`、语言用柔苍青 `#78a8b0`、传统用枯草橄榄 `#a2a96e`（组级 `tag-heritage-group` / `tag-language-group` 边框 `alpha 0.54`、背景 `alpha 0.22`、字重 `700`）；在其他页面统一归 **⑩ 暖藕荷丁香**。
   - **利益集团特质 3 档好感**：在利益集团页（`interest-group`）与国家页（`country`）保留红/绿/黄极性色（`tag-ig-trait-1` 负向红、`tag-ig-trait-2` 正向绿、`tag-ig-trait-3` 高好感琥珀金）；在其他页面统一归 **⑤ 皇家靛蓝**。
   - **意识形态法律 5 级立场**：在意识形态页（`ideology`）与法律页（`law`）保留红/绿/黄极性色（`stance-strongly-approve` ～ `stance-strongly-disapprove`）；在其他页面统一归 **④ 古典黄铜金**。
4. **事件 11 个主题标签**：已从事件板块前端（筛选栏、列表卡片、详情页）移除，事件卡片与详情页仅保留 `隐藏事件` 与 `VC 新增/调整` 标记。

## 5. 解读器容器：骨架 C + 纯图标三切换

- 外层为与 `dl.field-grid` 同构的 8px 圆角深炭色双栏表：左栏固定宽度分节名，右栏 16px 条件列表。
- 公司分节顺序：**潜在条件（potential）→ 可获得条件（attainable）→ 成立条件（possible）**，有则第 4 行「名贵商品解锁条件」。
- 卡片右上角三个纯图标页签（`site/assets/lucide/icons/`）+ 复制按钮：

| 视图 | 图标 | 中文标签 | 英文标签 |
| --- | --- | --- | --- |
| 默认 | `book-open-check.svg` | 纯中文解读 | Plain-language explanation |
| 左源码带行号 / 右逐块解读 | `columns-2.svg` | 注释交错 | Interleaved annotations |
| 原始脚本 | `code-xml.svg` | 纯原始脚本 | Raw script |
| 复制当前视图 | `copy.svg` | 复制 | Copy |

## 6. 权重卡片 W2

用于政党 `join_weight`，后续意识形态权重、决议/公司 AI 倾向共用：

- 顶部一行基础值（如 `-5 基础值`）。
- 每个修正项一张 8px 圆角卡片：**第一行** 加粗数值（纯字色，不加底框）+ 官方 `desc` 名称；**第二行** 从最左顶格分点列出压平后的触发条件。
- 数值色仅三种：正向 `#8fd196`、负向或 `<1` 乘数 `#eb8c83`、基础值/中性/翻倍乘数 `#eee8dd`。

## 7. 语义压平规则

引入 `rootScope`（`country` / `state` / `interest_group`）追踪主语；单层作用域壳压平为单句；单项 `NOT` 转自然否定句；同类 `OR/NOR`（连续 `has_ideology`、建筑、法律、文化等）合并为胶囊流；无法压平的真实多分支才嵌套；未知键保留代码兜底，绝不吞字段。术语对齐官方简体中文本地化。
