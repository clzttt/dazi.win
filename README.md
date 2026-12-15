# 打字赢（dazi.win）

极简、可高度定制的在线打字测试网站：<https://dazi.win>

- 多种测试模式：计时、单词数、名句、禅模式、自定义文本
- 实时显示速度（WPM）、准确率，结果页提供详细统计与图表
- 上百种主题、多种字体、音效、光标样式与屏幕键盘
- 界面已汉化，命令行（Esc）支持中英文搜索
- 无广告、无追踪型统计；设置和成绩只保存在浏览器本地（IndexedDB），可在“本地成绩”页查看历史、导出/导入备份
- 中文按字计速：切换到中文词库时速度单位自动改为 字/分（cpm）；拼音自动开启懒惰模式（可不输声调）

## 来源与许可

本项目基于开源项目 [Monkeytype](https://github.com/monkeytypegame/monkeytype)（提交 `300735f`，2026-12-12）修改，
与 Monkeytype 项目没有关联，也未获其认可。“Monkeytype”名称与标志归其所有者所有，本项目已移除相关品牌。

与上游相比的主要改动：

- 去除 Monkeytype 品牌、标志、周边与赞助入口，换用打字赢的名称与标志与 Nord 默认主题
- 移除广告、Google Analytics、Sentry 和上游版本检查
- 新增“离线模式”：未配置后端（`BACKEND_URL`）时，前端可独立运行，账户、排行榜等在线功能自动隐藏
- 新增 `frontend/src/ts/i18n`：界面简体中文翻译
- 新增 `frontend/src/ts/local-results`：离线模式下的本地成绩库（个人最佳、近 10 次平均、配速光标、历史页 `/history`）
- 离线构建不打包 Sentry，Firebase 改为按需加载
- 重写关于页、隐私政策、服务条款与安全政策

本项目沿用上游的 [GNU GPL v3](./LICENSE) 许可证。修改或再分发本项目时，同样需要以 GPL-3.0 开源。

## 本地开发

需要 Node.js 24 与 pnpm 11：

```bash
pnpm install
OFFLINE=true pnpm run dev-fe
```

## 构建与部署（Cloudflare Workers 静态资源）

```bash
pnpm run build-fe
npx wrangler deploy
```

配置见 [`wrangler.jsonc`](./wrangler.jsonc)。上游的完整开发与自建文档见 [`docs/`](./docs)。
