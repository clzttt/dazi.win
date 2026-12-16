import type { Plugin } from "vite";

/**
 * Google Analytics 4 (property "dazi.win", measurement ID G-BN9QBMLBN3), as
 * the GA admin's "Set up a Google tag" gives it: the container GTM-5FJRKK97
 * carries the GA4 config and its enhanced measurement counts the app's
 * history route changes, so there is no gtag('config') here.
 */
export const GOOGLE_TAG =
  `<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-5FJRKK97"></script>` +
  `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag("js",new Date());</script>`;

/**
 * Pages left untagged: the email handler's URL carries one-time tokens,
 * which GA would record as the page location.
 */
const UNTAGGED = /(^|\/)email-handler\.html$/;

/** Adds the Google tag to every built HTML entry; the dev server stays untagged. */
export function googleTag(): Plugin {
  return {
    name: "vite-plugin-google-tag",
    apply: "build",
    transformIndexHtml(html, ctx) {
      if (UNTAGGED.test(ctx.filename)) return html;
      return html.replace("</head>", `${GOOGLE_TAG}</head>`);
    },
  };
}
