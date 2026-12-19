/**
 * The auth provider for dazi.win's own API (worker/api: Better Auth on
 * /api/auth/*). Sessions are an httpOnly cookie on the same origin, so
 * there's no token to hand the API: requests carry the cookie.
 *
 * - methods: the ones the server offers (GET /api/auth/providers), read
 *   before auth starts
 * - third parties sign in by redirecting; the user comes back signed in,
 *   and `init` reports them (`isNewUser` until they pick a username)
 */
import { envConfig } from "virtual:env-config";

import { setCaptchaSiteKey } from "../../states/captcha";
import {
  AuthError,
  type AuthErrorCode,
  type AuthMethodInfo,
  type AuthProvider,
  type AuthUser,
  isPasswordMethod,
} from "./types";
import { tr } from "../../i18n";

const METHODS: Record<string, AuthMethodInfo> = {
  password: {
    id: "password",
    display: tr("邮箱密码", "email and password"),
    fa: { icon: "fa-lock" },
  },
  google: {
    id: "google",
    display: "Google",
    fa: { variant: "brand", icon: "fa-google" },
  },
  apple: {
    id: "apple",
    display: "Apple",
    fa: { variant: "brand", icon: "fa-apple" },
  },
  wechat: {
    id: "wechat",
    display: tr("微信", "WeChat"),
    fa: { variant: "brand", icon: "fa-weixin" },
  },
};

/** Better Auth's id for a password. */
const PASSWORD_PROVIDER_ID = "credential";

/** GET /api/auth/get-session (the server adds `profile` and `methods`). */
type Session = {
  user: { id: string; email: string | null; emailVerified: boolean };
  /** null: signed in, but no username yet */
  profile: { name: string } | null;
  methods: { id: string; email: string | null }[];
} | null;

type ErrorBody = { code?: string; message?: string };

const authUrl = (path: string): string => `${envConfig.backendUrl}/auth${path}`;

type Answer = { ok: boolean; status: number; body: unknown };

