# 蓝时 · Blue Hour

《蓝时》最新试玩切片是[海藻花园](apps/blue-hour/studies/reef-canyon/README.md)，包含开放海域自由游动、24 秒巡游、沉船湾、水下实录和水肺气泡。点「浅滩浮潜」，在水面用「任务」切换五种玩法。靠近后松手瞄准，捕捞按钮亮起就可收取。上浮结算积分和成就。沉船湾有章鱼。正式版旧入口、摄影与小红书分享代码保留在 [apps/blue-hour](apps/blue-hour/README.md)。两个入口独立构建。

后续开发见 [包体、生态、浮潜与顶部避让计划](apps/blue-hour/docs/NEXT_ITERATION_PLAN.md)。

## 重建最新试玩包

需要 Node.js 22.12 或以上、Python 3 与 Pillow、jpegtran，以及 zip/unzip。

```sh
npm ci
npm ci --prefix apps/blue-hour
node apps/blue-hour/studies/reef-canyon/package-preview.mjs
```

试玩包及指纹记录生成在 `dist/visual-lab/`。用本地 HTTP 服务打开其中的 `reef-canyon-compact/` 可浏览器试玩。小红书体验以相同包的宿主运行结果为准。

## 构建旧版完整流程

```sh
npm run factory:build -- blue-hour
```

完整工厂校验使用 `npm run factory:run -- blue-hour`，另需安装 Playwright Chromium。原始美术、许可和制作记录见 [ART_ASSETS.md](apps/blue-hour/docs/ART_ASSETS.md)。历史截图与录屏保存在原工作区，试玩包可从仓库源码重新构建。
