# 海下拾光

当前小红书交付入口为 [studies/reef-canyon](studies/reef-canyon/)，构建使用 `node apps/blue-hour/studies/reef-canyon/package-preview.mjs`（从仓库根目录运行）。近期版本、送审回执、技术细节和验收范围见 [产品与技术快照](architecture.md)。

## 早期摄影版与美术重构记录

独立源码目录：本目录。授权：用户于2026-11-19批准潜水方向开发，并要求独立文件夹。
用户补充的美术硬标准：禁止简陋几何生物与条纹伪光线；已改用精细贴图网格，见 docs/ART_ASSETS.md。
当前范围与验收：../../plans/queue/blue-hour.PLAN.md。
入口：xhs/index.html；源码：src/；QA：qa/；最新状态：docs/QA.md。
构建：仓库根目录 npm run factory:run -- blue-hour。
仅本地开发与交付；禁止推断上传、发布、采购或真机验收已获授权/完成。

交付入口：工厂根目录下 dist/releases/blue-hour/0.1.1/upload.zip；本目录内 npm run dev 可重建并启动本地试玩。工程 PASS 与美术 REVIEW/真机待验分开，见 docs/QA.md。

当前人工美术验收：FAIL。负责人指出0.1.1体积4.02MiB但画质远逊于Cold Smoke；详见 docs/ART_RESET.md。工程PASS不构成美术达标，禁止再用资产面数、功能检查或包体替代视觉结论。

美术重构切片：studies/reef-canyon/README.md；本地试玩8772。首版切片也已被否决；当前封闭网格/实际碰撞与Cold Smoke材质复用修复候选为独立真实3D巡游，未替换完整游戏，美术REVIEW，宿主/真机未验。

本轮动态沉浸感重构：前两轮切片均已被用户否决。调查见studies/reef-canyon/COLD_SMOKE_STUDY.md；实际改动与限制见同目录REPORT.md。逐帧阴影、连续焦散、雾中显隐、近景生态与实际网格修复的新候选为REVIEW，不是竞品同档或完整游戏已交付。

2026-11-20：海藻花园切片（8772）已改为开放海域，验证跨原边界继续游动、共享边连续和区块回收。入口珊瑚与海床更新。独立切片复查见 studies/reef-canyon/REPORT.md。
