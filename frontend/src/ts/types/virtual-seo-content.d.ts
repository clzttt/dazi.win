declare module "virtual:seo-content" {
  /** content/index.md as HTML (vite-plugins/seo.ts). */
  export const homeHtml: string;
}

declare module "virtual:seo-meta" {
  /** Head of each app route, by path (content/*.md, vite-plugins/seo.ts). */
  export const pageMeta: Record<
    string,
    { title: string; description: string; canonical: string }
  >;
}
