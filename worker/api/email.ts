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

const SITE = { name: "dazi.win", url: "https://dazi.win" };
const SUPPORT = "support@dazi.win";
const FONTS =
  "-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";
/** The site's logo, as on the site (no SVG: Gmail drops it). Where images
 * are off its dark rounded square still shows. */
const LOGO = `${SITE.url}/images/favicon/android-chrome-192x192.png`;

/** A link styled in place: clients (Gmail) otherwise color links their own
 * blue, and link bare addresses (dazi.win) by themselves. */
const link = (href: string, text: string, style: string): string =>
  `<a href="${escapeHtml(href)}" style="${style}">${escapeHtml(text)}</a>`;

/**
 * One action, one button, on a white card: tables and inline styles only
 * (no SVG, no stylesheet), so Gmail, Apple Mail and QQ Mail show it alike.
 * The text version says the same, the link in full.
 */
function actionEmail(options: {
  to: string;
  subject: string;
  /** the inbox preview: what the email is for */
  preheader: string;
  title: string;
  /** what to do; `target` is the button, or the link in the text version */
  intro: (target: string) => string;
  action: string;
  link: string;
  outro: string;
}): Email {
  const { to, subject, preheader, title, intro, action, outro } = options;
  const footerText = `由 ${BRAND} (${SITE.name}) 自动发送 · 如有疑问请联系 ${SUPPORT}`;
  const text = [
    title,
    intro("链接"),
    `${action}：${options.link}`,
    outro,
    `—\n${footerText}`,
  ].join("\n\n");

  const muted = "color:#6b7280;text-decoration:underline";
  const footer = [
    `由 ${BRAND} (`,
    link(SITE.url, SITE.name, "color:#9ca3af;text-decoration:none"),
    ") 自动发送 · 如有疑问请联系 ",
    link(`mailto:${SUPPORT}`, SUPPORT, muted),
  ].join("");
  // after the preheader: keeps the card's text out of the preview
  const previewStop = "&#847;&zwnj;&nbsp;".repeat(40);
  const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:32px 16px;background:#ffffff;font-family:${FONTS}">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}${previewStop}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:500px;margin:0 auto;background:#ffffff;border:1px solid #eaecf0;border-radius:12px;border-collapse:separate">
      <tr>
        <td style="padding:36px 32px">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td width="28" height="28" style="vertical-align:middle"><img src="${LOGO}" width="28" height="28" alt="" style="display:block;width:28px;height:28px;border:0;border-radius:6px;background:#333a45"></td>
              <td style="vertical-align:middle;padding-left:10px;font-size:18px;font-weight:700;color:#111827">${BRAND}</td>
              <td style="vertical-align:middle;padding-left:8px;font-size:13px;color:#9ca3af">${link(SITE.url, SITE.name, "color:#9ca3af;text-decoration:none")}</td>
            </tr>
          </table>
          <h1 style="font-size:20px;font-weight:600;color:#111827;margin:24px 0 12px">${escapeHtml(title)}</h1>
          <p style="font-size:15px;line-height:1.75;color:#4b5563;margin:0 0 24px">${escapeHtml(intro("按钮"))}</p>
          ${link(options.link, action, "display:inline-block;padding:12px 28px;border-radius:8px;background:#e83e72;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none")}
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;border-collapse:separate">
            <tr>
              <td style="background:#f9fafb;border:1px solid #f0f1f4;border-radius:8px;padding:12px 14px;font-size:12px;line-height:1.6;color:#6b7280">按钮无法点击时，请复制以下链接到浏览器打开：<br>${link(options.link, options.link, "color:#6b7280;text-decoration:underline;word-break:break-all;font-size:12px")}</td>
            </tr>
          </table>
          <p style="font-size:13px;line-height:1.7;color:#6b7280;margin:16px 0 0">${escapeHtml(outro)}</p>
          <div style="border-top:1px solid #f0f1f4;margin-top:28px;padding-top:16px;font-size:12px;line-height:1.6;color:#9ca3af">${footer}</div>
        </td>
      </tr>
    </table>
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
      preheader: "点击按钮验证你的邮箱地址，链接 1 小时内有效。",
      title: "验证你的邮箱",
      intro: (target) =>
        `欢迎来到${BRAND}！请点击下方${target}验证你的邮箱地址。`,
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
      preheader: "点击按钮设置新密码，链接 1 小时内有效。",
      title: "重置你的密码",
      intro: (target) =>
        `我们收到了重置密码的请求。请点击下方${target}设置新密码。`,
      action: "重置密码",
      link: handlerLink(env, "resetPassword", token),
      outro:
        "链接 1 小时内有效。如果你没有申请重置密码，请忽略这封邮件，你的密码不会改变。",
    }),
  );
}
