# SEO 与搜索引擎运维说明（内部维护参考）

站点是单页应用，但搜索引擎和 AI 爬虫（百度、GPTBot、ClaudeBot、PerplexityBot 等多数不运行 JavaScript）拿到的是完整的 HTML：

- **内容**：[`frontend/content/`](../frontend/content) 中的 Markdown 是可索引页面的唯一来源（首页、关于、设置、打字教程），写法见其中的 README。改内容时更新 `updated` 日期。
- **构建**（[`frontend/vite-plugins/seo.ts`](../frontend/vite-plugins/seo.ts)）：
  - 应用页面各生成一份 HTML，带独立的标题、描述、canonical、Open Graph 和 schema.org JSON-LD，并把正文预渲染在 `#prerender` 中（应用启动时移除）。
  - 首页正文同时显示在打字测试下方（结算态自动隐藏）。
  - 打字教程生成独立的静态页面。
  - 每个页面另生成 Markdown 副本（`/guide/wpm.md`，首页为 `/index.md`），以及 `sitemap.xml`、`llms.txt`、`llms-full.txt`。
- **Worker**（[`worker/index.ts`](../worker/index.ts)）：
  - `www.dazi.win`、`*.html` 和带结尾斜杠的网址 301 跳转到唯一网址。
  - 不存在的路径返回真正的 404。
  - 请求头带 `Accept: text/markdown` 时返回 Markdown。
  - 加上安全响应头、`Content-Signal` 和 `X-Robots-Tag`。
- **robots.txt**：允许所有爬虫，包括 AI 搜索和训练爬虫。如需禁止 AI 训练，把 Worker 里的 `CONTENT_SIGNAL` 改为 `ai-train=no`，并在 `robots.txt` 中屏蔽 `GPTBot`、`ClaudeBot`、`Google-Extended` 等。

## 搜索引擎提交与推送

- 内容有改动时，部署后可通知 IndexNow 搜索引擎（Bing、Yandex 等）重新抓取：

```bash
node scripts/indexnow.mjs
```

- 在 [Google Search Console](https://search.google.com/search-console)、[Bing Webmaster Tools](https://www.bing.com/webmasters) 和[百度搜索资源平台](https://ziyuan.baidu.com)验证站点并提交 `https://dazi.win/sitemap.xml`（Bing 可直接从 Google Search Console 导入）。
- 可选：在 Cloudflare 后台开启 Crawler Hints（Caching → Configuration），由 Cloudflare 自动通知 IndexNow。
