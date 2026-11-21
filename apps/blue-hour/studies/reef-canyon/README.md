# 蓝时 · 海藻花园

浅滩、海藻花园、礁谷和沉船湾在同一片连续海域。浅滩和深水区都有可以捕捞的潮滩蟹和活扇贝，继续往深处游可观察珊瑚、鱼群、水母和沉船湾的章鱼。

完整技术细节见 [蓝时技术架构快照](../../architecture.md)。

## 试玩

- 本地入口 http://127.0.0.1:8772/
- 第一次有上下箭头示范。拖动画面调整视线，按住就朝视线方向游，松手减速。电脑支持 WASD、方向键及 Q/E。
- 捕捞目标进入视野、距离合适且无遮挡时会出现亮圈。点亮圈可直接拾取，对准停稳后也会自动拾取。
- 水下一次显示一个任务。从海底采集开始，完成后在原位显示勾和得分，再随机换题。任务进度会保留。

## 重建

在工厂根目录：

```sh
npm install --prefix apps/blue-hour
node apps/blue-hour/studies/reef-canyon/prepare-assets.mjs
node apps/blue-hour/studies/reef-canyon/build.mjs
python3 -m http.server 8772 --bind 127.0.0.1 --directory dist/visual-lab/reef-canyon
```

本地预览输出到 dist/visual-lab/reef-canyon。模型、纹理和脚本均为包内资源。

生成小红书离线试玩候选需支持 WebP 的 Python Pillow 和 jpegtran。在工厂根目录运行：

```sh
node apps/blue-hour/studies/reef-canyon/package-preview.mjs
```

ZIP 和大小、指纹记录分别在 dist/visual-lab/reef-canyon-preview.zip 和 dist/visual-lab/reef-canyon-preview.json。ZIP 包含同一海域内的自由游动、捕捞和水下音效。用 verify-snorkel.mjs 复查连贯游动与任务交接。

## 文件

- open-water.ts：海床高度、连续分块、生态分布与回收。
- landscape.ts：实际海床三角面、封闭礁石与移动生物碰撞。
- audited-models.ts / audit-mesh.ts：海星、珊瑚、扇贝、海参、海胆、鲍鱼及鱼类的离线网格。来源、授权和文件指纹在 ../../art-source/AUDITED_ASSET_SOURCES.json。
- wildlife-assets.ts / wildlife-textures/：海豚与冠螺的离线网格和贴图。来源和减面记录见 WILDLIFE_ASSETS.json 与 ../../docs/ART_ASSETS.md。更新源资产时运行 authoring/prepare-wildlife.mjs。
- sea-life.ts：游动路线、鱼群提交、海床随机分布与碰撞注册。
- wreck.ts / moon-jellies.ts：沉船湾的真实扫描船体与水母群。
- anemones.ts：原创泡尖海葵。足盘贴合礁面，触手及其阴影随水流摆动。
- reef-discoveries.ts：真实礁面上的海胆与鲍鱼，以及随距离和时间伸缩的花园鳗。surface-bubbles.ts：浅水浪涌气泡。
- dive-sound.ts / scuba-recording.ts：播放 timsc 的 CC0 真实水肺录音与较轻水下底声。首个游动手势开启音频，右上角可静音。
- reef-profiles.ts / material-textures/：礁石扫描轮廓及礁石、沙床的颜色和地表细节贴图。
- engine.ts：应用内Three.js 0.160.1，保留WebGL1；统一照明、材质、阴影、水体吸收、三维散射近似及微粒。
- assets.ts / prepare-assets.mjs：原有 CC0 资产的量化缓冲，位置步长约 0.061 毫米，UV 步长 1/16384。模型在浏览器内用原生类型数组读取。
- main.ts / index.html / style.css：首次箭头引导、方向游动、停绘和画质降级。
- snorkel.ts / catch-log.ts：捕捞提示、任务轮换、计分与存档。
- verify.mjs：检查横竖屏自由游动、离线资源、呼气泡与 WebGL 降级。verify-replacement-models.mjs：用同一渲染器复查海豚与冠螺的近景。
- verify-art.mjs：使用游戏渲染器采集每组的近景、反向和正常游动视距。验收相机只注入测试浏览器。最终复查图见 evidence/art/。
- verify-art.mjs --shore-qa / --shadows 用于复查浅滩逃逸、触屏拾取、阴影与水面。
- verify-art.mjs --benthic：冠螺、扇贝壳、刺参的近景与游动观察。
- verify-art.mjs --swimmers：检查游动生物的身体与摆尾包络能否避开实际绘制的礁石和沉船。
- verify-art.mjs --additions：检查船体接地与网格碰撞、水母运动、海草和大型海藻材质。
- verify-art.mjs --anemones：检查六处礁面附着、远近网格切换及固定镜头下的触手摆动，并采集两种配色的实景。
- verify-art.mjs --texture-review：采集固定机位的 PNG，比较原贴图与压缩贴图。用 REEF_URL 指定本地测试地址，给 compact 构建加 --compact。
- verify-art.mjs --materials：海星、两种珊瑚、礁石、沙床及海藻的材质复核。前后对照见 evidence/materials/comparison.jpg。
- verify-art.mjs --habitats：入口、巡游末段、东西侧和远海的六机位复核。对照图见 evidence/habitats/overview.jpg。
- verify-art.mjs --discoveries：新生物和浅水气泡的近景复核，以及真实键盘接近、退开后花园鳗的反应。
- cold-smoke-materials.ts：适配Cold Smoke的程序纹理、岩层与分层岩石材质；COLD_SMOKE_STUDY.md逐项拆解太阳、哈气、雪雾、雪晶、加载与阴影。
- test-world.mjs / verify-open-water.mjs：网格朝向、身体间距、分块接缝、回收与越界游动检查。
- record.mjs：录制实际页面巡游。旧礁谷录屏 reef-tour.mp4 只用于历史追溯。
- DIRECTION.md：构图方向；REPORT.md：证据、限制与未完成工作。

Three.js 和复用的 Cold Smoke 代码采用 MIT，两份完整许可均保留于构建 JS 注释。Cold Smoke 版权为 Huisky，独立许可副本在 third-party/。生物、珊瑚与地质的来源、许可及处理记录见 ../../docs/ART_ASSETS.md。当前海藻使用 imagegen 图集中的叶脉，原图在 ../../art-source/garden/living-tissue-atlas.png。

运行时使用已提交到切片目录的游戏网格与贴图。重新制作这批资产时，在 /tmp/blue-hour-art-tools 安装 meshoptimizer 和 xatlas-wasm，并准备 FFmpeg、Python NumPy、Pillow 和 SciPy，再运行 authoring/prepare-audited-art.mjs。该脚本按来源清单下载并核对 GLB 指纹。有本地原件时可将包含 bh-资产名.glb 的目录作为参数。游戏左上角 BLUE HOUR 链接打开随包提供的素材署名。

礁石轮廓和地表纹理的重建使用 authoring/prepare-reef-surfaces.mjs，参数为用于存放原始扫描和贴图的缓存目录。
