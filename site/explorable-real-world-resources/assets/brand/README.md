# VC 站点品牌图标

此目录保存 Victorian Century 站点使用的固定图标源文件。`scripts/build_victorian_century_site.mjs` 在重建时仅把这里的文件复制到独立站 `assets/brand/`，再发布到 `site/vc/assets/brand/`；不会重新生成图标。

大尺寸（512、192、180）使用三行 `Vic3 / Data / Base`，小尺寸（64、48、32、16）使用单字 `V`。若以后要调整图标，可手工编辑这里的文件；也可以单独运行 `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build_brand_icons.ps1 -Variant vc`，确认输出后再重建站点。
