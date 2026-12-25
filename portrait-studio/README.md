# Vicdata Historical Portrait Studio v2

纯 Python CLI 离线历史角色肖像抓图与打包工具，面向《维多利亚 3》（1.15.x）与 Victorian Century（VC）。

## 子命令

1. `scan`：扫描 `common/character_templates/` 与 `common/dna_data/`，按 `dna_key` 去重并生成 `roster.json`。
2. `gen-mod`：根据 `roster.json`（及可选 `overrides.json`）生成临时辅助 Mod 到本地 `Victoria 3/mod/` 目录。
3. `capture`：校验 `1920x1080` 客户区、读取 14 格二进制像素条闭环抓图并保存原始 PNG。
4. `pack`：编码 `640x800` 详情半身像 WebP、`160x160` 头部缩略图 WebP、`portraits-index.json` 与 `10x10` 拼图审图大图。
