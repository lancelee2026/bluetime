# 美术资源与边界

用户于2026-11-19明确要求精细度对齐 Cold Smoke 与射击 HTML，不接受简陋几何生物、条纹伪光线及其他低质量资源。初始几何占位版不属于美术通过。

## 实际资产

- Grab3D [Sea Turtle](https://grab3d.com/models/animals/sea-turtle/) / [Humpback Whale](https://grab3d.com/models/animals/humpback-whale/) / [Clownfish](https://grab3d.com/models/animals/clownfish/)。来源页面与 GLB extras 均标 CC0-1.0；[授权说明](https://grab3d.com/license/)。原模型及纹理：art-source/models/；面数、减面偏差：该目录 manifest.json。提供方说明其素材含 AI 草稿与 Blender 修正流程，不将其描述为人工雕刻。
- Poly Haven [Coral Gravel](https://polyhaven.com/a/coral_gravel)，[CC0 说明](https://polyhaven.com/license)。使用512px漫反射与法线纹理，独立包内 JPEG；不将素材站热图或宣传图当游戏资源。
- 原创石灰岩纹理：使用内置 imagegen，原图 art-source/reef-limestone-generated.png，游戏纹理 public/assets/textures/reef-limestone.jpg。提示词见下文。未使用外部付费生成 API。
- 原创地形、连续侵蚀拱门、海草网格与水下着色器；焦散由 tools/make-caustics.py 离线折射密度近似生成，无屏幕条纹光束或 raymarching。没有 2D 生物抠图。

## 0.1.1 环境资产与光照

- Poly Haven [Coast Land Rocks 02](https://polyhaven.com/a/coast_land_rocks_02)，CC0。源摄影扫描约129万三角形，处理为2,499三角形，18个不同朝向/比例的礁岩实例烘焙进区块。原 glTF、bin 与1K纹理保留于 art-source/reef-scan/；处理脚本 tools/prepare-reef.mjs。
- Smithsonian NMNH [Acropora secale / USNM 268](https://3d.si.edu/object/3d/acropora-secale%3Acb2e1f4d-8eaa-454b-b61d-cc78b6b64b7b) 与 [Goniastrea favulus / USNM 91201](https://3d.si.edu/es/object/3d/goniastrea-favulus%3A009463d3-6f58-4f5b-8e60-915805a876ee)。来源为 Smithsonian Open Access CC0 珊瑚扫描，数字化合作背景见 [官方珊瑚馆藏介绍](https://3d.si.edu/corals)。来源文件、Voyager 模型朝向与面数记录在 art-source/coral-scans/，没有使用需注册的转载站下载。
- 这是干燥标本的扫描；已按官方模型朝向旋转、移除鹿角珊瑚支架/纸签区域，底部埋入海床，作暖沙色、灰紫和海绿的艺术改色。没有声称是活体珊瑚的科学复原或真实物种共栖模拟，也没有暗示 Smithsonian 为游戏背书。
- 珊瑚显示网格5,849 / 4,602三角形、共享缓冲，按视锥和距离裁剪；仅阴影使用独立轮廓简化网格，不替换显示模型。1K漫反射、512px法线贴图；运行时没有 GLB、Draco、Meshoptimizer 或 WASM。
- 新着色器加入切线法线贴图、随生物变形修正的法线、暖直射光/冷环境光、材质粗糙度反射、RGB 水体吸收与一致的远景散射色。1024px局部阴影图按10Hz刷新；低画质或帧缓冲不支持时关闭阴影。导数扩展缺失时保留精细网格和漫反射，退回顶点法线。
- 没有增加条状光束、屏幕光线层、后处理光追或屏幕反射。地面焦散仍是离线密度纹理的轻量叠加。

## 海藻花园切片的海豚与冠螺

- [Smithsonian NMNH 佛罗里达冠螺 USNM 877275](https://3d.si.edu/es/object/3d/melongena-rexmela-corona-corona%3A86d47c75-f311-466e-823b-98610d132007)，CC0。佛罗里达干壳标本扫描，保留壳口、棘冠及原纹理，游戏内放大便于观察。原件与来源指纹在 art-source/crown-conch/。
- [Grab3D 宽吻海豚](https://grab3d.com/models/animals/dolphin/)，CC0。发布方使用 AI 生成模型草稿，并做 Blender 修整。原件与许可在 art-source/dolphin/。切片使用顶点变形让尾鳍摆动。
- 运行数据保存在 studies/reef-canyon/。WILDLIFE_ASSETS.json 记录减面、许可与来源指纹。原始 GLB 和构建期工具留在项目内。

## 海藻花园切片的全量资产复查

- ffish.asia / floraZia.com 的 [砂海星](https://sketchfab.com/3d-models/cc0-sand-sea-star-astropecten-scoparius-0a9e1faf6a024323991cdcd3f04ed1c6)、[刺参](https://sketchfab.com/3d-models/cc0-japanese-spiky-sea-cucumber-6f011a5c78cf4a1296d537156bd2769b)与[太平洋鲱鱼](https://sketchfab.com/3d-models/cc0-pacific-herring-clupea-pallasii-e36819a39e5841f5971a01e1af6bf399)扫描，CC0。从可分发的 Objaverse 下载文件，按原发布页辨认素材和许可。
- Tyler Jackson 的[扇贝壳扫描](https://sketchfab.com/3d-models/sea-scallop-shell-26563b2166ce49d6a80b77d02983357d)和 Dsanchez13 的[铜带蝶鱼模型](https://sketchfab.com/3d-models/copperband-butterflyfish-f96d04dc6ccb4fe4861622ea24fae361)，CC BY 4.0。切片带可打开的署名文件、许可链接与修改说明。
- 蓝吊使用 [World Fish](https://huggingface.co/datasets/codepawl/world-fish-glb) 中 *Paracanthurus hepatus* 网格与贴图。发布方标为 CC0，署名保留 fish-kit method by @nachat_dayo。它是带贴图的建模资产。第一款以平涂顶点色为主的候选未进入本版。
- 来源指纹见 art-source/AUDITED_ASSET_SOURCES.json。减面数据见切片 AUDITED_MODELS.json。对扫描离线重建 UV 并重投射原颜色。xatlas 和 Meshoptimizer 只用于制作，运行时读取量化网格与本地贴图。

## 礁壁与沙地新生物

- 铅笔海胆使用 Emily Hauf 为 Paleontological Research Institution 制作的 [Heterocentrotus mamillatus 标本扫描](https://sketchfab.com/3d-models/echinoid-heterocentrotus-mamillatus-pri-32114c05e2674863acedd311c7dee0ab)，发布方标为 CC0。保留标本粗短不一的棘刺，使用 2048×2048 从原扫描重投射的纹理。暖色调属于游戏美术处理。
- 皱纹盘鲍使用 ffish.asia / floraZia.com 的 [Haliotis discus hannai 扫描](https://sketchfab.com/3d-models/cc0-ezo-abalone-haliotis-discus-hannai-bcce7ada033849f8a971626e75189cd3)，CC0。清除标尺对象，使用 2048×2048 重烘焙纹理。两件模型的来源文件指纹均收录在 art-source/AUDITED_ASSET_SOURCES.json。
- 斑点花园鳗是根据生物形态原创的连续三维网格。眼睛独立几何，常见斑点、吻部纹理和皮肤微细起伏由 authoring/make-eel-texture.py 制作，色图和法线均为 512×2048。形态与行为参照 [蒙特雷湾水族馆](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/garden-eels)。气泡材质为原创着色器。

## 2026-11-20 珊瑚、砂海星与海床材质修订

- 分枝状和团块状珊瑚改用 TheRLab 在马尔代夫法夫环礁采集的新鲜样本摄影测量，分别为 [Pocillopora verrucosa](https://sketchfab.com/3d-models/pocillopora-verrucosa-fresh-sample-2c193de29f7f4f88baf4d9075c07403f) 和 [Porites lutea](https://sketchfab.com/3d-models/porites-lutea-fresh-sample-c68ad1a0a150487db1207627fc2deceb)。两者均为 CC BY 4.0，作者、许可、修改说明和源文件 SHA-256 随切片记录。保留原有颜色与组织细节，重投射为两张 2K 色图，游戏中以色图辅助微小凹凸。分枝种剔除辅助物。两件样本的采集与制作见 [研究原文](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0149641)。
- 砂海星沿用原实物扫描。原 GLB 的两个视角显示，浅色面有中央口和五条腕沟。旧场景绕 X 轴翻转使该面朝上。本版改正朝向，在 2K 专用色图中重投射原色。扫描的第二块原图使用 U 从 1 到 2 的重复区域，归入本地 UV 图块后消除先前由截断导致的条纹。
- 礁石轮廓从 Poly Haven 的 [Namaqualand Boulder 02](https://polyhaven.com/a/namaqualand_boulder_02) 和 [Rock 07](https://polyhaven.com/a/rock_07) 采样，水下场景补齐封闭底部并根据实际海床坡度埋入底座。礁石和砂床使用 [Rock Face 03](https://polyhaven.com/a/rock_face_03)、[Sand 03](https://polyhaven.com/a/sand_03) 的 2K 色图和 1K 高度、粗糙度合图，保留区块级碎砾、沉积沙纹与动态水波焦散。扫描模型与纹理采用 [Poly Haven CC0](https://polyhaven.com/license)。
- 礁石及地表转换由切片内 authoring/prepare-reef-surfaces.mjs 和 pack-reef-surface.py 完成。来源与校验值记于 REEF_SURFACES.json。模型、纹理和署名由预览包在本地读取。

## 2026-11-20 底栖朝向复检

冠螺为干壳，壳口现斜向沙地。扇贝为单片空壳，默认凸面及放射肋朝上。刺参根据原扫描和[刺参形态研究](https://www.vliz.be/imisdocs/publications/309099.pdf)区分背部肉刺与腹侧管足，去除使腹侧朝上的旋转，校正源图第二个重复 UV 区域。近景原样与游戏摆放复核见切片 REPORT.md。

## 2026-11-20 沉船、水母和海草

- 沉船采用 David Antalek 的 [Point Reyes Shipwreck](https://sketchfab.com/3d-models/point-reyes-shipwreck-marin-county-b93140adf486475db064eab7da4a675a) 摄影测量，CC BY 4.0。按原扫描俯视轮廓及岸滩高程去除周边地面，保留木壳、舱窗、甲板和断梁，用于游戏中的虚构浅海地标。色图为 2048×2048 重烘焙，保留旧漆及木纹，并在游戏内适度调整环境色和斑驳痕迹。署名、改动及源文件 SHA-256 随预览包记录。
- 水母为原创海月水母网格。伞体含上下两面和伞缘厚度，内部为四个马蹄形组织、放射管和口腕，边缘为短触须。参考 [NOAA 馆藏中的海月水母形态资料](https://repository.library.noaa.gov/view/noaa/41968/noaa_41968_DS1.pdf) 与 [蒙特雷湾水族馆](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/moon-jelly)。伞体脉动、漂移与水体散射近似在本地着色器中计算。
- 海草和大型海藻重建叶片截面、弯曲、叶脊和边缘。海草采用细窄带状叶片，大型海藻参考巨藻的浮囊与褶皱藻片。贴图及着色分开表现纤维、表面斑驳、粗糙度和背光透亮。来源参考 [USDA 鳗草资料](https://plants.sc.egov.usda.gov/DocumentLibrary/factsheet/pdf/fs_zoma.pdf) 和 [蒙特雷湾水族馆巨藻资料](https://www.montereybayaquarium.org/animals-the-ocean/animals-a-to-z/giant-kelp)。

## 2026-11-20 风化船板与附着生物

沉船近景采用 [Poly Haven Weathered Peeling Timber](https://polyhaven.com/a/weathered_peeling_timber) 的实拍色图、高度及粗糙度，CC0。原扫描继续提供船体几何和较大尺度的旧漆分布。运行包内附两件来源的署名和许可说明。藤壶为原创带壳板、棱脊与壳口的三维模型，按 [NOAA 整理的沉船生态研究](https://repository.library.noaa.gov/view/noaa/56240/noaa_56240_DS1.pdf) 记录的木船附着现象布置。

## 处理与失败记录

第一版使用简单几何生物和条纹光束，被新验收要求排除。第二条资产路线最初对模型启用了 Permissive 减面，导致 UV 接缝破坏、纹理碎斑；该结果不合格。已切换到保留接缝的减面，并在独立 Three.js 检查页对照原 GLB 与减面结果；独立检查页仅是开发工具，不进入产物。

UV 按 glTF 约定保留，不做翻转猜测。当前鱼模型保留约1.1万三角形，牺牲激进的面数目标，减少同时出现的个体，并做场景区块裁剪。不能只凭减面误差数值判定外观通过。

原纹理与原始 GLB 保存在项目目录，不进入ZIP。Meshoptimizer 1.3.0（MIT）、Draco（Apache-2.0）只在美术处理期使用；可在 /tmp/blue-hour-art-tools 安装并执行 tools/prepare-models.mjs。运行时无第三方模型解码器、GLB、WASM或网络请求。

## 生成纹理的完整提示词

Use case: photorealistic-natural. Asset type: seamless diffuse/albedo texture for real-time 3D underwater limestone reef meshes in a mobile exploration game. Make a square, edge-to-edge, orthographic macro scan of naturally weathered porous reef limestone. Extremely fine convincing mineral grains, irregular small cavities, eroded fracture lines and subtle olive marine biofilm, with a few muted rose coralline algae patches naturally bonded to the stone. Muted warm grey stone with subdued earthy olive and tiny dusty pink patches. Flat neutral even lighting, physically plausible photographic surface detail. NO scene, NO objects, NO coral branches, NO fish, NO perspective, NO cast shadows, NO directional sunlight, NO text, NO border. The entire output is one single continuous tileable material surface, not a grid or an atlas. Rich realistic microstructure without exaggerated cracks or high contrast black gaps.

## 尚须独立验收

实际游戏中的近景皮肤、轮廓、鳍和尾部变形，珊瑚与礁石质感，画面密度、光影及镜头。真机画幅与连续性能、温度、声音均未因此自动通过。不能把素材来源许可说明当作作者权利保证或对最终商标名称的核验。
