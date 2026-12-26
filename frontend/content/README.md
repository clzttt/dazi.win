# content

Markdown sources for the indexable pages. `vite-plugins/seo.ts` turns each
file into, at build time:

- the page's HTML: app routes (`kind: app`) get their `<head>` and a
  prerendered `<main id="prerender">` for crawlers that run no JavaScript;
  guides (`kind: guide`) become standalone static pages
- a Markdown copy for AI agents (`/guide/wpm.md`, `/index.md` for `/`)
- entries in `sitemap.xml` and `llms.txt`

Frontmatter (one `key: value` per line): `path`, `title` (the full
`<title>`), `description`, `updated` (YYYY-MM-DD, bump it when the content
changes: it is the sitemap `lastmod` and the schema.org `dateModified`),
`published`, `kind` (`app` or `guide`), `nav` (short name for links and
breadcrumbs), `order` (position in lists, lower first), `noindex: true`,
`preview: true` (app page: its text shows while the app loads, instead of
the logo; only where the text matches what the app page shows),
`onlineOnly: true` (only in online builds, with accounts: an offline build
writes no HTML or Markdown for it and leaves it out of `sitemap.xml`,
`llms.txt`, `llms-full.txt` and the app's page titles; `/pricing`).

A `## 常见问题` section with `### question` headings also becomes schema.org
FAQPage data. `index.md` is shown below the typing test as well, so keep it
true to what the page does.

A code block marked `practice <language>` (a word list's name, like
`chinese_simplified`) is a text to type: it renders as a quote with a link
that opens the test with it (`guide/typing-articles.md`).

Text that holds only with or without accounts goes between markers, each on
its own line: `<!-- offline -->` … `<!-- /offline -->` is kept in offline
builds (no `BACKEND_URL`), `<!-- online -->` … `<!-- /online -->` in online
ones. Keep `title` and `description` true in both.
