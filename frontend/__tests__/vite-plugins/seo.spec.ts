import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { readUrlAction } from "../../src/ts/url-actions/action";
import { testSettingsAction } from "../../src/ts/url-actions/actions/test-settings";
import { __testing, seo } from "../../vite-plugins/seo";

//mock modules to avoid dependencies
vi.mock("../../src/ts/test/test-logic", () => ({
  restartTest: vi.fn(),
}));

const {
  forMode,
  loadPages,
  renderAppPage,
  pauseAppAds,
  renderGuidePage,
  renderMarkdownCopy,
  renderSitemap,
  renderLlmsTxt,
  jsonLd,
  practiceLink,
  practiceWords,
} = __testing;

const pages = loadPages(false);
type Page = ReturnType<typeof loadPages>[number];

/** Every page of either build, once (online-only pages included). */
const allPages = [
  ...new Map(
    [...loadPages(false), ...loadPages(true)].map((it) => [it.path, it]),
  ).values(),
];

const GUIDES = [
  "/guide/wpm",
  "/guide/typing-speed",
  "/guide/touch-typing",
  "/guide/chinese-typing",
  "/guide/pinyin-typing",
  "/guide/wubi-typing",
  "/guide/kids-typing",
  "/guide/code-typing",
  "/guide/typing-articles",
];

