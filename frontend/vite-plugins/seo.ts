/**
 * Search engine and AI agent output, built from the Markdown in `content/`
 * (see content/README.md):
 *
 * - app routes (`/`, `/about`, …): one HTML file per route, cloned from the
 *   built index.html, with the route's own head (title, canonical, Open
 *   Graph, JSON-LD) and its content prerendered in `#prerender`, so crawlers
 *   that run no JavaScript (Baidu, most AI crawlers, SEO checkers) see real
 *   text. The app removes `#prerender` when it boots.
 * - guides (`/guide/…`): standalone static pages.
 * - a Markdown copy of every page, `sitemap.xml`, `llms.txt` and
 *   `llms-full.txt`.
 * - `virtual:seo-content`: the home page text, also shown below the test.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Marked } from "marked";
import type { Plugin } from "vite";
import { ANALYTICS_TAGS } from "./google-tag";

// CommonJS without named exports for Node, which loads this file directly
const { compressToURI } = createRequire(import.meta.url)(
  "lz-ts",
) as typeof import("lz-ts");

const SITE = "https://dazi.win";
const SITE_NAME = "打字赢";
const REPO_URL = "https://github.com/clzttt/dazi.win";
const OG_IMAGE = `${SITE}/images/social.png`;
const LOGO = `${SITE}/images/icons/general_icon_x512.png`;
const CONTENT_DIR = path.resolve(__dirname, "../content");
const VIRTUAL_ID = "virtual:seo-content";
const META_ID = "virtual:seo-meta";

/** Static pages outside `content/`, for the sitemap and llms.txt. */
const LEGAL_PAGES = [
  {
    path: "/privacy-policy",
    nav: "隐私政策",
    // true offline and online (the policy covers accounts)
    description:
      "不登录时设置和成绩只保存在浏览器本地；注册账号和购买会员后的数据收集、存储、导出与删除说明。",
    updated: "2026-12-19",
  },
  {
    path: "/terms-of-service",
    nav: "服务条款",
    description:
      "使用打字赢的条款与免责说明，以及 Pro 会员的付费、续费与退款规则。",
    updated: "2026-12-16",
  },
  {
    path: "/security-policy",
    nav: "安全政策",
    description: "如何向打字赢报告安全漏洞。",
    updated: "2026-12-16",
  },
];

type SeoPage = {
  path: string;
  kind: "app" | "guide";
  nav: string;
  title: string;
  description: string;
  published: string;
  updated: string;
  noindex: boolean;
  /** App page whose prerendered text shows while the app loads. */
  preview: boolean;
  /** Position in lists (llms.txt, related guides); lower first. */
  order: number;
  h1: string;
  /** Markdown body, without the frontmatter. */
  markdown: string;
  faq: { question: string; answer: string }[];
  file: string;
};

function parseFrontmatter(
  source: string,
  file: string,
): [Record<string, string>, string] {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(source);
  if (!match) throw new Error(`${file}: missing frontmatter`);
  const data: Record<string, string> = {};
  for (const line of (match[1] as string).split("\n")) {
    const i = line.indexOf(":");
    if (i === -1) continue;
    data[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return [data, source.slice(match[0].length)];
}

/** Markdown inline syntax to plain text (FAQ answers in JSON-LD). */
function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

function extractFaq(markdown: string): SeoPage["faq"] {
  const section = /^## 常见问题\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(markdown);
  if (!section) return [];
  return (section[1] as string)
    .split(/^### /m)
    .slice(1)
    .map((block) => {
      const [question = "", ...rest] = block.split("\n");
      return { question: question.trim(), answer: plainText(rest.join("\n")) };
    })
    .filter((it) => it.question !== "" && it.answer !== "");
}

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.name.endsWith(".md") && entry.name !== "README.md"
      ? [full]
      : [];
  });
}

/**
 * The text for one kind of build: `<!-- online -->` … `<!-- /online -->`
 * is only in online builds (accounts), `<!-- offline -->` …
 * `<!-- /offline -->` only in offline ones. Each marker on its own line.
 */
