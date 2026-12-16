import { describe, expect, it } from "vitest";
import type { IndexHtmlTransformHook } from "vite";
import { GOOGLE_TAG, googleTag } from "../../vite-plugins/google-tag";
import { __testing } from "../../vite-plugins/seo";

const HTML = "<html><head><title>t</title></head><body></body></html>";

function transform(filename: string): string {
  const hook = googleTag().transformIndexHtml as IndexHtmlTransformHook;
  return hook.call({} as never, HTML, { path: "", filename }) as string;
}

describe("googleTag", () => {
  it("runs on builds only", () => {
    expect(googleTag().apply).toBe("build");
  });

  it("puts the tag at the end of the head", () => {
    expect(transform("/src/index.html")).toBe(
      `<html><head><title>t</title>${GOOGLE_TAG}</head><body></body></html>`,
    );
    expect(GOOGLE_TAG).toContain("gtm.js?id=GTM-5FJRKK97");
  });

  it("leaves the email handler untagged", () => {
    expect(transform("/src/email-handler.html")).toBe(HTML);
  });

  it("tags the guide pages", () => {
    const { loadPages, renderGuidePage } = __testing;
    const pages = loadPages(false);
    const guide = pages.find((it) => it.path.startsWith("/guide/"));
    if (guide === undefined) throw new Error("no guide page");
    const html = renderGuidePage(guide, pages, "/css/a.css");
    expect(html).toContain(GOOGLE_TAG);
    expect(html.indexOf(GOOGLE_TAG)).toBeLessThan(html.indexOf("</head>"));
  });
});
