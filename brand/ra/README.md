# RA 站点品牌图标

此目录保存 RA历史时间线（Realism AI History Line）人物资料站使用的固定图标源文件。`scripts/build_realism_ai_character_site.mjs` 在重建时优先把这里的图标文件复制到 `site/ra/assets/brand/`。

设计定稿（复古降饱和三色 × 象牙金内框镶嵌）：
- 外环黑墨：`#191716`
- 内框三色横条（复古降饱和，裁切在象牙金内框之内）：`#191716` / `#B54A24` / `#CC922B`
- 单线内框：`#E8D8B8`（象牙金）
- 文字填充：`#FFF9EC`（暖白）
- 文字描边：`#151311`（深墨黑，`paint-order: stroke fill`，圆角连接）

大尺寸（512、192、180）使用三行 `Vic3 / Data / Base`，小尺寸（64、48、32、16）使用单字 `V`。若以后要调整图标，可手工编辑这里的文件；也可以单独运行 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build_brand_icons.ps1 -Variant ra`，确认输出后再同步或重建站点。