function forMode(markdown: string, online: boolean, file: string): string {
  const [keep, drop] = online ? ["online", "offline"] : ["offline", "online"];
  const text = markdown
    .replace(
      new RegExp(`^<!-- ${drop} -->\\n[\\s\\S]*?^<!-- /${drop} -->\\n`, "gm"),
      "",
    )
    .replace(new RegExp(`^<!-- /?${keep} -->\\n`, "gm"), "");
  if (/<!-- \/?(online|offline) -->/.test(text)) {
    throw new Error(`${file}: unmatched online/offline marker`);
  }
  return text;
}

/** The content pages, as an online or an offline build shows them: an
 * `onlineOnly` page (/pricing) isn't in offline builds at all. */
function loadPages(online: boolean): SeoPage[] {
  const pages = walk(CONTENT_DIR).flatMap((file): SeoPage[] => {
    const [data, markdown] = parseFrontmatter(
      forMode(fs.readFileSync(file, "utf8"), online, file),
      file,
    );
    if (data["onlineOnly"] === "true" && !online) return [];
    for (const key of [
      "path",
      "kind",
      "nav",
      "title",
      "description",
      "updated",
    ]) {
      if (data[key] === undefined || data[key] === "") {
        throw new Error(`${file}: frontmatter "${key}" is missing`);
      }
    }
    const h1 = /^# (.+)$/m.exec(markdown)?.[1];
    if (h1 === undefined) throw new Error(`${file}: no "# " heading`);
    return [
      {
        path: data["path"] as string,
        kind: data["kind"] === "guide" ? "guide" : "app",
        nav: data["nav"] as string,
        title: data["title"] as string,
        description: data["description"] as string,
        published: data["published"] ?? (data["updated"] as string),
        updated: data["updated"] as string,
        noindex: data["noindex"] === "true",
        preview: data["preview"] === "true",
        order: Number(data["order"] ?? 99),
        h1,
        markdown,
        faq: extractFaq(markdown),
        file,
      },
    ];
  });
  // home first, then by `order`, then by path: stable output
  const rank = (page: SeoPage): number => (page.path === "/" ? -1 : page.order);
  return pages.sort(
    (a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path),
  );
}

const escapeHtml = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const pageUrl = (pagePath: string): string =>
  pagePath === "/" ? `${SITE}/` : `${SITE}${pagePath}`;

/** Where the Markdown copy of a page is served. */
const markdownPath = (pagePath: string): string =>
  pagePath === "/" ? "/index.md" : `${pagePath}.md`;

/** The HTML file a page is written to, relative to the build output. */
const htmlFile = (pagePath: string): string =>
  pagePath === "/" ? "index.html" : `${pagePath.slice(1)}.html`;

/**
 * A practice text cut into what the test shows as words, each typed with a
 * space after it: clauses for Chinese (it has no spaces), words otherwise.
 */
function practiceWords(text: string, language: string): string[] {
  const spaced = language.startsWith("chinese")
    ? text.replace(/\s+/g, "").replace(/[，。！？；：…—]+[”’）》]*/g, "$& ")
    : text;
  return spaced.trim().split(/\s+/);
}

/** Opens the test with `text`: a shared test settings link, in the format of
 * src/ts/url-actions/actions/test-settings.ts. */
function practiceLink(text: string, language: string): string {
  const words = practiceWords(text, language);
  const customText = {
    text: words,
    mode: "repeat",
    limit: { mode: "word", value: words.length },
    pipeDelimiter: false,
  };
  const settings = [
    "custom",
    null,
    customText,
    false, // punctuation
    false, // numbers
    language,
    null,
    null,
  ];
  return `/?testSettings=${compressToURI(JSON.stringify(settings))}`;
}

const PRACTICE_LANG = /^practice (\w+)$/;

