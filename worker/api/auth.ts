/**
 * Better Auth, mounted at /api/auth/*: email and password, and Google,
 * Apple and WeChat when their keys are set (env.ts). Sessions are cookies
 * (`dazi.session_token`), stored in D1.
 */
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { captcha, customSession, genericOAuth } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import * as schema from "../db/schema";
import { getAppleClientSecret } from "./apple";
import { passwordResetCooldownId, releaseSend } from "./cooldown";
import { sendResetPasswordEmail, sendVerificationEmail } from "./email";
import {
  type Env,
  getSiteUrl,
  isAppleEnabled,
  isGoogleEnabled,
  isTurnstileEnabled,
  isWechatEnabled,
} from "./env";
import { hashPassword, verifyPassword } from "./password";
import { isPlaceholderEmail, wechatProvider } from "./wechat";

/** A sign-in method of the user, as the client names it. */
export type SessionMethod = { id: string; email: string | null };

/** Better Auth's provider id for a password. */
/** Better Auth's cookie names: `dazi.session_token`, and on https
 * `__Secure-dazi.session_token`. */
export const COOKIE_PREFIX = "dazi";

export const PASSWORD_PROVIDER_ID = "credential";

export type Db = ReturnType<typeof createDb>;

// oxlint-disable-next-line explicit-function-return-type
export function createDb(env: Env) {
  return drizzle(env.DB, { schema });
}

/** What GET /api/auth/get-session adds for the client: the user's
 * username (null until they pick one) and sign-in methods; a WeChat
 * placeholder email reads as no email. */
async function sessionExtras(
  db: Db,
  user: { id: string; email: string; emailVerified: boolean },
): Promise<{
  email: string | null;
  emailVerified: boolean;
  profile: { name: string } | null;
  methods: SessionMethod[];
}> {
  const [profile, accounts] = await Promise.all([
    db
      .select({ name: schema.users.username })
      .from(schema.users)
      .where(eq(schema.users.id, user.id))
      .get(),
    db
      .select({ providerId: schema.authAccounts.providerId })
      .from(schema.authAccounts)
      .where(eq(schema.authAccounts.userId, user.id))
      .all(),
  ]);
  const hidden = isPlaceholderEmail(user.email);
  const email = hidden ? null : user.email;
  return {
    email,
    // nothing to verify for an address that isn't used
    emailVerified: hidden || user.emailVerified,
    profile: profile ?? null,
    methods: accounts.map(({ providerId }) =>
      providerId === PASSWORD_PROVIDER_ID
        ? { id: "password", email }
        : { id: providerId, email: null },
    ),
  };
}

// oxlint-disable-next-line explicit-function-return-type
async function createAuth(env: Env) {
  const db = createDb(env);

  const socialProviders: Record<string, unknown> = {};
  if (isGoogleEnabled(env)) {
    socialProviders["google"] = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      prompt: "select_account",
    };
  }
  if (isAppleEnabled(env)) {
    socialProviders["apple"] = {
      clientId: env.APPLE_CLIENT_ID,
      clientSecret: await getAppleClientSecret({
        APPLE_CLIENT_ID: env.APPLE_CLIENT_ID as string,
        APPLE_TEAM_ID: env.APPLE_TEAM_ID as string,
        APPLE_KEY_ID: env.APPLE_KEY_ID as string,
        APPLE_PRIVATE_KEY: env.APPLE_PRIVATE_KEY as string,
      }),
    };
  }

  return betterAuth({
    appName: "打字赢",
    baseURL: getSiteUrl(env),
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.authUsers,
        session: schema.authSessions,
        account: schema.authAccounts,
        verification: schema.authVerifications,
      },
    }),
    emailAndPassword: {
      enabled: true,
      // the client's rules (NewPasswordSchema): 8–64, mixed
      minPasswordLength: 8,
      maxPasswordLength: 64,
      autoSignIn: true,
      // sign in works before verifying; the client asks to verify
      requireEmailVerification: false,
      password: { hash: hashPassword, verify: verifyPassword },
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        if (isPlaceholderEmail(user.email)) return;
        try {
          await sendResetPasswordEmail(env, user.email, token);
        } catch (e) {
          // not sent: the address may ask again at once. Better Auth logs
          // the error and answers as sent, so the claim is given back here
          await releaseSend(db, await passwordResetCooldownId(user.email));
          throw e;
        }
      },
    },
    emailVerification: {
      // the client asks for it after sign up (GET /api/users/verificationEmail)
      sendOnSignUp: false,
      expiresIn: 60 * 60,
      sendVerificationEmail: async ({ user, token }) => {
        if (isPlaceholderEmail(user.email)) return;
        await sendVerificationEmail(env, user.email, token);
      },
    },
    socialProviders,
    account: {
      accountLinking: {
        enabled: true,
        // these verify the email they report: signing in with one links it
        // to the account with that email
        trustedProviders: ["google", "apple"],
        // a signed in user linking a method by hand (WeChat users have no
        // email to match)
        allowDifferentEmails: true,
      },
    },
    user: { deleteUser: { enabled: true } },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    // Apple posts its callback (response_mode=form_post)
    trustedOrigins: isAppleEnabled(env) ? ["https://appleid.apple.com"] : [],
    advanced: { cookiePrefix: COOKIE_PREFIX },
    // verification emails go through GET /api/users/verificationEmail,
    // which allows one a minute
    // sent through /api/users (once a minute), never directly
    disabledPaths: ["/send-verification-email", "/request-password-reset"],
    telemetry: { enabled: false },
    plugins: [
      ...(isWechatEnabled(env)
        ? [
            genericOAuth({
              config: [
                wechatProvider({
                  WECHAT_APP_ID: env.WECHAT_APP_ID as string,
                  WECHAT_APP_SECRET: env.WECHAT_APP_SECRET as string,
                }),
              ],
            }),
          ]
        : []),
      ...(isTurnstileEnabled(env)
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: env.TURNSTILE_SECRET_KEY as string,
              // sign in stays captcha free, as before
              endpoints: ["/sign-up/email", "/request-password-reset"],
            }),
          ]
        : []),
      customSession(async ({ user, session }) => {
        const extras = await sessionExtras(db, user);
        return {
          session,
          user: {
            ...user,
            email: extras.email,
            emailVerified: extras.emailVerified,
          },
          profile: extras.profile,
          methods: extras.methods,
        };
      }),
    ],
  });
}

export type Auth = Awaited<ReturnType<typeof createAuth>>;

/** One Better Auth per isolate, rebuilt daily (the Apple client secret is
 * signed when it's built). */
const instances = new WeakMap<Env, { auth: Promise<Auth>; builtAt: number }>();
const REBUILD_AFTER_MS = 12 * 60 * 60 * 1000;

export async function getAuth(env: Env): Promise<Auth> {
  const now = Date.now();
  const existing = instances.get(env);
  if (existing !== undefined && now - existing.builtAt < REBUILD_AFTER_MS) {
    return existing.auth;
  }
  const auth = createAuth(env);
  instances.set(env, { auth, builtAt: now });
  // a failed build (bad Apple key) is retried by the next request
  auth.catch(() => instances.delete(env));
  return auth;
}
