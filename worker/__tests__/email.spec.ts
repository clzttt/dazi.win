import { afterEach, describe, expect, it, vi } from "vitest";

import { sendResetPasswordEmail, sendVerificationEmail } from "../api/email";
import type { Env } from "../api/env";

type Sent = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
};

/** Sends through a stubbed Resend; the email it got. */
async function capture(
  send: (env: Env, to: string, token: string) => Promise<void>,
): Promise<Sent> {
  const resend = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ id: "email" }),
  );
  vi.stubGlobal("fetch", resend);
  const env = {
    BETTER_AUTH_URL: "https://dazi.win",
    RESEND_API_KEY: "re_test",
  } as Env;
  await send(env, "tester@example.com", "tok.en");
  expect(resend).toHaveBeenCalledTimes(1);
  const [url, init] = resend.mock.calls[0] as [string, RequestInit];
  expect(url).toBe("https://api.resend.com/emails");
  return JSON.parse(init.body as string) as Sent;
}

describe("account emails", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("verifies an email on a white card", async () => {
    const email = await capture(sendVerificationEmail);
    const link =
      "https://dazi.win/email-handler?mode=verifyEmail&oobCode=tok.en";
    const href = link.replace("&", "&amp;");
    expect(email).toMatchObject({
      from: "打字赢 <noreply@dazi.win>",
      to: ["tester@example.com"],
      subject: "验证你的打字赢邮箱",
    });
    const { html } = email;

    // the inbox preview, hidden in the email
    expect(html).toMatch(
      /<div style="display:none;max-height:0;overflow:hidden;opacity:0">点击按钮验证你的邮箱地址，链接 1 小时内有效。/,
    );
    expect(html).toContain(
      '<body style="margin:0;padding:32px 16px;background:#ffffff;',
    );
    expect(html).toContain(
      "max-width:500px;margin:0 auto;background:#ffffff;border:1px solid #eaecf0;border-radius:12px",
    );
    // the site's logo: a PNG on the site, never SVG
    expect([...html.matchAll(/<img [^>]*>/g)].map(([img]) => img)).toEqual([
      '<img src="https://dazi.win/images/favicon/android-chrome-192x192.png" width="28" height="28" alt="" style="display:block;width:28px;height:28px;border:0;border-radius:6px;background:#333a45">',
    ]);
    expect(html).not.toMatch(/<svg/);
    expect(html).toContain(">验证你的邮箱</h1>");
    expect(html).toContain("请点击下方按钮验证你的邮箱地址。");
    // the button and the link below it, both styled in place
    expect(html).toContain(
      `<a href="${href}" style="display:inline-block;padding:12px 28px;border-radius:8px;background:#e83e72;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">验证邮箱</a>`,
    );
    expect(html).toContain(
      `<a href="${href}" style="color:#6b7280;text-decoration:underline;word-break:break-all;font-size:12px">${href}</a>`,
    );
    expect(html).toContain(
      '<a href="mailto:support@dazi.win" style="color:#6b7280;text-decoration:underline">support@dazi.win</a>',
    );
    // every link has its own color: none left to the client's blue
    for (const [anchor] of html.matchAll(/<a [^>]*>/g)) {
      expect(anchor).toMatch(/style="[^"]*color:#/);
    }
  });

  it("says it all in the text version, the link in full", async () => {
    const { text } = await capture(sendResetPasswordEmail);
    expect(text).toBe(
      [
        "重置你的密码",
        "我们收到了重置密码的请求。请点击下方链接设置新密码。",
        "重置密码：https://dazi.win/email-handler?mode=resetPassword&oobCode=tok.en",
        "链接 1 小时内有效。如果你没有申请重置密码，请忽略这封邮件，你的密码不会改变。",
        "—\n由 打字赢 (dazi.win) 自动发送 · 如有疑问请联系 support@dazi.win",
      ].join("\n\n"),
    );
  });

  it("resets a password with its own preview and title", async () => {
    const { subject, html } = await capture(sendResetPasswordEmail);
    expect(subject).toBe("重置你的打字赢密码");
    expect(html).toContain(
      'opacity:0">点击按钮设置新密码，链接 1 小时内有效。',
    );
    expect(html).toContain(">重置你的密码</h1>");
    expect(html).toContain(">重置密码</a>");
  });
});
