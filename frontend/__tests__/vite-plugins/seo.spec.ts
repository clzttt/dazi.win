import { describe, expect, it } from "vitest";
import { __testing } from "../../vite-plugins/seo";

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
} = __testing;

const pages = loadPages(false);
type Page = ReturnType<typeof loadPages>[number];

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

  it.each(pages.map((it) => [it.path, it] as const))(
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
