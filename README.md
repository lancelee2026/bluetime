# 海下拾光

《海下拾光》是一个小红书沉浸式潜水游戏。玩家在浅滩、海藻花园、礁谷和沉船湾之间自由游动，追捕螃蟹、扇贝或采集礁壁生物，完成任务后继续探索。

**新 Agent 从 [产品与技术快照](apps/blue-hour/architecture.md) 开始。** 快照列出当前交付入口、送审版本、代码定位、构建和验收命令。线上游戏源码在 [apps/blue-hour/studies/reef-canyon/](apps/blue-hour/studies/reef-canyon/)，仓库仍沿用原内部目录名。

## 重建最新试玩包

需要 Node.js 22.12 或以上、Python 3 与 Pillow、jpegtran，以及 zip/unzip。

```sh
npm ci
npm ci --prefix apps/blue-hour
node apps/blue-hour/studies/reef-canyon/package-preview.mjs
```

试玩包及指纹记录生成在 `dist/visual-lab/`。用本地 HTTP 服务打开其中的 `reef-canyon-compact/` 可浏览器试玩。小红书体验以相同包的宿主运行结果为准。

## 构建早期摄影版

```sh
npm run factory:build -- blue-hour
```

此流程构建早期摄影版。工厂校验使用 `npm run factory:run -- blue-hour`，另需安装 Playwright Chromium。原始美术、许可和制作记录见 [ART_ASSETS.md](apps/blue-hour/docs/ART_ASSETS.md)。历史截图与录屏保存在原工作区，试玩包可从仓库源码重新构建。
