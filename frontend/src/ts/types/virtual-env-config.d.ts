export type EnvConfig = {
  backendUrl: string;
  /** no backend configured: accounts, leaderboards and other online features are off */
  offline: boolean;
  isDevelopment: boolean;
  clientVersion: string;
  /** languages with a quotes file (static/quotes); undefined: not known */
  quoteLanguages?: string[];
  /** Cloudflare Turnstile; empty: no captcha (the server checks none) */
  turnstileSiteKey: string;
  quickLoginEmail: string | undefined;
  quickLoginPassword: string | undefined;
};

declare module "virtual:env-config" {
  export const envConfig: EnvConfig;
}