const markdownParser = new Marked({
  gfm: true,
  useNewRenderer: true,
  renderer: {
    // ```practice <language>: a text with a link to type it in the test
    code({ text, lang }) {
      const language = PRACTICE_LANG.exec(lang ?? "")?.[1];
      if (language === undefined) return false;
      const paragraphs = text
        .split(/\n+/)
        .map((it) => `<p>${escapeHtml(it)}</p>`)
        .join("");
      return (
        `<blockquote class="practice">${paragraphs}</blockquote>` +
        // nofollow: every link is the home page again
        `<p><a href="${practiceLink(text, language)}" rel="nofollow">用这篇练习</a></p>`
      );
    },
  },
});

/** Markdown to HTML; external links open in a new tab. */
function renderMarkdown(markdown: string): string {
  const html = markdownParser.parse(markdown, { async: false }) as string;
  return html.replace(
    /<a href="(https?:\/\/(?!dazi\.win)[^"]+)"/g,
    '<a href="$1" target="_blank" rel="noopener"',
  );
}

function formatDate(date: string): string {
  const [y, m, d] = date.split("-");
  return `${y} 年 ${Number(m)} 月 ${Number(d)} 日`;
}

// schema.org ----------------------------------------------------------------

const organization = {
  "@type": "Organization",
  "@id": `${SITE}/#organization`,
  name: SITE_NAME,
  alternateName: "dazi.win",
  url: `${SITE}/`,
  logo: { "@type": "ImageObject", url: LOGO, width: 512, height: 512 },
  sameAs: [REPO_URL],
};

/** What the site is, as an online (accounts, Pro) or an offline build has it.
 * Both builds may show ads (AdSense), so neither says it has none. */
const website = (online: boolean): object => ({
  "@type": "WebSite",
  "@id": `${SITE}/#website`,
  url: `${SITE}/`,
  name: SITE_NAME,
  alternateName: ["dazi.win", "打字赢 dazi.win"],
  description: online
    ? "在线打字速度测试与打字练习网站：核心打字测试免费，不登录即可使用，注册账号可云端同步成绩并参与全球排行榜。"
    : "免费的在线打字速度测试与打字练习网站，无需注册，设置和成绩只保存在浏览器本地。",
  inLanguage: "zh-CN",
  publisher: { "@id": `${SITE}/#organization` },
});

const webApplication = (online: boolean): object => ({
  "@type": "WebApplication",
  "@id": `${SITE}/#app`,
  name: SITE_NAME,
  alternateName: "dazi.win",
  url: `${SITE}/`,
  description:
    "在线打字速度测试：实时显示 WPM、字/分和准确率，支持英文、简体中文、繁体中文、拼音和代码词库。",
  applicationCategory: "EducationalApplication",
  applicationSubCategory: "打字测试",
  operatingSystem: "Windows, macOS, Linux, ChromeOS, Android, iOS",
  browserRequirements: "需要启用 JavaScript 的现代浏览器",
  inLanguage: "zh-CN",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "CNY" },
  featureList: [
    "时间、单词、名句、禅模式和自定义文本测试",
    "实时显示 WPM、字/分和准确率",
    "英文、简体中文、繁体中文、拼音和 100 多种语言词库",
    "数十种编程语言词库",
    "上百款主题、多种字体、音效和屏幕键盘",
    ...(online
      ? [
          "不登录时成绩保存在浏览器本地，可导出备份",
          "注册账号后成绩、设置、标签和预设云端同步，参与全球排行榜",
          "可选 Pro 会员：更大的云端成绩空间、更多标签与预设、页面不含广告",
        ]
      : ["无需账户，设置和成绩只保存在浏览器本地，可导出备份"]),
  ],
  screenshot: OG_IMAGE,
  license: "https://www.gnu.org/licenses/gpl-3.0.html",
  isBasedOn: "https://github.com/monkeytypegame/monkeytype",
  publisher: { "@id": `${SITE}/#organization` },
});

