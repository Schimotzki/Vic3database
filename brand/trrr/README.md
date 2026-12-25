# Tech&Res × 真实资源兼容包 站点品牌图标

此目录保存 Tech&Res × 真实资源兼容包（`site/tr-rr-compat/`）使用的固定图标源文件。`scripts/build_tr_rr_compat_site.py` 在重建时优先把这里的图标文件复制到 `site/tr-rr-compat/assets/brand/`。

设计定稿（方案 B2：深锰矿紫 × 哑光钛金框 × 冷紫白字）：
- 底色 / 外环深锰矿紫：`#262138`
- 单线内框哑光钛金：`#C59E52`
- 文字填充冷紫白：`#F2F0F5`
- 文字描边高亮：`#FFFFFF`（`paint-order: stroke fill`）

大尺寸（512、192、180）使用三行 `Vic3 / Data / Base`，小尺寸（64、48、32、16）使用单字 `V`。若以后要调整图标，可单独运行 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build_brand_icons.ps1 -Variant trrr`，确认输出后再同步或重建站点。