async function call(
  path: string,
  options: { body?: unknown; headers?: Record<string, string> } = {},
): Promise<Answer> {
  const response = await fetch(authUrl(path), {
    method: options.body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(options.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
      ...options.headers,
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  const body: unknown = text === "" ? null : JSON.parse(text);
  return { ok: response.ok, status: response.status, body };
}

const errorBody = (answer: Answer): ErrorBody | null =>
  typeof answer.body === "object" ? answer.body : null;

/** Better Auth's error codes, as the client's and in Chinese. */
function toAuthError(answer: Answer): AuthError {
  const { status } = answer;
  const body = errorBody(answer);
  const code = body?.code ?? "";
  const known: Record<string, [AuthErrorCode, string]> = {
    INVALID_EMAIL_OR_PASSWORD: [
      "invalidCredential",
      tr("邮箱或密码错误", "Incorrect email or password"),
    ],
    INVALID_PASSWORD: ["wrongPassword", tr("密码错误", "Incorrect password")],
    USER_ALREADY_EXISTS: [
      "emailInUse",
      tr("该邮箱已被注册", "Email already in use"),
    ],
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: [
      "emailInUse",
      tr("该邮箱已被注册", "Email already in use"),
    ],
    INVALID_EMAIL: ["unknown", tr("邮箱格式不正确", "Invalid email")],
    PASSWORD_TOO_SHORT: [
      "unknown",
      tr("密码至少 8 位", "Password must be at least 8 characters"),
    ],
    PASSWORD_TOO_LONG: [
      "unknown",
      tr("密码最多 64 位", "Password must be at most 64 characters"),
    ],
    MISSING_RESPONSE: [
      "unknown",
      tr("请先完成人机验证", "Please complete the captcha"),
    ],
    VERIFICATION_FAILED: [
      "unknown",
      tr("人机验证未通过，请重试", "Captcha failed, please try again"),
    ],
    FAILED_TO_UNLINK_LAST_ACCOUNT: [
      "unknown",
      tr(
        "至少要保留一种登录方式",
        "You need to keep at least one sign in method",
      ),
    ],
    ACCOUNT_NOT_FOUND: [
      "unknown",
      tr("没有找到这种登录方式", "Sign in method not found"),
    ],
    SESSION_EXPIRED: [
      "unknown",
      tr("登录已过期，请重新登录", "Session expired, please sign in again"),
    ],
    SESSION_NOT_FRESH: [
      "sessionNotFresh",
      tr(
        "登录已超过 24 小时，请重新登录验证后再试",
        "You signed in over 24 hours ago, please sign in again and retry",
      ),
    ],
  };
  const match = known[code];
  if (match !== undefined) return new AuthError(match[0], match[1]);
  if (status === 429) {
    return new AuthError(
      "unknown",
      tr("操作太频繁，请稍后再试", "Too many requests, please try again later"),
    );
  }
  return new AuthError(
    "unknown",
    body?.message ?? tr(`请求失败（${status}）`, `Request failed (${status})`),
  );
}

async function getSession(): Promise<Session> {
  const response = await call("/get-session");
  if (!response.ok) throw toAuthError(response);
  return (response.body ?? null) as Session;
}

function toAuthUser(session: Session): AuthUser | null {
  if (session === null) return null;
  return {
    uid: session.user.id,
    email: session.user.email,
    emailVerified: session.user.emailVerified,
    methods: session.methods,
  };
}

/** Goes to a third party's sign in page; resolves never (the page
 * unloads). */
async function redirectTo(
  path: "/sign-in/social" | "/link-social",
  provider: string,
  callbackPath: string,
): Promise<never> {
  const origin = window.location.origin;
  const response = await call(path, {
    body: {
      provider,
      callbackURL: `${origin}${callbackPath}`,
      errorCallbackURL: `${origin}/login`,
    },
  });
  const url = (response.body as { url?: unknown } | null)?.url;
  if (!response.ok || typeof url !== "string") throw toAuthError(response);
  window.location.assign(url);
  return new Promise<never>(() => {
    // the page unloads
  });
}

/** The sign-in methods the server offers: none when it can't say. */
async function loadMethodIds(): Promise<string[]> {
  try {
    const response = await call("/providers");
    if (response.ok && Array.isArray(response.body)) {
      return response.body.filter((it) => typeof it === "string");
    }
  } catch (e) {
    console.error("Failed to load sign-in methods", e);
  }
  return [];
}

/** The captcha's site key, from the server (states/captcha.ts): when it
 * can't say, the built in one stays. */
async function loadCaptchaSiteKey(): Promise<void> {
  try {
    const response = await call("/captcha");
    const siteKey = (response.body as { siteKey?: unknown } | null)?.siteKey;
    if (response.ok && typeof siteKey === "string") setCaptchaSiteKey(siteKey);
  } catch (e) {
    console.error("Failed to load the captcha's site key", e);
  }
}

/**
 * The provider, with the methods the server offers (and the captcha's site
 * key). Starts loading the
 * session at once, so `init` rarely waits.
 */
export async function createDaziAuthProvider(): Promise<AuthProvider> {
  const sessionLoad = getSession();
  // init reports a failed load; don't let it be unhandled before then
  sessionLoad.catch(() => undefined);

  const [methodIds] = await Promise.all([
    loadMethodIds(),
    loadCaptchaSiteKey(),
  ]);
  const methods = methodIds
    .map((id) => METHODS[id])
    .filter((it) => it !== undefined);

  let user: AuthUser | null = null;
  let onUserChange: ((user: AuthUser | null) => void) | undefined;

  const reload = async (): Promise<Session> => {
    const session = await getSession();
    user = toAuthUser(session);
    return session;
  };

  return {
    methods,

    async init(listener) {
      onUserChange = listener;
      const session = await sessionLoad;
      user = toAuthUser(session);
      if (session === null) {
        listener(null);
        return;
      }
      listener(user, { isNewUser: session.profile === null });
    },

    getUser: () => user,

    getToken: async () => null,

    async signIn(options) {
      if (!isPasswordMethod(options)) {
        return redirectTo("/sign-in/social", options.method, "/");
      }
      const response = await call("/sign-in/email", {
        body: {
          email: options.email,
          password: options.password,
          rememberMe: options.rememberMe,
        },
      });
      if (!response.ok) throw toAuthError(response);
      const session = await reload();
      if (user === null) {
        throw new AuthError(
          "unknown",
          tr("登录失败，请重试", "Sign in failed, please try again"),
        );
      }
      return { user, isNewUser: session?.profile === null };
    },

    async createUser({ email, password, name, captcha }) {
      const response = await call("/sign-up/email", {
        body: { email, password, name },
        headers:
          captcha === undefined || captcha === ""
            ? {}
            : { "x-captcha-response": captcha },
      });
      if (!response.ok) throw toAuthError(response);
      await reload();
      if (user === null) {
        throw new AuthError(
          "unknown",
          tr("注册失败，请重试", "Sign up failed, please try again"),
        );
      }
      return user;
    },

    async deleteUser() {
      const response = await call("/delete-user", { body: {} });
      if (!response.ok) throw toAuthError(response);
      user = null;
    },

    async signOut() {
      await call("/sign-out", { body: {} });
      user = null;
      onUserChange?.(null);
    },

    async reauthenticate(options) {
      if (!isPasswordMethod(options)) {
        // back on this page (and tab), signed in again
        await redirectTo(
          "/sign-in/social",
          options.method,
          window.location.pathname + window.location.search,
        );
        return;
      }
      const email = user?.email;
      if (email === undefined || email === null) {
        throw new AuthError(
          "invalidCredential",
          tr("该账号没有设置密码", "This account has no password"),
        );
      }
      const response = await call("/sign-in/email", {
        body: { email, password: options.password },
      });
      if (!response.ok) {
        const error = toAuthError(response);
        throw error.code === "invalidCredential"
          ? new AuthError("wrongPassword", tr("密码错误", "Incorrect password"))
          : error;
      }
      await reload();
    },

    async addMethod(options) {
      if (isPasswordMethod(options)) {
        throw new AuthError(
          "unknown",
          tr(
            "暂不支持在这里设置密码：请退出后用「忘记密码」为账号邮箱设置密码",
            'Setting a password here isn\'t supported yet: sign out and use "forgot password" to set one for your account email',
          ),
        );
      }
      return redirectTo(
        "/link-social",
        options.method,
        window.location.pathname,
      );
    },

    async removeMethod(method) {
      const response = await call("/unlink-account", {
        body: {
          providerId: method === "password" ? PASSWORD_PROVIDER_ID : method,
        },
      });
      if (!response.ok) throw toAuthError(response);
      await reload();
    },
  };
}
