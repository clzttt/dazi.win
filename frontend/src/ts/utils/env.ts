import { envConfig } from "virtual:env-config";

export function isOfflineMode(): boolean {
  return envConfig.offline;
}

export function isDevEnvironment(): boolean {
  return envConfig.isDevelopment;
}