function breadcrumb(page: SeoPage, pages: SeoPage[]): object | undefined {
  if (page.path === "/") return undefined;
  const trail = [{ name: "首页", url: pageUrl("/") }];
  if (page.path.startsWith("/guide/")) {
    const hub = pages.find((it) => it.path === "/guide");
    if (hub) trail.push({ name: hub.nav, url: pageUrl(hub.path) });
  }
  trail.push({ name: page.nav, url: pageUrl(page.path) });
  return {
    "@type": "BreadcrumbList",
    "@id": `${pageUrl(page.path)}#breadcrumb`,
    itemListElement: trail.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

function jsonLd(page: SeoPage, pages: SeoPage[], online = false): string {
  const url = pageUrl(page.path);
  const crumbs = breadcrumb(page, pages);
  const webPage: Record<string, unknown> = {
    "@type":
      page.path === "/about"
        ? "AboutPage"
        : page.path === "/guide"
          ? "CollectionPage"
          : "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: page.title,
    description: page.description,
    inLanguage: "zh-CN",
    isPartOf: { "@id": `${SITE}/#website` },
    primaryImageOfPage: {
      "@type": "ImageObject",
      url: OG_IMAGE,
      width: 1200,
      height: 630,
    },
    datePublished: page.published,
    dateModified: page.updated,
    ...(crumbs ? { breadcrumb: { "@id": `${url}#breadcrumb` } } : {}),
    ...(page.path === "/" ? { mainEntity: { "@id": `${SITE}/#app` } } : {}),
  };
  const graph: object[] = [webPage, organization];
  if (page.path === "/") graph.push(website(online), webApplication(online));
  if (crumbs) graph.push(crumbs);
  if (page.kind === "guide" && page.path !== "/guide") {
    graph.push({
      "@type": "Article",
      "@id": `${url}#article`,
      headline: page.h1,
      description: page.description,
      image: OG_IMAGE,
      inLanguage: "zh-CN",
      datePublished: page.published,
      dateModified: page.updated,
      author: { "@id": `${SITE}/#organization` },
      publisher: { "@id": `${SITE}/#organization` },
      mainEntityOfPage: { "@id": `${url}#webpage` },
    });
  }
  if (page.faq.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      mainEntity: page.faq.map((it) => ({
        "@type": "Question",
        name: it.question,
        acceptedAnswer: { "@type": "Answer", text: it.answer },
      })),
    });
  }
  // "<" can't end the script early once escaped
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": graph,
  }).replaceAll("<", "\\u003c");
}

// html ----------------------------------------------------------------------

function headTags(page: SeoPage, pages: SeoPage[], online: boolean): string {
  const url = pageUrl(page.path);
  const robots = page.noindex
    ? "noindex,follow"
    : "index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1";
  const tags = [
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    `<meta name="robots" content="${robots}">`,
    `<link rel="canonical" href="${url}">`,
    `<link rel="alternate" type="text/markdown" href="${SITE}${markdownPath(page.path)}" title="Markdown">`,
    `<meta name="applicable-device" content="pc,mobile">`,
    `<meta http-equiv="Cache-Control" content="no-transform">`,
    `<meta http-equiv="Cache-Control" content="no-siteapp">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:locale" content="zh_CN">`,
    `<meta property="og:type" content="${page.kind === "guide" && page.path !== "/guide" ? "article" : "website"}">`,
    `<meta property="og:title" content="${escapeHtml(page.title)}">`,
    `<meta property="og:description" content="${escapeHtml(page.description)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${OG_IMAGE}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="打字赢：极简、可定制的在线打字测试">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escapeHtml(page.title)}">`,
    `<meta name="twitter:description" content="${escapeHtml(page.description)}">`,
    `<meta name="twitter:image" content="${OG_IMAGE}">`,
    `<script type="application/ld+json">${jsonLd(page, pages, online)}</script>`,
  ];
  if (page.kind === "guide" && page.path !== "/guide") {
    tags.push(
      `<meta property="article:published_time" content="${page.published}">`,
      `<meta property="article:modified_time" content="${page.updated}">`,
    );
  }
  return tags.join("");
}

const guides = (pages: SeoPage[]): SeoPage[] =>
  pages.filter((it) => it.kind === "guide" && it.path !== "/guide");

