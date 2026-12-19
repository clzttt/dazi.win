# 打字赢（dazi.win）

极简、可高度定制的在线打字测试网站：<https://dazi.win>

- 多种测试模式：计时、单词数、名句、禅模式、自定义文本
- 实时显示速度、准确率，结果页提供详细统计与趋势图表
- 内置“暗夜玫红”默认主题、上百种配色、多种字体、音效、平滑光标与默认屏幕模拟键盘
- 全界面简体中文汉化，命令行（`Esc`）支持中英文搜索，任意页面按 `Tab` 立即开始新一轮打字
- 中文按字计速：切换到中文词库时速度单位自动切换为 字/分（cpm）；拼音自动开启无声调容错
- 无需注册即可使用全部打字功能：未登录时设置与成绩保存在浏览器本地（IndexedDB），可在“本地成绩”页按语言筛选查看与备份导入/导出；注册账号后成绩同步到云端
- 网站由 Google AdSense 广告支持，Pro 会员可免广告；使用 Google Analytics 与 pvuv.ai 统计访问量，详见[隐私政策](https://dazi.win/privacy-policy)

## 来源与许可

本项目基于开源项目 [Monkeytype](https://github.com/monkeytypegame/monkeytype)（提交 `300735f`，2026-12-12）修改，
与 Monkeytype 项目没有关联，也未获其认可。“Monkeytype”名称与标志归其所有者所有，本项目已移除相关品牌。

与上游相比的主要改动：

- 去除 Monkeytype 品牌、标志、周边与赞助入口，换用“打字赢”名称、标志与“暗夜玫红”默认主题
- 移除上游的广告、统计、Sentry 与版本检查（本站另行接入 AdSense、Google Analytics 与 pvuv.ai），离线构建按需裁剪无用重依赖
- 新增离线模式：未配置后端（`BACKEND_URL`）时前端独立运行，并新增本地成绩库（`frontend/src/ts/local-results`）与历史页 `/history`
- 账号、成绩同步与 Pro 会员改由 Cloudflare Worker（`worker/`，Hono + D1 + Better Auth）提供，不使用上游的 `backend/`
- 新增 `frontend/src/ts/i18n` 简体中文界面、中文排版与计速适配、以及全局一键 `Tab` 重开体验
- 重写关于页、打字教程、隐私政策、服务条款与安全政策

本项目沿用上游的 [GNU GPL v3](./LICENSE) 许可证。修改或再分发本项目时，同样需要以 GPL-3.0 开源。

## 本地开发

需要 Node.js 24 与 pnpm 11：

```bash
pnpm install
OFFLINE=true pnpm run dev-fe
```

## 构建与部署

离线版（无账号）：

```bash
pnpm run build-fe
npx wrangler deploy
```

线上版（带账号与会员，API 走同源 Worker）：

```bash
rm -rf frontend/dist && BACKEND_URL=/api pnpm --filter @monkeytype/frontend run build
npx wrangler deploy
```

部署配置见 [`wrangler.jsonc`](./wrangler.jsonc)，更多文档见 [`docs/`](./docs)。
