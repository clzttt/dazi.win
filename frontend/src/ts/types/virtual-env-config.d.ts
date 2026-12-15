export type EnvConfig = {
  backendUrl: string;
  /** no backend configured: accounts, leaderboards and other online features are off */
  offline: boolean;
  isDevelopment: boolean;
  clientVersion: string;
  recaptchaSiteKey: string;
  quickLoginEmail: string | undefined;
  quickLoginPassword: string | undefined;
};

declare module "virtual:env-config" {
  export const envConfig: EnvConfig;
}
