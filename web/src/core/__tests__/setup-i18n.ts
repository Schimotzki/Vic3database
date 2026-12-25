import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { SUPPORTED_LOCALES } from "../locales-config";
import { registerActiveUiMessages } from "../i18n";

const localesDir = path.resolve(__dirname, "../../../../site/locales");

for (const loc of SUPPORTED_LOCALES) {
  const filePath = path.join(localesDir, `ui.${loc}.js`);
  if (!fs.existsSync(filePath)) continue;
  try {
    const sandbox: Record<string, unknown> = { window: {} };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(fs.readFileSync(filePath, "utf8"), sandbox, { filename: filePath });
    const dict = (sandbox.VICDATA_UI_LOCALES as Record<string, { messages?: Record<string, string> }> | undefined)?.[loc]?.messages;
    if (dict) {
      registerActiveUiMessages(loc, dict);
    }
  } catch {
    // Ignore optional test setup load errors
  }
}