/** The site paths a page's Markdown links to. */
const links = (markdown: string): string[] =>
  [...markdown.matchAll(/\]\((\/[^)#]*)/g)].map((it) => it[1] as string);

const page = (path: string): Page => {
  const found = pages.find((it) => it.path === path);
  if (found === undefined) throw new Error(`no page ${path}`);
  return found;
};

const SHELL =
  '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">' +
  "<title>old</title>" +
  '<meta name="description" content="old">' +
  '<meta property="og:title" content="old">' +
  '<meta name="twitter:card" content="old">' +
  '<link rel="stylesheet" href="/css/a.css"></head>' +
  '<body class="loading"><script type="module" src="/js/a.js"></script></body></html>';

const count = (text: string, search: RegExp): number =>
  text.match(search)?.length ?? 0;

describe("seo content", () => {
  it("has the home page first and unique paths", () => {
    expect(pages[0]?.path).toBe("/");
    expect(new Set(pages.map((it) => it.path)).size).toBe(pages.length);
  });

  it.each(allPages.map((it) => [it.path, it] as const))(
    "%s has a usable title and description",
    (_path, it) => {
      // what Baidu and Google show without cutting it off (CJK)
      expect(it.title.length).toBeLessThanOrEqual(40);
      expect(it.description.length).toBeGreaterThanOrEqual(40);
      expect(it.description.length).toBeLessThanOrEqual(100);
      expect(it.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(count(it.markdown, /^# /gm)).toBe(1);
    },
  );

  it("has the guides, in order, each with a short FAQ", () => {
    expect(
      pages
        .filter((it) => it.kind === "guide" && it.path !== "/guide")
        .map((it) => it.path),
    ).toEqual(GUIDES);
    for (const guide of GUIDES) {
      const faq = page(guide).faq.length;
      expect(faq, guide).toBeGreaterThanOrEqual(3);
      expect(faq, guide).toBeLessThanOrEqual(4);
    }
  });

  it.each([false, true])(
    "links every guide from the home page and the hub (online: %s)",
    (mode) => {
      const list = loadPages(mode);
      const find = (path: string): Page =>
        list.find((it) => it.path === path) as Page;
      const home = links(find("/").markdown);
      expect(home).toContain("/guide");
      const hub = links(find("/guide").markdown);
      for (const guide of GUIDES) {
        expect(home, guide).toContain(guide);
        expect(hub, guide).toContain(guide);
      }
    },
  );

  it("links each guide to related guides in its text", () => {
    for (const guide of GUIDES) {
      const related = new Set(
        links(page(guide).markdown).filter(
          (it) => it.startsWith("/guide/") && it !== guide,
        ),
      );
      expect(related.size, guide).toBeGreaterThanOrEqual(2);
    }
  });

  it("links only to pages that exist", () => {
    const known = new Set([
      ...allPages.map((it) => it.path),
      "/privacy-policy",
      "/terms-of-service",
      "/security-policy",
    ]);
    for (const it of allPages) {
      for (const link of links(it.markdown)) {
        expect(known.has(link), `${it.path} -> ${link}`).toBe(true);
      }
    }
  });

  it("reads FAQ sections", () => {
    const faq = page("/guide/wpm").faq;
    expect(faq.length).toBeGreaterThan(2);
    expect(faq[0]?.question).toBe("WPM 和 KPM 有什么区别？");
    // links and emphasis become plain text
    expect(faq.at(-1)?.answer).toContain("打字速度标准");
    expect(faq.at(-1)?.answer).not.toContain("](");
  });
});

describe("online and offline text", () => {
  const online = loadPages(true);
  const homeFaq = (list: Page[]): string =>
    list
      .find((it) => it.path === "/")
      ?.faq.find((it) => it.question.includes("上传"))?.answer ?? "";

  it("keeps one variant and drops the markers", () => {
    const text =
      "a\n<!-- offline -->\nno accounts\n<!-- /offline -->\n" +
      "<!-- online -->\naccounts\n<!-- /online -->\nb\n";
    expect(forMode(text, false, "x.md")).toBe("a\nno accounts\nb\n");
    expect(forMode(text, true, "x.md")).toBe("a\naccounts\nb\n");
  });

  it("refuses an unmatched marker", () => {
    expect(() => forMode("<!-- online -->\ntext\n", false, "x.md")).toThrow(
      "x.md",
    );
  });

  it("tells offline builds there are no accounts, online ones what is kept", () => {
    expect(homeFaq(pages)).toContain("没有账户系统");
    expect(homeFaq(online)).toContain("登录后");
    expect(homeFaq(online)).toContain("邮箱不会公开");
    expect(homeFaq(online)).not.toContain("没有账户系统");
  });

  it.each([false, true])("leaves no markers (online: %s)", (mode) => {
    for (const it of loadPages(mode)) {
      expect(it.markdown).not.toMatch(/<!-- \/?(online|offline) -->/);
      expect(it.description).not.toContain("只保存在本地");
    }
  });

  it.each([false, true])("makes no stale claims (online: %s)", (mode) => {
    for (const it of loadPages(mode)) {
      const text = `${it.description}\n${it.markdown}`;
      // both builds load AdSense; the default test is 60 s
      expect(text, it.path).not.toMatch(/无广告|没有广告/);
      expect(text, it.path).not.toMatch(/默认(是|为)? ?30 ?秒/);
      // Chinese 字/分 leaves out the spaces between words
      expect(text, it.path).not.toMatch(/空格也算/);
    }
  });

  it("counts Chinese 字/分 without the spaces between words", () => {
    const answer =
      page("/guide/chinese-typing").faq.find((it) =>
        it.question.includes("单位"),
      )?.answer ?? "";
    expect(answer).toContain("空格不计入");
    expect(page("/guide/typing-speed").markdown).toContain(
      "默认是 60 秒英文测试",
    );
  });

  it("tells online builds about Pro, offline ones that it is free", () => {
    const price = (list: Page[]): string =>
      list
        .find((it) => it.path === "/")
        ?.faq.find((it) => it.question.includes("收费"))?.answer ?? "";
    expect(price(online)).toContain("Pro 会员");
    expect(price(pages)).toContain("全部功能都免费");
    expect(price(pages)).not.toContain("Pro");
  });
});

describe("renderAppPage", () => {
  const html = renderAppPage(SHELL, page("/about"), pages);

  it("replaces the template's head tags with the page's", () => {
    expect(count(html, /<title>/g)).toBe(1);
    expect(html).toContain(`<title>${page("/about").title}</title>`);
    expect(count(html, /name="description"/g)).toBe(1);
    expect(count(html, /property="og:title"/g)).toBe(1);
    expect(html).not.toContain('content="old"');
    expect(html).toContain(
      '<link rel="canonical" href="https://dazi.win/about">',
    );
    expect(html).toContain('href="https://dazi.win/about.md"');
  });

  it("prerenders the content right after <body>", () => {
    expect(html).toMatch(/<body class="loading"><div id="prerender"/);
    expect(count(html, /<h1>/g)).toBe(1);
    expect(html).toContain('<script type="module" src="/js/a.js">');
  });

  it("marks preview pages, whose text shows while the app loads", () => {
    expect(html).toContain('<div id="prerender" data-preview>');
    expect(renderAppPage(SHELL, page("/settings"), pages)).toContain(
      '<div id="prerender"><header>',
    );
  });

  it("keeps noindex pages out of search", () => {
    expect(renderAppPage(SHELL, page("/history"), pages)).toContain(
      '<meta name="robots" content="noindex,follow">',
    );
  });
});

describe("jsonLd", () => {
  type Node = {
    "@type": string;
    description?: string;
    featureList?: string[];
  };
  const site = (online: boolean): { site: string; app: string } => {
    const graph = (
      JSON.parse(jsonLd(page("/"), pages, online)) as { "@graph": Node[] }
    )["@graph"];
    const text = (type: string): string => {
      const node = graph.find((it) => it["@type"] === type);
      return [node?.description, ...(node?.featureList ?? [])].join("\n");
    };
    return { site: text("WebSite"), app: text("WebApplication") };
  };

  it("describes the offline site: free, no accounts", () => {
    const { site: siteText, app } = site(false);
    expect(siteText).toContain("免费");
    expect(siteText).toContain("只保存在浏览器本地");
    expect(app).toContain("无需账户");
    expect(`${siteText}${app}`).not.toMatch(/无广告|没有广告|Pro|排行榜/);
  });

  it("describes the online site: accounts, leaderboards and Pro", () => {
    const { site: siteText, app } = site(true);
    expect(siteText).toContain("核心打字测试免费");
    expect(siteText).toContain("全球排行榜");
    expect(app).toContain("不登录时成绩保存在浏览器本地");
    expect(app).toContain("云端同步");
    expect(app).toContain("Pro 会员");
    expect(`${siteText}${app}`).not.toMatch(
      /无广告|没有广告|无需账户|没有账户/,
    );
  });

  it("describes the site on the home page", () => {
    const data = JSON.parse(jsonLd(page("/"), pages)) as {
      "@graph": { "@type": string }[];
    };
    const types = data["@graph"].map((it) => it["@type"]);
    expect(types).toEqual(
      expect.arrayContaining([
        "WebPage",
        "WebSite",
        "WebApplication",
        "Organization",
        "FAQPage",
      ]),
    );
  });

  it("marks guides as articles with a breadcrumb", () => {
    const text = jsonLd(page("/guide/wpm"), pages);
    expect(text).toContain('"@type":"Article"');
    expect(text).toContain('"@type":"BreadcrumbList"');
    expect(text).not.toContain("<");
  });
});

describe("renderGuidePage", () => {
  it("is a standalone page with a breadcrumb and one h1", () => {
    const html = renderGuidePage(page("/guide/wpm"), pages, "/css/s.css");
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<link rel="stylesheet" href="/css/s.css">');
    expect(html).toContain('aria-label="当前位置"');
    expect(count(html, /<h1>/g)).toBe(1);
    expect(html).toContain('<a href="/guide/typing-speed">');
    expect(html).not.toContain('<a href="/guide/wpm">');
  });
});

describe("practice texts", () => {
  it("cuts Chinese after punctuation, other languages at spaces", () => {
    expect(
      practiceWords("他说，“走吧。”于是——\n走了！", "chinese_simplified"),
    ).toEqual(["他说，", "“走吧。”", "于是——", "走了！"]);
    expect(practiceWords("a new nation,\nNow we", "english")).toEqual([
      "a",
      "new",
      "nation,",
      "Now",
      "we",
    ]);
  });

  it("links to the test with the text, as the app reads it", () => {
    const link = practiceLink("山不在高，有仙则名。", "chinese_simplified");
    const read = readUrlAction(testSettingsAction, {
      testSettings: link.replace("/?testSettings=", ""),
    });
    expect(read).toMatchObject({
      success: true,
      data: {
        mode: "custom",
        language: "chinese_simplified",
        customText: {
          text: ["山不在高，", "有仙则名。"],
          mode: "repeat",
          limit: { mode: "word", value: 2 },
        },
      },
    });
  });

  it("shows each text with its link, and leaves other code alone", () => {
    const html = renderGuidePage(
      page("/guide/typing-articles"),
      pages,
      "/css/s.css",
    );
    expect(count(html, /<blockquote class="practice">/g)).toBe(9);
    expect(count(html, /" rel="nofollow">用这篇练习<\/a>/g)).toBe(9);
    expect(renderGuidePage(page("/guide/wpm"), pages, "/css/s.css")).toContain(
      "<pre><code>WPM = ",
    );
  });
});

describe("no ads for Pro (online builds)", () => {
  const adsense =
    /<script async src="https:\/\/pagead2\.googlesyndication\.com/;

  it("pauses AdSense in the app shell before its script loads", () => {
    const shell = `<head>\n    <script\n      async\n      src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=x"\n    ></script>\n</head>`;
    const paused = pauseAppAds(shell);
    const pause = paused.indexOf(".pauseAdRequests=1");
    expect(pause).toBeGreaterThan(0);
    expect(pause).toBeLessThan(paused.indexOf("adsbygoogle.js"));
    // a page without AdSense is left alone
    expect(pauseAppAds("<head></head>")).toBe("<head></head>");
  });

  it("pauses a guide page only online, for a browser that saw Pro", () => {
    const offline = renderGuidePage(page("/guide/wpm"), pages, "/css/s.css");
    expect(offline).toMatch(adsense);
    expect(offline).not.toContain("pauseAdRequests");
    const online = renderGuidePage(
      page("/guide/wpm"),
      pages,
      "/css/s.css",
      true,
    );
    expect(online).toContain(
      'if(localStorage.getItem("adFree")==="1")(window.adsbygoogle=window.adsbygoogle||[]).pauseAdRequests=1',
    );
    expect(online.indexOf("pauseAdRequests")).toBeLessThan(
      online.search(adsense),
    );
  });
});

describe("text outputs", () => {
  it("makes Markdown copies with absolute links", () => {
    const markdown = renderMarkdownCopy(page("/"));
    expect(markdown).toContain("url: https://dazi.win/\n");
    expect(markdown).toContain("](https://dazi.win/guide/wpm)");
    expect(markdown).not.toContain("](/");
  });

  it("lists indexable pages in the sitemap", () => {
    const sitemap = renderSitemap(pages);
    expect(sitemap).toContain("<loc>https://dazi.win/</loc>");
    expect(sitemap).toContain("<loc>https://dazi.win/guide/wpm</loc>");
    expect(sitemap).toContain("<loc>https://dazi.win/privacy-policy</loc>");
    expect(sitemap).not.toContain("/history");
  });

  it("writes llms.txt in the llmstxt.org shape", () => {
    const text = renderLlmsTxt(pages);
    expect(text.startsWith("# 打字赢（dazi.win）\n\n> ")).toBe(true);
    expect(text).toContain("(https://dazi.win/guide/wpm.md)");
    expect(text).not.toContain("history");
  });

  it("describes each build truly in llms.txt", () => {
    const summary = (online: boolean): string =>
      /^> .*$/m.exec(renderLlmsTxt(pages, online))?.[0] ?? "";
    const offline = summary(false);
    expect(offline).toContain("免费的在线打字速度测试");
    expect(offline).toContain("没有账户系统");
    const online = summary(true);
    expect(online).toContain("核心打字测试免费");
    expect(online).toContain("注册账号");
    expect(online).toContain("全球排行榜");
    expect(online).toContain("Pro 会员");
    expect(online).not.toContain("没有账户系统");
    for (const mode of [false, true]) {
      const text = renderLlmsTxt(pages, mode);
      expect(text).not.toMatch(/无广告|没有广告/);
      expect(text).toContain("不含词与词之间的空格");
      expect(text).toContain("正确单词中的字符数（含空格）÷ 5");
    }
  });

  it("describes the privacy policy truly with and without accounts", () => {
    const text = renderLlmsTxt(pages);
    expect(text).toContain("不登录时设置和成绩只保存在浏览器本地");
    expect(text).not.toContain("不收集个人信息");
  });
});

describe("online-only pages (/pricing)", () => {
  const online = loadPages(true);
  const pricing = online.find((it) => it.path === "/pricing") as Page;

  /** `virtual:seo-meta`, the app's page heads, as a build has it. */
  const pageMeta = (mode: boolean): Record<string, { canonical: string }> => {
    const load = seo({ online: mode }).load as (
      this: unknown,
      id: string,
    ) => string;
    const code = load.call(
      { addWatchFile: () => undefined },
      "\0virtual:seo-meta",
    );
    return JSON.parse(
      code.replace("export const pageMeta = ", "").replace(/;$/, ""),
    ) as Record<string, { canonical: string }>;
  };

  it("is only in online builds", () => {
    expect(pages.map((it) => it.path)).not.toContain("/pricing");
    expect(pricing).toMatchObject({ kind: "app", preview: false });
  });

  it("is left out of offline builds' sitemap, llms.txt and page heads", () => {
    expect(renderSitemap(pages)).not.toContain("/pricing");
    expect(renderLlmsTxt(pages)).not.toContain("/pricing");
    expect(__testing.renderLlmsFull(pages)).not.toContain("/pricing");
    expect(pageMeta(false)["/pricing"]).toBeUndefined();
  });

  it("is in online builds' sitemap, llms.txt and page heads", () => {
    expect(renderSitemap(online)).toContain(
      "<loc>https://dazi.win/pricing</loc>",
    );
    expect(renderLlmsTxt(online, true)).toContain(
      "(https://dazi.win/pricing.md)",
    );
    expect(__testing.renderLlmsFull(online)).toContain(
      "url: https://dazi.win/pricing\n",
    );
    expect(pageMeta(true)["/pricing"]?.canonical).toBe(
      "https://dazi.win/pricing",
    );
  });

  it("is prerendered with its own head", () => {
    const html = renderAppPage(SHELL, pricing, online, true);
    expect(html).toContain(`<title>${pricing.title}</title>`);
    expect(html).toContain(
      '<link rel="canonical" href="https://dazi.win/pricing">',
    );
    expect(html).toContain(
      '<meta property="og:url" content="https://dazi.win/pricing">',
    );
    expect(html).toContain("<h1>打字赢 Pro 会员</h1>");
    expect(html).not.toContain("data-preview");
    const types = (
      JSON.parse(jsonLd(pricing, online, true)) as {
        "@graph": { "@type": string }[];
      }
    )["@graph"].map((it) => it["@type"]);
    expect(types).toEqual(
      expect.arrayContaining(["WebPage", "BreadcrumbList", "FAQPage"]),
    );
  });

  it("has the prices the worker sells (worker/api/billing/plans.ts)", () => {
    const plans = fs.readFileSync(
      path.resolve(__dirname, "../../../worker/api/billing/plans.ts"),
      "utf8",
    );
    const price = (plan: string): string =>
      new RegExp(`${plan}: \\{ price: "([^"]+)"`).exec(plans)?.[1] ?? "none";
    expect(pricing.markdown).toContain(`| 月付 | ${price("monthly")}/月 |`);
    expect(pricing.markdown).toContain(`| 年付 | ${price("yearly")}/年 |`);
    expect(pricing.markdown).toContain(
      `| 终身（推荐） | ${price("lifetime")} |`,
    );
    expect(plans).toMatch(/lifetime: \{[^}]*recommended: true/);
  });
});
