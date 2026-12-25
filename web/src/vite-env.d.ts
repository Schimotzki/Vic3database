/// <reference types="vite/client" />

declare module "@legacy-app/economy-calc.js" {
  import type { EconomyCalcApi } from "@/core/domain/economy-engine";
  const api: EconomyCalcApi;
  export default api;
}

declare module "@legacy-app/company-solver-core.js" {
  const api: Record<string, unknown>;
  export default api;
}