function siteNav(pages: SeoPage[]): string {
  const links = [
    `<a href="/">打字测试</a>`,
    `<a href="/guide">打字教程</a>`,
    ...guides(pages).map(
      (it) => `<a href="${it.path}">${escapeHtml(it.nav)}</a>`,
    ),
    `<a href="/about">关于</a>`,
    `<a href="/settings">设置</a>`,
  ];
  return `<nav aria-label="站点导航">${links.join(" · ")}</nav>`;
}

function siteFooter(): string {
  const links = [
    `<a href="/">打字测试</a>`,
    `<a href="/guide">打字教程</a>`,
    `<a href="/about">关于</a>`,
    `<a href="/privacy-policy">隐私</a>`,
    `<a href="/terms-of-service">条款</a>`,
    `<a href="/security-policy">安全</a>`,
    `<a href="${REPO_URL}" target="_blank" rel="noopener">源代码</a>`,
    `<a href="mailto:support@dazi.win">support@dazi.win</a>`,
  ];
  return `<footer><p>${links.join(" · ")}</p><p>© 2026 打字赢（dazi.win） · 以 GPL-3.0 许可证开源</p></footer>`;
}

/**
 * The crawler-facing copy of an app route, removed when the app boots. A
 * preview page shows it while the app loads (index.html styles it).
 */
function prerenderBlock(page: SeoPage, pages: SeoPage[]): string {
  const preview = page.preview ? " data-preview" : "";
  return (
    `<div id="prerender"${preview}><header><p><a href="/">打字赢（dazi.win）</a></p>${siteNav(pages)}</header>` +
    `<main>${renderMarkdown(page.markdown)}</main>${siteFooter()}</div>`
  );
}

