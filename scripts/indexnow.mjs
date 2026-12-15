#!/usr/bin/env node
// Tells IndexNow search engines (Bing, Yandex, Seznam, Naver, …) that the
// pages in the built sitemap changed. Run after a deploy that changes
// content: `node scripts/indexnow.mjs`.
// The key is the name of frontend/static/<key>.txt, which holds the key
// itself and is served at https://dazi.win/<key>.txt.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const HOST = "dazi.win";
const root = join(import.meta.dirname, "..");

const keyFile = readdirSync(join(root, "frontend/static")).find((name) =>
  /^[0-9a-f]{32}\.txt$/.test(name),
);
if (keyFile === undefined)
  throw new Error("no IndexNow key file in frontend/static");
const key = keyFile.slice(0, -4);

const sitemap = readFileSync(join(root, "frontend/dist/sitemap.xml"), "utf8");
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (urlList.length === 0) throw new Error("no URLs: build the frontend first");

const response = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({
    host: HOST,
    key,
    keyLocation: `https://${HOST}/${keyFile}`,
    urlList,
  }),
});
console.log(
  `IndexNow: ${response.status} ${response.statusText}, ${urlList.length} URLs`,
);
if (!response.ok && response.status !== 202) process.exit(1);
