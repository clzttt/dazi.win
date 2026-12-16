/**
 * Account emails, in Chinese: through Resend's HTTP API when
 * `RESEND_API_KEY` is set, else logged to the console (local development).
 */
import { type Env, getSiteUrl, isSet } from "./env";

type Email = { to: string; subject: string; text: string; html: string };

const BRAND = "打字赢";

async function send(env: Env, email: Email): Promise<void> {
  if (!isSet(env.RESEND_API_KEY)) {
    console.log(
      `[email] RESEND_API_KEY not set, not sent. To: ${email.to}\n${email.subject}\n${email.text}`,
    );
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: isSet(env.EMAIL_FROM)
        ? env.EMAIL_FROM
        : `${BRAND} <noreply@dazi.win>`,
      to: [email.to],
      subject: email.subject,
      text: email.text,
      html: email.html,
    }),
  });
  if (!response.ok) {
    throw new Error(
      `Resend failed (${response.status}): ${await response.text()}`,
    );
  }
}

const escapeHtml = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** One action, one button; the link also as text for clients without
 * HTML. */
function actionEmail(options: {
  to: string;
  subject: string;
  intro: string;
  action: string;
  link: string;
  outro: string;
}): Email {
  const { to, subject, intro, action, link, outro } = options;
  const text = `${intro}\n\n${action}：${link}\n\n${outro}\n\n— ${BRAND} dazi.win`;
  const html = `<!doctype html>
<html lang="zh-CN">
  <body style="margin:0;padding:32px 16px;background:#333a45;font-family:Nunito,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;color:#e9ecf0">
    <div style="max-width:480px;margin:0 auto">
      <div style="font-size:24px;font-weight:700;color:#f44c7f;margin-bottom:24px">${BRAND}</div>
      <p style="font-size:16px;line-height:1.75;margin:0 0 24px">${escapeHtml(intro)}</p>
      <a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#f44c7f;color:#333a45;font-weight:700;text-decoration:none">${escapeHtml(action)}</a>
      <p style="font-size:13px;line-height:1.75;color:#939eae;margin:24px 0 0">按钮无法点击时，请复制以下链接到浏览器打开：<br><span style="word-break:break-all">${escapeHtml(link)}</span></p>
      <p style="font-size:13px;line-height:1.75;color:#939eae;margin:16px 0 0">${escapeHtml(outro)}</p>
    </div>
  </body>
</html>`;
  return { to, subject, text, html };
}

/** The page that finishes an email action: frontend/src/email-handler.html. */
function handlerLink(env: Env, mode: string, token: string): string {
  const url = new URL("/email-handler", getSiteUrl(env));
  url.searchParams.set("mode", mode);
  url.searchParams.set("oobCode", token);
  return url.toString();
}

export async function sendVerificationEmail(
  env: Env,
  to: string,
  token: string,
): Promise<void> {
  await send(
    env,
    actionEmail({
      to,
      subject: `验证你的${BRAND}邮箱`,
      intro: `欢迎来到${BRAND}！请点击下方按钮验证你的邮箱地址。`,
      action: "验证邮箱",
      link: handlerLink(env, "verifyEmail", token),
      outro: "链接 1 小时内有效。如果这不是你的操作，请忽略这封邮件。",
    }),
  );
}

export async function sendResetPasswordEmail(
  env: Env,
  to: string,
  token: string,
): Promise<void> {
  await send(
    env,
    actionEmail({
      to,
      subject: `重置你的${BRAND}密码`,
      intro: "我们收到了重置密码的请求。请点击下方按钮设置新密码。",
      action: "重置密码",
      link: handlerLink(env, "resetPassword", token),
      outro:
        "链接 1 小时内有效。如果你没有申请重置密码，请忽略这封邮件，你的密码不会改变。",
    }),
  );
}