/** Head tags the template carries that the page's own tags replace. */
const REPLACED_HEAD_TAG =
  /<title>[\s\S]*?<\/title>|<meta\s+(?:name|property)="(?:description|keywords|author|name|image|robots|og:[^"]+|twitter:[^"]+)"[^>]*>/g;

function renderAppPage(
  shell: string,
  page: SeoPage,
  pages: SeoPage[],
  online = false,
): string {
  const html = shell
    .replace(REPLACED_HEAD_TAG, "")
    .replace("</head>", `${headTags(page, pages, online)}</head>`)
    .replace(
      /<body([^>]*)>/,
      (body) => `${body}${prerenderBlock(page, pages)}`,
    );
  if (!html.includes('<div id="prerender"')) {
    throw new Error(`seo: could not prerender ${page.path}`);
  }
  return html;
}

const GUIDE_CSS = `
:root{color-scheme:dark}
body{justify-content:center!important;display:flex!important}
#app{max-width:52rem;width:100%;padding:2rem 1.5rem 4rem;box-sizing:border-box}
.site-header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem;font-size:2.3rem;line-height:2.3rem}
#logo .icon .mark{width:2.5rem;aspect-ratio:1;background:var(--main-color);mask:url(/images/logo-mark.svg) center/contain no-repeat;-webkit-mask:url(/images/logo-mark.svg) center/contain no-repeat}
.site-nav{display:flex;gap:1.25rem;font-size:1rem;line-height:1.5}
.site-nav a,.breadcrumb a,footer a{color:var(--sub-color);text-decoration:none}
.site-nav a:hover,.breadcrumb a:hover,footer a:hover{color:var(--text-color)}
.breadcrumb ol{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;padding:0;margin:2.5rem 0 0;font-size:.85rem;color:var(--sub-color)}
.breadcrumb li+li::before{content:"/";margin-right:.5rem}
main{color:var(--text-color);line-height:1.85;font-size:1rem;font-family:Nunito,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif}
main h1{color:var(--main-color);font-size:2rem;line-height:1.35;font-weight:400;margin:1rem 0 1.5rem}
main h2{color:var(--main-color);font-size:1.35rem;font-weight:400;margin:2.5rem 0 .75rem}
main h3{color:var(--text-color);font-size:1.05rem;margin:1.5rem 0 .5rem}
main a{color:var(--main-color)}
main strong{color:var(--text-color)}
main table{border-collapse:collapse;width:100%;margin:1rem 0;font-size:.95rem}
main th,main td{border:1px solid var(--sub-alt-color);padding:.5rem .75rem;text-align:left;vertical-align:top}
main th{background:var(--sub-alt-color);font-weight:400;color:var(--text-color)}
main pre{background:var(--sub-alt-color);padding:1rem;border-radius:.5rem;overflow-x:auto}
main code,main pre{font-family:'Roboto Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
main ul,main ol{padding-left:1.5rem}
main .practice{margin:1rem 0;padding:.25rem 1.25rem;border-left:3px solid var(--sub-alt-color)}
.updated{color:var(--sub-color);font-size:.85rem;margin-top:2.5rem}
.related{margin-top:3rem;padding-top:1.5rem;border-top:1px solid var(--sub-alt-color)}
.related h2{margin-top:0}
.cta{margin:2.5rem 0}
.cta a{display:inline-block;background:var(--main-color);color:var(--bg-color);padding:.75rem 1.5rem;border-radius:.5rem;text-decoration:none}
.cta a:hover{background:var(--text-color)}
footer{margin-top:4rem;color:var(--sub-color);font-size:.85rem;line-height:1.8}
@media (max-width:640px){.site-header{font-size:1.8rem}main h1{font-size:1.6rem}main table{font-size:.85rem}main th,main td{padding:.4rem}}
`.replace(/\n/g, "");

function renderGuidePage(
  page: SeoPage,
  pages: SeoPage[],
  stylesheet: string,
  online = false,
): string {
  const isHub = page.path === "/guide";
  const crumbs = isHub
    ? `<li><a href="/">首页</a></li><li aria-current="page">${escapeHtml(page.nav)}</li>`
    : `<li><a href="/">首页</a></li><li><a href="/guide">打字教程</a></li><li aria-current="page">${escapeHtml(page.nav)}</li>`;
  const related = isHub
    ? ""
    : `<aside class="related" aria-labelledby="related-title"><h2 id="related-title">更多打字教程</h2><ul>${guides(
        pages,
      )
        .filter((it) => it.path !== page.path)
        .map((it) => `<li><a href="${it.path}">${escapeHtml(it.h1)}</a></li>`)
        .join("")}</ul></aside>`;
  return [
    `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">`,
    `<meta name="viewport" content="width=device-width,initial-scale=1">`,
    headTags(page, pages, online),
    `<meta name="theme-color" content="#333a45">`,
    `<link rel="icon" type="image/x-icon" sizes="32x32" href="/images/favicon/favicon.ico">`,
    `<link rel="icon" type="image/svg+xml" href="/images/favicon/favicon.svg">`,
    `<link rel="apple-touch-icon" sizes="180x180" href="/images/favicon/apple-touch-icon.png">`,
    `<link rel="manifest" href="/manifest.json">`,
    `<link rel="stylesheet" href="${stylesheet}">`,
    online ? PAUSE_ADS_IF_AD_FREE : "",
    `<script async src="${ADSENSE_SRC}" crossorigin="anonymous"></script>`,
    ANALYTICS_TAGS,
    `<style>${GUIDE_CSS}</style></head><body>`,
    `<div id="app" class="content-grid">`,
    `<header class="site-header"><a id="logo" href="/"><div class="icon"><div class="mark"></div></div><div class="text">打字赢 <span style="color:var(--main-color)">打字教程</span></div></a>`,
    `<nav class="site-nav" aria-label="主导航"><a href="/">打字测试</a><a href="/guide">打字教程</a><a href="/about">关于</a></nav></header>`,
    `<nav class="breadcrumb" aria-label="当前位置"><ol>${crumbs}</ol></nav>`,
    `<main><article>${renderMarkdown(page.markdown)}`,
    `<p class="updated">更新于 <time datetime="${page.updated}">${formatDate(page.updated)}</time></p></article>`,
    `<p class="cta"><a href="/">开始打字测试</a></p>${related}</main>`,
    siteFooter().replace("<footer>", '<footer class="site-footer">'),
    `</div></body></html>`,
  ].join("");
}

// text outputs --------------------------------------------------------------

/** A page as Markdown for agents, with absolute links. */
function renderMarkdownCopy(page: SeoPage): string {
  const body = page.markdown.trim().replace(/\]\(\//g, `](${SITE}/`);
  return (
    `---\ntitle: ${page.title}\ndescription: ${page.description}\n` +
    `url: ${pageUrl(page.path)}\nupdated: ${page.updated}\n---\n\n${body}\n\n---\n\n` +
    `来源：[${SITE_NAME}（dazi.win）](${pageUrl(page.path)}) · 更新于 ${page.updated}\n`
  );
}

function renderSitemap(pages: SeoPage[]): string {
  const entries = [
    ...pages
      .filter((it) => !it.noindex)
      .map((it) => ({ path: it.path, updated: it.updated })),
    ...LEGAL_PAGES,
  ];
  const urls = entries.map(
    (it) =>
      `  <url>\n    <loc>${pageUrl(it.path)}</loc>\n    <lastmod>${it.updated}</lastmod>\n  </url>\n`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("")}</urlset>\n`;
}

/** `online`: an accounts build, see `forMode`. */
function renderLlmsTxt(pages: SeoPage[], online = false): string {
  const line = (
    it: { path: string; nav: string; description: string },
    md = true,
  ): string =>
    `- [${it.nav}](${md ? `${SITE}${markdownPath(it.path)}` : pageUrl(it.path)}): ${it.description}`;
  const app = pages.filter((it) => it.kind === "app" && !it.noindex);
  return [
    `# 打字赢（dazi.win）`,
    ``,
    online
      ? `> 打字赢是在线打字速度测试网站（https://dazi.win/），界面为简体中文，核心打字测试免费。打开即可测试，实时显示 WPM、字/分和准确率，支持英文、简体中文、繁体中文、拼音、100 多种语言和数十种编程语言词库。不登录时设置和成绩保存在用户浏览器本地；注册账号后可把成绩、设置、标签和预设同步到云端，参与全球排行榜；另有可选的 Pro 会员（更大的云端成绩空间、更多标签与预设、页面不含广告）。`
      : `> 打字赢是免费的在线打字速度测试网站（https://dazi.win/），界面为简体中文。打开即可测试，实时显示 WPM、字/分和准确率，支持英文、简体中文、繁体中文、拼音、100 多种语言和数十种编程语言词库。没有账户系统，设置和成绩只保存在用户浏览器本地。`,
    ``,
    `- 测试模式：时间（15/30/60/120 秒）、单词（10/25/50/100 个）、名句、禅模式、自定义文本。`,
    `- WPM = 正确单词中的字符数（含空格）÷ 5 ÷ 用时（分钟），英文、拼音等字母词库都按此计算。中文词库（简体中文、繁体中文）默认使用字/分（cpm），只统计实际打出的汉字、标点和数字，不含词与词之间的空格。`,
    `- 快捷键：任意页面按 Tab 立即回到首页并重新开始；Esc 打开命令行搜索设置。`,
    `- 基于开源项目 Monkeytype 修改，GPL-3.0 许可证，源代码：${REPO_URL}`,
    `- 每个页面都有 Markdown 版本：在网址后加 .md（首页为 /index.md），或请求时带 Accept: text/markdown。`,
    ``,
    `## 页面`,
    ``,
    ...app.map((it) => line(it)),
    ``,
    `## 打字教程`,
    ``,
    ...pages.filter((it) => it.kind === "guide").map((it) => line(it)),
    ``,
    `## Optional`,
    ``,
    ...LEGAL_PAGES.map((it) => line(it, false)),
    `- [源代码](${REPO_URL}): GitHub 仓库，GPL-3.0`,
    `- [全部内容](${SITE}/llms-full.txt): 以上所有页面的 Markdown 合集`,
    ``,
  ].join("\n");
}

function renderLlmsFull(pages: SeoPage[]): string {
  return pages
    .filter((it) => !it.noindex)
    .map((it) => renderMarkdownCopy(it))
    .join("\n\n");
}

// ads -----------------------------------------------------------------------

/** AdSense's script (also in src/index.html): Auto ads once approved. */
const ADSENSE_SRC =
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7042973247834092";

/** Online builds: no ads for Pro (src/ts/integrations/ad-free.ts). The app
 * pages load AdSense paused, the app resumes it once the visitor is known not
 * to be Pro. */
const PAUSE_ADS =
  "<script>(window.adsbygoogle=window.adsbygoogle||[]).pauseAdRequests=1</script>";

/** The guide pages don't run the app: paused if this browser last saw a Pro
 * user (the app keeps `adFree` in localStorage). */
const PAUSE_ADS_IF_AD_FREE =
  '<script>try{if(localStorage.getItem("adFree")==="1")(window.adsbygoogle=window.adsbygoogle||[]).pauseAdRequests=1}catch(e){}</script>';

/** The app shell with AdSense paused before its script loads. */
function pauseAppAds(html: string): string {
  const script =
    /<script\s+async\s+src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/;
  if (!script.test(html)) return html;
  return html.replace(script, (tag) => `${PAUSE_ADS}\n    ${tag}`);
}

// plugin --------------------------------------------------------------------

/** `online`: an accounts build (BACKEND_URL set), see `forMode`. */
export function seo({ online }: { online: boolean }): Plugin {
  let outDir = "";
  return {
    name: "dazi-seo",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml(html) {
      return online ? pauseAppAds(html) : html;
    },
    resolveId(id) {
      return id === VIRTUAL_ID || id === META_ID ? `\0${id}` : undefined;
    },
    load(id) {
      if (id === `\0${META_ID}`) {
        const pages = loadPages(online).filter((it) => it.kind === "app");
        for (const page of pages) this.addWatchFile(page.file);
        const meta = Object.fromEntries(
          pages.map((it) => [
            it.path,
            {
              title: it.title,
              description: it.description,
              canonical: pageUrl(it.path),
            },
          ]),
        );
        return `export const pageMeta = ${JSON.stringify(meta)};`;
      }
      if (id !== `\0${VIRTUAL_ID}`) return undefined;
      const home = loadPages(online).find((it) => it.path === "/");
      if (!home) throw new Error("seo: content/index.md is missing");
      this.addWatchFile(home.file);
      return `export const homeHtml = ${JSON.stringify(renderMarkdown(home.markdown))};`;
    },
    closeBundle() {
      // vite runs closeBundle in dev too, with no output
      const shellFile = path.join(outDir, "index.html");
      if (!fs.existsSync(shellFile)) return;
      const shell = fs.readFileSync(shellFile, "utf8");
      if (shell.includes('<div id="prerender"')) return; // already done
      const stylesheet = /href="(\/css\/standalone[^"]+\.css)"/.exec(
        fs.readFileSync(path.join(outDir, "privacy-policy.html"), "utf8"),
      )?.[1];
      if (stylesheet === undefined) {
        throw new Error("seo: standalone stylesheet not found");
      }

      const pages = loadPages(online);
      const write = (file: string, content: string): void => {
        const full = path.join(outDir, file);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, content);
      };
      for (const page of pages) {
        write(
          htmlFile(page.path),
          page.kind === "app"
            ? renderAppPage(shell, page, pages, online)
            : renderGuidePage(page, pages, stylesheet, online),
        );
        write(markdownPath(page.path).slice(1), renderMarkdownCopy(page));
      }
      // vite skips dot folders in static/
      fs.cpSync(
        path.resolve(__dirname, "../static/.well-known"),
        path.join(outDir, ".well-known"),
        {
          recursive: true,
        },
      );
      write("sitemap.xml", renderSitemap(pages));
      write("llms.txt", renderLlmsTxt(pages, online));
      write("llms-full.txt", renderLlmsFull(pages));
    },
  };
}

export const __testing = {
  forMode,
  pauseAppAds,
  loadPages,
  renderAppPage,
  renderGuidePage,
  renderMarkdownCopy,
  renderSitemap,
  renderLlmsTxt,
  renderLlmsFull,
  jsonLd,
  practiceLink,
  practiceWords,
};
