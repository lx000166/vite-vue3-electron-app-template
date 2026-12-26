# 港景场景 Sculta 建模替换可行性与优先级分析

> 日期：2026-12-26　｜　性质：**只读分析与建议，不是已批准的替换或性能优化方案**
> 范围：基于 `main` 的 `4477010`，核对当前已还原源码、既有灯塔试点和文档；只新建本报告，不改场景、依赖、资产或其它文档，不启动 dev/Electron/浏览器，不运行替换或帧测，不执行 git 写操作。
> 后续实施注记（2026-12-26）：P0 九个系船柱试点已实施——新增 `assets-src/harbor/bollard.sculta`、`models/bollard.glb` 与预览，运行时在页面 loading 阶段预加载模板、克隆九份并按材质名映射回共享 paint，保持停栖点与静态合批；详见 [组件化架构文档 §12](./港景场景组件化架构与迁移方案.md)。其余 P1/P2/P3 项尚未开始；用户已决定本轮先完成纹理 PNG 化、暂停更多 Sculta 资产，后续需要时再评估。

## 1. 结论先行

1. **这是资产生成与维护方式的选择，不是免费的渲染优化，也不能替代纹理绘制。** Sculta 的产物是静态几何；原版港景的观感来自自写 toon 修补、顶点风摆、雨珠玻璃、湿地面/水面着色器、Canvas 纹理、反射/阴影/后处理与逐帧动画。改成 GLB 不会自动减少这些工作；若换回 GLB 自带的 PBR 外观，反而会偏离「首版 100% 还原」。
2. **现有灯塔 GLB 只证明工具链跑通，不是可直接采用的替换件。** 本次只读解析当前 GLB：21 个节点引用、20 份唯一 mesh、9 个材质条目（仅 7 个唯一名），只有 POSITION/NORMAL，无纹理、UV、顶点色或动画。按节点引用合计 **6,186 个三角形**；去掉 `lantern_cap_ring` 对 `lantern_base` 的复用后，20 份唯一 mesh 合计 **6,058 个三角形**，与[主方案 §7](./港景场景复刻方案分析.md#L314-L388)和[交接文档](./交接-港景场景复刻开工.md#L111)的旧值吻合——是计量口径不同，不是资产漂移。原版灯塔还包含锥形收分、六扇圆舷窗、铭牌、18 柱加斜撑、雨珠玻璃、动态灯芯/光束与挂点，当前 GLB 没有这些，不能因「6k 面看起来很小」就上线。
3. **若只做一个低风险试点，建议 P0 选九个系船柱，而不是灯塔整塔。** 系船柱规则、静态、尺寸稳定、只用共享 `paint`（含 gloss），九处复用，且不依赖贴图/着色器/运动；可同时验证「Sculta 源 → GLB → 原 toon 映射 → 仍在静态合批内 → 停栖与阴影不退化」这条最小闭环。灯塔已投入的建模经验有价值，但整塔重构排在 P2。
4. **优先级总览：** P0 系船柱；P1 绞盘、灯柱/系泊高杆的刚性 painted 主体（保留发光、光晕和挂点逻辑）；P2 吊杆静态主体、贩卖机 painted 机壳、灯塔静态主体的重新制作（均须先拆清动态/贴图边界）；P3 或不做：鱼箱/筐/托盘/浮标整件、晾网架、四栋民家、渔协仓库/候船室内外装、四艘船整船或船体、消波块与砌石，以及所有水体、植被、雨、海鸥、旗绳和着色器物。
5. **当前没有替换后的帧率、三角形或 draw call 成果可报。** 文档中的 587 calls / 2.25M tri 是原版无头软渲染的含阴影帧统计；当前还原版补回灯塔前第 4 帧约 579 calls / 2.21M tri，补回后未重测。这些都不是目标 GPU 的 FPS，也不能外推到任何 Sculta 模型。

## 2. 口径、基线与优先级定义

| 口径 | 本文如何使用 |
|---|---|
| 本次静态解析 | 直接读取已提交 GLB 的 JSON/BIN 头，数节点、材质、索引和包围；不是渲染、不改资产。 |
| 原版无头实测（转引） | [性能预案 §3](./港景场景性能优化与渐进降级预案.md#L19-L74)：SwiftShader、1440×900 窗口（视口 1424×805）；294 Mesh（271 普通 + 23 Instanced）、9,901 实例；主场景 324 calls / 1,135,645 tri，含阴影/反射/后处理的整帧 587 calls / 2,252,556 tri；分组可见三角 landscape 247,792 / terrain 223,966 / props 208,215 / water 156,214 / boats 140,894 / buildings 86,934 / fx 61,612。仅作量级参照。 |
| 还原版实测（转引） | [交接文档 §7](./交接-港景场景复刻开工.md#L184-L185)：补回灯塔前第 4 帧约 579 calls / 2,213,834 tri；补回后只确认目视正常，没有新的精确计数。 |
| 源码静态事实 | 如 `L.BOLLARDS` 九项、`L.BOATS` 四艘及尺寸、循环次数、材质种类。确定的是代码结构，不是最终渲染三角数。 |
| 未测量 | 当前每个候选的独立 tri/draw call、替换后 GPU 帧时间、GLB 体积/加载时间、视觉 A/B 结果。本文不填这些数字。 |

**优先级：** P0＝当前唯一建议先获准验证的最小试点；P1＝闭环通过后值得优先替换的稳定刚性 painted 件；P2＝有价值但须专项拆分、视觉/工作量风险更高，晚做；P3＝暂缓或不建议做，保留现有代码/原纹理。P3 不是断言 Sculta 在技术上完全建不出来。

**先澄清「已由 helper 合并」：** 还原版不是 Vue 模板逐件实例，而是 TS builder 先造大量小 Mesh。① 普通 `geo.box/cyl/bar/...` 的静态 painted 件在 `HarborRuntime` 中按 4.3 的规则**运行后合批**；② `buildingParts.ts` 的 `glassBatch`、`boats/deckFittings.ts` 的 `createQuadBatch` 在构建时合并玻璃/贴花/屏幕，但它们不是 paint，**不会进入静态批**；③ 砌体/消波块的顶点累积器、sway 三角网格、船旗背面/船壳参数曲面等是专用构建路径。替换前须逐件判断收益来自哪一层，不能把「原代码件数多」当成「合批后 draw 多」。

## 3. 候选清单与评估矩阵

### 3.1 灯塔与建筑

| 候选 | 当前实现与规模线索 | 动态/着色器/贴图依赖 | 适配度 | 预期收益 | 主要风险 | 优先级 |
|---|---|---|---|---|---|---|
| 灯塔（原版已还原） | [lighthouse.ts](../src/renderer/src/pages/harbor/scene/landscape/lighthouse.ts#L30-L387) 共 387 行，由 [shoreDetails.ts](../src/renderer/src/pages/harbor/scene/landscape/shoreDetails.ts#L518) 挂到 landscape 根组。独立 tri 未测；原版 landscape 合计 247,792 tri 含其它内容。 | 大多数塔基/条纹/栏杆为 `paint`；另有铭牌 `textured`、雨珠 `glass` Shader、可动画 `unlit` 灯芯、两枚光晕、加法混合光束、开灯 `onUpdate`、3 perch/2 drip。 | 仅静态彩绘塔身中；整塔直接替换低 | 复用 `.sculta` 参数化资产、便于改尺寸；若同步合批可维持静态成本，但无净性能承诺。 | 试点几何与原版明显不同；材质槽/默认未合批/无阴影接收；动效和挂点易丢。 | **P2：先重制、后专项 A/B，不直接用现 GLB** |
| 渔协仓库外观 | [warehouse.ts](../src/renderer/src/pages/harbor/scene/buildings/warehouse.ts#L1-L842) 约 842 行。布置占位约 9.5×14m、墙高 5.4m（[layout.ts](../src/renderer/src/pages/harbor/scene/data/layout.ts#L148)）。独立 tri 未测，原版 buildings 合计 86,934 tri。 | 大量波纹板/檩条/门窗/落水管为 `paint`；窗玻璃合并进雨珠 Shader，招牌/锈渍是 `textured` 贴片，地面有 `buildingPuddle` 动态修补、灯光/焦散、滴水与停栖。 | 中（仅外包络硬表面） | 外壳可成为可复用建筑资产，减少手工拼板代码。 | 肋条间距、屋面接缝、卷帘和贴片定位必须逐项对拍；整栋一个 GLB 会把非 paint 材质绑死，易增槽/失合批。 | P3 |
| 渔协仓库室内 | [warehouseInterior.ts](../src/renderer/src/pages/harbor/scene/buildings/warehouseInterior.ts#L1-L818)。15 组箱筐堆、鱼台/鱼/冰、台秤、打包台、挂牌、围裙、潮汐表、桌面杂物、推车、水带、三盏灯、七只浮球等。 | 鱼/冰/细物用多种 paint、emissive；刻度/价目/挂牌用 Canvas 纹理，灯有光晕；台秤指针由 `onUpdate` 微摆。 | 低（整组）；单个静态家具可另行考虑 | 单独家具可能有建模复用价值。 | 陈设多、随机细节和光照层次密，整体重做工作量大；指针/贴花/冰鱼若烘焙即失还原。 | P3，保留 TS |
| 候船室外壳 | [waitingRoom.ts](../src/renderer/src/pages/harbor/scene/buildings/waitingRoom.ts#L1-L712)。布置约 8×8m、墙高 3.9m。木地板/墙板/四扇大窗/格栅移门/四面坡金属屋面/檐口；独立 tri 未测。 | 多为 `paint`；窗玻璃为雨珠 Shader，门头/站牌/锈渍为 `textured`，有檐灯、滴水、屋顶停栖。未发现外墙风摆帘。 | 中（静态外壳） | 可作为独立建筑资产维护，尤其屋面/网格门窗件。 | 仿木构造、屋面接缝和贴片对齐不能走样；灯光、玻璃、挂点须拆出；现成合批已压掉大量静态 painted 成本。 | P3 |
| 候船室室内 | [waitingRoomInterior.ts](../src/renderer/src/pages/harbor/scene/buildings/waitingRoomInterior.ts#L1-L788)。三组衣帽架、时刻表、挂钟/指针/摆锤、海报、留言板、暖炉、盆栽（四十片叶）、伞架、落地电风扇、吸顶灯等。 | 表盘/海报/时刻表为 Canvas `textured`，若干灯/装饰为 emissive；**钟表指针、摆锤和电风扇转子**是 `onUpdate` 动态件。源码注释的「风车」指电风扇转子；风摆门帘实际在民家阳台，不在候船室。 | 低（整组） | 个别静态大件有资产化余地。 | 小物密度高、随手势和贴图位置强相关；动态指针/转子必须保留独立轴心。 | P3，保留 TS |
| 自动贩卖机 | [vendingMachine.ts](../src/renderer/src/pages/harbor/scene/props/vendingMachine.ts#L21-L353)：约 1.6m 级单体，机壳/棚顶/三排六列商品共 18 件由大量颜色 paint 构成，旁有回收桶。独立 tri 未测。 | 机壳为 `paint`；暖白灯箱/价签/招牌为 `unlit` Canvas，冷热贴纸/回收/桶标与流锈是贴花，陈列窗为 `glass` 雨珠 Shader，有暖光晕、perch/drip。**源码中没有企划提到的动画指针或 `onUpdate`**。 | 中（静态 painted 机壳/货架）；整机低 | 机身可作为一款高可见道具资产；机壳与商品可分开编辑。 | 绘字、磨旧、商品色和发光层次极易走样；PBR/不透明玻璃不可接受；大量非 paint 面不能简单入批。 | P2（仅机壳，晚于 P1） |

### 3.2 灯塔专项：原版已还原代码 vs 现有 Sculta 试点

| 维度 | 当前原版还原 | 既有 Sculta 0.5.1 GLB 试点 | 判断 |
|---|---|---|---|
| 来源/状态 | [lighthouse.ts](../src/renderer/src/pages/harbor/scene/landscape/lighthouse.ts#L48-L386)，原版 `jg` 1584–1824 行移植；已挂载。 | [lighthouse.sculta](../assets-src/harbor/lighthouse.sculta#L1-L97) 生成 [lighthouse.glb](../src/renderer/src/assets/harbor/models/lighthouse.glb)；[HarborLighthouseModel.vue](../src/renderer/src/pages/harbor/scene/components/HarborLighthouseModel.vue#L1-L137) 未挂载。 | GLB 是历史试验件，不是当前画面基线。 |
| 坐标/包围 | 组位于 `L.LIGHTHOUSE`（x=8,y=1.7,z=-19.2），部件自局部 y=0 向上；按代码累加最高顶饰约 6.47m、塔基外半径约 1.46m（静态推算，不是实测包围盒）。 | 本次解析：局部 y=0…6.2m，x/z 各约 ±1.08m；资产 extras 标 `sculta_version=0.5.1`、`sculta_yup=true`、单位 m。 | 同为底座落地的 Y-up、单位一致；**高度/体量不等价**，不能原样当作原版复制。 |
| 塔基/塔身 | 两级八边形基座；五段线性收分锥台（底半径约 0.98、顶约 0.70，28 边），带明确 gloss/emissive 的暖白/朱红漆。 | 48 段旋转体叠合的近圆柱分段，半径阶梯与配色分界不同；全部为 GLB PBR 材质。 | 轮廓与高光带会变，需重建而非仅替换材质。 |
| 门/窗/铭牌 | 拱门、门楣/踏步/把手；六扇带铁框十字的圆形舷窗；96×192 Canvas 竖排「汐見港灯台」铭牌。 | 深蓝简化门/球把；四个深蓝矩形类窗；无铭牌、无该贴图/UV。 | 近景辨识点缺失；铭牌应保留为外部贴花或带 UV 的独立 `textured` 网格。 |
| 平台/栏杆 | 环形平台、**18 根立柱 + 6 根斜撑**、上下扶手圈；3 个海鸥停栖点、2 个滴水点。 | 解析到 12 根柱的 `rail_posts`、上下栏杆圆环，无斜撑，无挂点。 | 剪影和挂点均不等价；FX 不会自动跟着新几何出现。 |
| 灯室/顶 | 基座、10 根铜窗棂、半透明带雨珠的圆筒玻璃、可色变灯芯、四道黄铜箍、压扁半球穹顶、八条经肋、顶饰。 | 8 根铜棂、封闭实心旋转体 `lantern_glass`（无开口）；PBR emissive 材质，红色穹顶/黄铜球较简化。 | 不能用 PBR 玻璃替代原 `glass`；灯芯色变/光束属于独立动态件。 |
| 材质/合批 | `paint` 静态件可入 landscape 根组合批；玻璃/灯芯/光束 `noMerge` 且有 layer/renderOrder 规则。 | 本次解析 9 材质条目仅 7 个唯一名：`harbor_navy`×2、`harbor_red`×2（粗糙度不同），另有 concrete/white/iron/glass/brass；仅 POSITION+NORMAL。 | 按名字映射会丢不同 gloss/emissive；两个同名不同参数的槽无法区分。 |
| 加载/成本 | 原版由共享 `ctx.geo` 和材质库构建，参与完整管线。 | 21 个节点引用、20 份唯一 mesh；**按节点引用索引计数 6,186 tri，去重唯一 mesh 为 6,058 tri**（差 128 即复用的 `lantern_base`）。文档旧值 6,058 是唯一 mesh 口径；`--strict` 水密亦为文档记录、本次未重跑。历史交接记试点早期曾使无头 draw 约 23→37，那是占位场景对照，且组件直接用 21 个 GLB 节点网格，不是当前管线实测。 | GLB 不自动变快；现组件没设置 cast/receiveShadow、没设 layer/renderOrder、没入批，且玻璃映射到 `gold` 的不透明 paint。 |

### 3.3 船只：四艘都已在 `dynamic` 分组内合批

共同事实：[buildBoats.ts](../src/renderer/src/pages/harbor/scene/boats/buildBoats.ts#L77-L580) 以 `geo.rng(77)` 建四艘，船组 `userData.dynamic=true`；[batching.ts](../src/renderer/src/pages/harbor/scene/core/batching.ts#L232-L250) 也会合并 `dynamic` 分组内的静态 painted 子网格，再将成组摇动。船壳是参数曲面与色带（[hull.ts](../src/renderer/src/pages/harbor/scene/boats/hull.ts#L244-L383)），不是等截面硬表面。原版 boats 全组实测 140,894 tri，含全部动态与非 paint，不能归给某一艘。

| 候选 | 源码/规模线索 | 依赖 | 适配度 | 预期收益 | 主要风险 | 优先级 |
|---|---|---|---|---|---|---|
| angler 汐風丸 | [layout.ts](../src/renderer/src/pages/harbor/scene/data/layout.ts#L171-L180)：9.4×3.2m；长驾驶舱、旋转雷达、舵轮、钓竿/撑杆、救生圈、甲板渔获等（[superstructure.ts](../src/renderer/src/pages/harbor/scene/boats/superstructure.ts#L129-L318)）。 | paint 船壳/舱体；图集船名/注册号/渔获照片为 `textured` 贴壳；玻璃合并批次、仪表屏幕 Shader、舱内光束/焦散/挂点；整组随波及舵轮/雷达。 | 整船低；静态 painted 壳/舱中 | 可把最显眼的船壳与固定舱体资产化。 | 参数曲面与色带贴合、锈斑、贴花随壳法线；层级/枢轴拆错即丢摇晃或动画。 | P3（局部静态件将来才研究） |
| fisher 第三はるか | layout：9×3m；驾驶舱、桅架、气球号角、串灯、大渔旗、挡板、浮标、鱼筐/桶及甲板小油桶（[superstructure.ts](../src/renderer/src/pages/harbor/scene/boats/superstructure.ts#L468-L508)）。 | 除共同项外，大渔旗为图集 UV + `aSway` 顶点动画且双面镜像；串灯/缆索、桶筐小物、舱设备、挂点。 | 整船低；静态 painted 舱壳中 | 舱壳/结构件可拆分维护。 | 帆布/绳索/号角/舱内设备多，旗面风摆不可烘焙；单只甲板小桶无独立资产价值。 | P3 |
| small つばめ丸 | layout：7×2.5m；小型舱、木顶、倾斜挡风、可动舵轮、舷外机、救生圈、渔获筐/浮标/锚/杆。 | paint 为主，挡风玻璃、仪表、图集贴花、旗帜风摆，舵轮独立 `dynamic`，整船随波。 | 中低 | 小舱/舷外机等硬件的重复建模规范可复用。 | 尺寸小、外观不规则，玻璃和薄杆比例易失真；静态部分已合批。 | P3 |
| skiff こはる | layout：5.6×2.1m；敞篷木艇，无驾驶舱；板条、三座板、肋骨、两支桨、舷外机、保温箱等（[superstructure.ts](../src/renderer/src/pages/harbor/scene/boats/superstructure.ts#L621-L717)）。 | 木色 paint、绳/桨/设备；整船随波，skiff 另有两根登岸动态缆；没有驾驶舱玻璃/仪表层，但 hull 仍为参数曲面。 | 中（外壳/座板/桨作为静态涂色件） | 相对其他船更适合 Sculta 的实体硬木件。 | 船壳仍按水线/曲率成形，原版细节丰富；只做桨/座板收益太小，整艇仍须保动态层。 | P3 |

**船只建议：** 不把四艘船改成一个或四个「带全部设备的 GLB」。若将来立项，最多只替换**固定 painted 船壳/舱壁等静态子件**并仍挂在原动态 Group 下；线缆、旗帜、玻璃、仪表屏幕、贴花、逐帧驱动的舵轮/雷达和挂点保留 three.js/TS。当前首版不应动船。

### 3.4 道具与码头作业设备

| 候选 | 当前实现与规模线索（源码清点，非 tri 测量） | 动态/着色器/贴图依赖 | 适配度 | 预期收益 | 主要风险 | 优先级 |
|---|---|---|---|---|---|---|
| 系船柱 | [details.ts](../src/renderer/src/pages/harbor/scene/terrain/details.ts#L78-L121)；`BOLLARDS` 九处，法兰/锈圈/四螺栓/锥台柱身/双层帽/压扁球顶/吊环。 | 仅三种 `paint`（深铁、浅铁、锈），静态；各注册一个 `bollard` 停栖点（挂根组）。 | **高** | 一份资产九用；验证坐标、gloss、阴影/反射/合批与停栖坐标。 | 轮廓或光泽略变会改小件层级；异步加载错过合批。 | **P0** |
| 手摇绞盘 | [quayEquipment.ts](../src/renderer/src/pages/harbor/scene/props/quayEquipment.ts#L230-L351)；一座，含五孔大/小齿盘、三角孔支架、卷筒、13 圈钢缆、曲柄与锈屑。 | 全部共享 `paint`、静态；无贴图、无逐帧动作、无挂点。 | **高** | 典型 CSG/孔洞/机械装配示范；可把复杂代码最密的单件转成可编辑资产。 | 齿形、盘绳、锈屑位置及金属高光需 A/B；一次性单件、已合批，收益在维护而非帧时间。 | **P1** |
| 灯柱/系泊高杆 | [lamps.ts](../src/renderer/src/pages/harbor/scene/props/lamps.ts#L18-L252)；四座灯柱（`LAMP_H=6.8`）加两根高杆，灯架/铜绿伞帽/卷草支臂/螺栓/反光钉/梯钉。 | 主体为 `paint`（含 emissive 灯芯、BackSide 灯罩内面、gloss）；灯顶光晕、perch/drip、9 根静态 paint 悬垂缆绳与两处黄色警示套标；灯杆锈斑用固定随机。 | 高（刚性 painted 灯体）；辅助件中低 | 四处复用、造型复杂，适合沉淀装饰性硬表面规范。 | 材质 finish/双面侧、薄支臂和重复细节多；光晕/挂点/线缆须留代码，工作量和视觉风险高于绞盘。 | **P1，晚于绞盘验证** |
| 吊杆 | [quayEquipment.ts](../src/renderer/src/pages/harbor/scene/props/quayEquipment.ts#L353-L448)；一座；底座/桅柱/斜撑/滑轮/绳盘静态，悬吊绳钩为动态组。 | 固定件用 `paint`；吊钩 `userData.dynamic`、`onUpdate` 双侧轻摆；有挂点；钢索/盘绳为静态 paint。 | 中高（仅固定主体） | 可将固定桅架/滑轮实名建模、保留小动态层。 | 动态钩与锚点必须拆开，随波/停栖不得漂移；单座收益有限。 | P2 |
| 晾网架及仓库外墙挂饰 | quayEquipment 69–228、606–732 行；一座三跨架、四张编织网（sway/noMerge）、约数十浮球环、滚筒网团、多根挂绳；外墙三张风摆网/玻璃浮球。 | 支架/浮体/绳可 paint；网是 `mats.sway` 或专用风摆几何，`noMerge`；挂点。 | 低（整组）；仅静态管架中 | 管架/浮球可资产化，但风摆网才是主要观感。 | 半径 0.016 的环/细绳多，GLB 易过密或失细；拆走动态网后剩静态架收益小。 | P3 |
| 泡沫鱼箱/冰鲜鱼 | [fishBoxes.ts](../src/renderer/src/pages/harbor/scene/props/fishBoxes.ts#L119-L182)；代码清点 A/B 两摊共 12 只白箱，尺寸 1.18×0.44×0.78m。各箱含薄壁/翻边筋、随机色调、贴纸、冰面、每展示箱 40 块碎冰和鱼组。 | 箱壁/冰块/鱼为多 gloss/emissive `paint`；标签是 `textured` 贴花，风化依赖 Canvas；无自身运动。 | 中（空箱壳）；整摊含内容低 | 通用空箱壳可做多风格变体，模型可读性好。 | 随机陈设/内容才是画面；GLB 化薄壁与鱼群成本高，贴花仍须外置，已合批。 | P3 |
| 塑料周转筐与木托盘 | 同文件 194–313、315–367 行；清点 9 只筐（含盘绳圈/浮球填充）和 2 个木托盘；条纹栅格、把手孔、九条板/垫梁。 | 筐/托盘是随机色 `paint`，盘绳与浮球亦可 paint；静态，无独立贴图。 | 中高（空筐/托盘模板）；整堆低 | 稳定、可复用、规则尺寸，适合作为第二阶段资产库条目。 | 不同填充/缩放/朝向和部分几何已入批；先做通用壳并保留内盛物代码才有意义，当前收益小。 | P2/P3：留待规范成熟，非首批必做 |
| 成组浮标 | quayEquipment 450–604 行；四只（2 个 24 段旋转体、锈环/藤壶，其中一只青绿带灯杆与橙旗），另有静态串绳。 | 浮体/环为 `paint`；腰部编号带用 512×80 Canvas `textured`、共 4 种专有材质，非白模；旗是静态橙色 paint，没有风摆补丁。 | 中（仅浮体外壳） | 可复用旋转体硬表面，做几何规整。 | 四只颜色/编号/比例/倾斜不同，纹理环独立是核心；做了也不能整组入批或省贴图。 | P3 |
| 渔港大招牌、警示牌、救生圈、旗串 | [signsFlags.ts](../src/renderer/src/pages/harbor/scene/props/signsFlags.ts#L1-L528)：Canvas 大招牌/黄黑警示牌、管柱、雨檐与花槽、救生圈；风向袋五节与风标动态；多面渔旗/三角串旗风摆。 | 牌面 `unlit`/`textured`；管柱为 paint；风向袋逐节 `onUpdate`；旗有 aSway 顶点着色及动态组。 | 牌架中低；牌面/旗帜不适用 | 仅牌柱/框/雨檐可成为极小资产。 | 辨识字样与动态布料全不归 Sculta；拆完只剩简单方圆柱，收益近零。 | P3，保留纹理与代码 |
| 乐器箱、保温瓶、沙滩伞 | [instrumentCases.ts](../src/renderer/src/pages/harbor/scene/props/instrumentCases.ts#L1-L672)：两只金属箱及贴纸/锁扣、瓶杯、乐谱、透明圆顶伞；230 颗实例化水珠与五只呼吸光晕。 | 箱体可 paint；贴纸/乐谱 `textured`，伞布 `glass` Shader 不合并，水珠 `InstancedMesh` unlit，光晕/滴水逐帧。 | 箱壳中低；伞整体不适用 | 两只箱壳可做坐标/贴花宿主实验。 | 贴花定位繁琐、数量少；伞的透明雨珠与实例水滴无法由静态 GLB 替代。 | P3 |

> 对「油桶」的核对：当前源码没有独立成组、可单独替换的通用油桶道具；有 fisher 甲板上一只小圆桶及消防/回收桶等附属件，它们不构成高优先级候选。桶、绳索等附属小件只有在所属资产边界拆清后才一起考虑。

### 3.5 消波块、砌石与明确不适合的部分

| 候选 | 当前实现与规模线索 | 依赖/为什么不对口 | 适配度 | 收益/风险判断 | 优先级 |
|---|---|---|---|---|---|
| 四脚消波块 | [shoreDetails.ts](../src/renderer/src/pages/harbor/scene/landscape/shoreDetails.ts#L638-L774)：同一程序生成的 `createTetrapodGeometry()` 供给 `tidalBlocks.add(...)`，随机姿态/四种水泥色/缩放/潮位，**最终并入潮痕顶点色合并网格，并非独立 InstancedMesh**。四堆区的目标数量合计 105（拒绝采样可能少收）；远堤散件数量依赖随机步长，本次未运行故未清点实际块数。 | 依赖顶点色/矩阵累积、专用潮痕材质、随机数与停栖/随机序列；独立 tri 未测，landscape 合计含其它对象。 | 低（运行时整块 GLB） | 若 Sculta 只重做**一个**更规整的母几何，仍可喂给现有合并器/实例化，但只是离线建模选项；直接逐块 GLB 或 PBR 材质会增对象/材质风险。当前原程序化几何已一次生成、复用一个几何，收益小。 | P3，不做 GLB 替换 |
| 岸壁砌石、挡墙压顶、护角、台阶、斜坡砌石 | [buildTerrain.ts](../src/renderer/src/pages/harbor/scene/terrain/buildTerrain.ts#L39-L79) 将累计三角形合成单个 `masonry`；[masonryMaterial.ts](../src/renderer/src/pages/harbor/scene/terrain/masonryMaterial.ts#L1-L109) 顶点色 + `terrain-masonry` 修补（盐渍/潮线/藻带/深水色）；[quayWalls.ts](../src/renderer/src/pages/harbor/scene/terrain/quayWalls.ts#L38-L145) 七段错缝石块/压顶/护角与随机崩角。 | 专用着色器、顶点色、随机砌缝/崩缺，整体已合成一个网格。 | 不适用 | 换固定 GLB 会丢随机错缝和程序化细碎缺口，且可能增材质槽；无收益。 | P3，保留代码 |
| 四栋民家、台阶、石灯笼/陶罐、山体挡墙、树石与植被 | [buildLandscape.ts](../src/renderer/src/pages/harbor/scene/landscape/buildLandscape.ts#L178-L1451) 等；多轮随机木条/瓦条、叶团/花、草帘与风摆三角网格；landscape 原版实测 247,792 tri 包含这些、灯塔与堤岸。 | 随机排布、团簇有机形、大量 `aSway`/`sway` 变体与颜色散布；民家有滴水/停栖局部坐标。 | 低/不适用 | 单栋民家壳体可另议，但整片景观资产化工作巨大且高概率失细节；首版保留生成算法。 | P3 |
| 湿地面、码头铺装细节、水面/水体、地形附属小件 | [terrain/wetGround.ts](../src/renderer/src/pages/harbor/scene/terrain/wetGround.ts#L44) 等；rain ripples/fbm、水洼循环、反射采样；[water/waterSurface.ts](../src/renderer/src/pages/harbor/scene/water/waterSurface.ts)；terrain 原版实测 223,966 tri。 | 自写 Shader、Reflection RT/矩阵/天气更新；[quayWalls.ts](../src/renderer/src/pages/harbor/scene/terrain/quayWalls.ts#L250-L280) 的贝类/藤壶为 InstancedMesh，另有海藻风摆。 | 不适用（壳体、水体、湿地） | Sculta 无实时水面/湿地面/反射材质或每帧驱动收益；烘焙会失雨滴、倒影、水洼动态。 | P3，必须保留 three/TS |
| 天空、雨、水花、海鸥、鱼/水草、彩虹、雾、光柱、灯芯/光晕 | [fx/buildFx.ts](../src/renderer/src/pages/harbor/scene/fx/buildFx.ts#L1-L127)、[fx/rain.ts](../src/renderer/src/pages/harbor/scene/fx/rain.ts)、[fx/gulls.ts](../src/renderer/src/pages/harbor/scene/fx/gulls.ts)；原版 FX 实测 61,612 tri，雨丝 4,200 条等（性能预案）。 | 顶点/片元动画、实例化、Sprite/透明混合、状态机、雨滴与天气 uniform；FX 还读取停栖/滴水挂点。 | 不适用 | 与静态多边形资产正交；GLB 不能替代动画与着色器。 | P3，保留代码 |
| 招牌字/船名/海报/价签/铭牌/潮汐表/做旧贴片等 | 文档记原始 45 张运行时 Canvas 纹理；静态搜索源码约有 35 处 `canvasTexture(` 调用点（循环可生成多于调用点的纹理，不能把 35 当运行时张数）。交付现状多数仍 Canvas，只有 landscape 接入 PNG，其中告示牌实际使用（[主方案 §6.1](./港景场景复刻方案分析.md#L271-L288)）。 | `textured` toon（部分 `unlit`/透明）在世界坐标平面上采样；透明图/字体/做旧/UV 图集是独立问题。 | 不适用（作内容） | 可由 GLB 提供带 UV 的宿主网格，但纹理本身仍由 Canvas/PNG 生成或加载；若改 PBR 贴图/重绘会改画风和日文文字。PNG 统一或图集化是另一条工作流，不是 Sculta 的收益。 | 独立评估；不要捆绑 |

## 4. 工程落地约束与验收要点（供将来获批实施时使用）

### 4.1 局部坐标、单位和几何契约

- **先在资产规范中固定坐标。** 现有 [lighthouse.sculta](../assets-src/harbor/lighthouse.sculta#L1-L4) 在 Sculta 源用 Z-up、米制，导出 GLB 转 Y-up；地块摆放仍由 [layout.ts](../src/renderer/src/pages/harbor/scene/data/layout.ts#L140-L226) 和原组变换负责。每件资产固定「底座落地中心在局部原点、+Y 向上、+Z 为正面」；朝向不对称件须明确前向。船壳局部沿 X 为长轴、原组还带 `def.ry`，不得擅自把包围盒中心当新原点或烘焙世界坐标。
- 源文件单位米，GLB 导出后核对 `scale≈1`、无非预期负缩放/镜像；用少量轴向标记件验证 Z-up→Y-up 后的前后/左右没有反转。不要把原版的 `layout` 点位烘进每个实例的 GLB，否则不能复用且动态变换更难接。
- 保留硬边/平滑分组和正确外法线/绕序。港景多处是 `FrontSide`；构造轮廓、金属高光、反射层与深度描边对法线/裂缝/双面极敏感，倒角不可大到改剪影。GLB 现有 `harbor_glass` 是封闭旋转体，不能作为雨珠玻璃替代。
- 首期只承诺 `paint` 件，**不需要也不应依赖 GLB 自带的 PBR 颜色、金属度、粗糙度或 emissive 来出画面**。当前试点导出没有 UV、COLOR_0、TANGENT；若将来某面确实需要贴图/顶点色，必须先设计受支持的材质/合批分支，不可假设自动保留。

### 4.2 材质槽必须映射回港景 toon

- [toon.ts](../src/renderer/src/pages/harbor/scene/materials/toon.ts#L245-L258) 的 `paint(color,{gloss,emissive,side})` 按参数缓存；gloss/emissive 进入修补后的高光/菲涅尔与自发光（[toon.ts L190-L205](../src/renderer/src/pages/harbor/scene/materials/toon.ts#L190-L205)）。GLB 的 metallic/roughness 不会被这三个 uniform 读取。
- 材质映射建议写成**显式语义表**：GLB 名 → `{palette/color, gloss, emissive, side}`；同颜色的不同 finish 分开命名，不能像现有试点只按 `material.name→palette` 取默认值。当前 `harbor_navy`、`harbor_red` 各有两个参数不同的重名条目，需治理。
- `glass`（雨珠/斜雨痕 Shader）、`unlit`（灯箱、屏幕、闪烁/色变灯芯）、`textured`/sway（图集、贴花、风摆）、`buildingPuddle`/湿地面/水等着色器**不得塞进 paint 材质映射**；这些面要么不进 GLB、要么拆成独立附层保留原材质。
- 减少材质槽（一资产只保留真正需要的 paint finish，相同参数共用），否则即使最终都合批，加载时仍要解析/建网格，任何 `noMerge` 的小面都会变成额外 draw。共享 `mats.paint` 不会自动合并 draw；同一材质多网格仍各是一次绘制，只有 batching 才会合并。

### 4.3 静态合批与异步加载的硬约束

- [batching.ts](../src/renderer/src/pages/harbor/scene/core/batching.ts#L78-L93) 仅收：普通 Mesh（非 Instanced/蒙皮）、单材质、可见、无子节点、无 `noMerge/dynamic`、非 `PAINT_ATTR` 合批材质本身、有 position+normal、材质 `userData.paint`。然后把**材质颜色写入顶点色、把每材质的 gloss/emissive 写入 `aFx`**，按 `side/castShadow/receiveShadow/layers.mask/renderOrder` 分组生成 `paintBatched` 网格（169–218 行）。所以 GLB 必须换成共享 `mats.paint` 才能入选；**不要期待原始 GLB 的 PBR 材质、UV 贴图或 COLOR_0 自动合批**。
- 合批分组只看上述键，每组最终材质取 `material.side` 并回写顶点属性；因此 GLB 内不同 gloss/emissive 的 paint 子面可分在顶点层保留，前提是每个 Mesh 单材质且已替换为共享 paint。若一个 GLTF primitive 用多材质数组或自定义 Shader/Textured，则不满足，应按语义拆成独立受控件。
- **异步时机是当前试点的关键缺口。** [HarborRuntime.vue](../src/renderer/src/pages/harbor/scene/HarborRuntime.vue#L187-L220) 在首帧渲染前调用 `batchReadyHarborRoots`；[batching.ts L232-L250](../src/renderer/src/pages/harbor/scene/core/batching.ts#L232-L250) 一遇 `batchRoot` 或 `dynamic` 便置 `harborBatchDone=true`，以后不再扫该根组。故未来若在模块已入场景/已合批后由 `GLTFLoader.loadAsync()` 才把新网格挂进 terrain/landscape/props/boats，**这些网格会漏批**，也不会再享受小件规则。必须在所属根组首次渲染前预载/组装好，或另设明确的「未齐/失效重建合批」机制；这不是本次可默默改掉的细节。
- 上条同样适用于船：静态船壳只应在所属 `dynamic` 船组被首次扫描前随组齐备，才会被合进船内批并随组摇动；不能烘成逐帧移动的 GLB 动画。`?nobatch` 是将来验证画面的调试口，不是上线依赖。

### 4.4 阴影、反射、层、排序与小件规则

- [batching.ts L96-L108](../src/renderer/src/pages/harbor/scene/core/batching.ts#L96-L108)：世界包围球半径 `<0.34` 的 painted/实例件进 `layer 1`（不反射、主相机仍可见），`<0.13` 不投影；`NOREFLECT` 不等于免投影（[性能预案 L55-L59](./港景场景性能优化与渐进降级预案.md#L53-L59)）。换成极高面数小件不改变这层逻辑；换坐标/缩放会改变半径，进而悄悄改变反射/阴影资格。
- `GLTFLoader` 默认不替资产打开 cast/receiveShadow；现有灯塔组件也没有设置。将来每个刚性件必须按原基线逐类设置 `castShadow/receiveShadow`，并保留预期的 `layers`、`renderOrder`：如灯塔玻璃/光束在 layer1、光束 renderOrder 22、建筑/船玻璃合并层 renderOrder 8、`noMerge` 的雨珠/灯芯/旗网不能入静态批。大件塔身/灯柱体应在 layer0 参与反射并正确投影；细小螺栓等是否进 layer1 应由几何尺寸/规则判定并对照，不能全件一刀切关闭反射或阴影。
- 原版小规则会让细小 painted 件自动分层；一个 GLB 中同一材质合批可能把原本不同层/投影的零件放在不同 Mesh——导出时必须保留这些区域/对象，不能为少节点全焊在一个不可分 primitive 里。反之，不要为了追求少节点把所有不同 finish 塞进多材质数组。

### 4.5 动态拆分、挂点与贴花宿主

- **静态主体与动态层分界：** 船体/舱壁/固定甲板件可以在边界清晰时静态化；旗帜（aSway/图集 UV）、8 根动态缆绳、玻璃、屏幕、舵轮/雷达、滴水/挂点仍归代码。灯塔可考虑静态塔基/塔身/栏杆等 painted 件，但雨珠玻璃罩、灯芯、光晕、双光束、`onUpdate` 开关与旋转必须独立。贩卖机只考虑机壳/货架，玻璃、灯箱、文字贴花、价签、锈斑、光晕保留；候船室/仓库若未来测试，也只逐件拆静态大件，不动钟针/摆锤/风扇、台秤针、灯和贴花。
- `ctx.addPerch(object,x,y,z,kind)` 与 `addDrip(...)` 存的是**对象引用 + 相对该对象的局部坐标**（[worldState.ts L148-L155](../src/renderer/src/pages/harbor/scene/core/worldState.ts#L148-L155)），海鸥/雨系统消费它们。换宿主时要用新宿主/动态枢轴和同一局部位置重新登记，或把挂点绑定到明确的父锚点；例如系船柱在原版注册于 terrain 根组，替换后不能误加到未挂载的模板。保持注册顺序/随机抽取顺序，否则未替换的植被、颜色与停栖分配也可能改变。原灯塔 3 perch/2 drip、船每艘 5 个滴水点等都是验收清单，不是附带装饰。
- **贴花/文字与几何解耦：** Canvas/PNG 牌面、船名、贴纸、做旧流锈仍是 `textured`/`unlit` 平面，精确贴在旧几何表面。GLB 只能替换其宿主并保留点位/法线/偏移；禁止用 PBR 直接取代原 toon，亦不要为了迁移把原字体/日文布点重绘成烘图。若 GLB 带标志性平面（灯塔铭牌、招牌、船体色带贴花）则需 UV 和外置贴图层，不属于首批纯 paint 试点。

### 4.6 加载、释放、许可与版本

- 竞态：`GLTFLoader` 的 Promise 完成时组件可能已卸载；沿用 [HarborLighthouseModel.vue L99-L125](../src/renderer/src/pages/harbor/scene/components/HarborLighthouseModel.vue#L99-L125) 的「disposed 丢弃迟到结果」思路。迟到结果释放其几何/自有材质/纹理；成功的模型应只释放自有 GLB 几何与未映射原材质，**不释放共享 toon 材质**（[resources.ts L104-L122](../src/renderer/src/pages/harbor/scene/resources.ts#L104-L122) 统一释放材质库，合批几何由 `disposeHarborBatching` 释放）。若多实例克隆共享 geometry，不能每个实例重复 dispose 底层 GPU 资源；若 batching 已移除原网格，原 GLB 几何仍应在卸载时释放。
- 加载期/失败时不能让场景半截入批或空挂点；需加载中/失败可见诊断与可回退旧 builder 的边界（将来实施，不在本次）。首次同步预载成功前不得标记根组已完成合批。
- **许可/版本：** 已核对本机 `node_modules/sculta-3d/package.json` 为 `0.5.1`、`license: GPL-3.0-or-later`；[package.json](../package.json#L20) 仅保留手工 `sculta:harbor-lighthouse` 脚本，`sculta-3d: 0.5.1` 在 devDependency，[pnpm-lock.yaml](../pnpm-lock.yaml#L2821) 锁住同版本。保持只作为开发期/离线建模 CLI，不把包、WASM 或 CLI 引入运行时/打包产物；固定 0.5.1，不随 caret/latest 漂移。CLI 的 GPL 对生成 GLB 是否构成衍生及分发义务取决于用法/管辖，本文不是法律意见；商用分发前应让合规负责人审查许可证/输出义务，不能依赖未来可能改许可的路线图。导出物还应由 CI/脚本复现，而非只提交无来源二进制。

### 4.7 视觉与工程验收（不要只验「更快」）

1. **同一基线：** 当前原版已还原则以当前 `/harbor` 为对照；每个资产至少默认机位、近景三向（正/侧/俯或背）及原始参考/既有截图。未获目标机与稳定截图条件前，不承诺通过。
2. **静态画面：** 轮廓/比例/接缝/倒圆、材质色相与明度、gloss 高光方向、自发光、双面/镂空、阴影接触、反射中是否有/无漂移；后处理描边不能出现因三角化/断边产生的新亮暗线。不要只看 Sculta studio 预览或 GLB 无 toon 的 PBR 预览下结论。
3. **行为：** 海鸥落在哪、檐口/船边滴水是否跟随；灯塔 L 事件开关/旋转/闪烁、玻璃雨珠；船首尾摇晃时静态件随组、缆绳跟随、旗面/舵轮/雷达仍动；建筑内钟表/摆锤/风扇/台秤针及贩卖机玻璃雨痕不受宿主替换影响。
4. **成本口径：** 分开报告主场景、反射/阴影/后处理；记录资产自身 tri、总可见 tri、总 draw calls、GLB 字节/解析与加载时间、目标机帧时间。**替换前后哪项变好、持平或变差都据实记录**；不把「节点少」「6k tri」「有合批」当成 GPU 成本已降低。验收可要求「不低于当前还原基线且无可见回归」，不能把未承诺的性能提升设为唯一门槛。

## 5. 建议推进路线与继续/停止条件

| 阶段 | 工作与交付 | 继续条件 | 放弃/回退条件 |
|---|---|---|---|
| 0 基线与规范（先获批准） | 不改默认画面：明确验收机位/天气、截图与成本记录；整理 `paint` finish 表、米制坐标/朝向、命名与 GLB 导出脚本。 | 当前基线可重复、材质/坐标表经负责人确认。 | 基线不稳定或规范不能覆盖 gloss/emissive/side；先不建模。 |
| 1 **P0 系船柱试点** | 仅重做一个通用柱源；导出含必要三色/gloss、正确法线/朝向的 GLB；批准后才接代码：预载同步入组、共享 paint、保层/阴影/停栖/释放；其余八个复用。 | 近景轮廓/光泽/阴影/反射符合基线；**成功走现有静态合批**且总成本不增；无动态 Sculta 运行时依赖；可重建可回退。 | 需长期破坏合批/改 over-all shader 才能还原，或视觉反复返工、源比 TS 更难维护即停。 |
| 2 固化规范，P1 绞盘→灯柱/高杆 | 用绞盘验证孔洞/齿形/金属细节；再仅替换灯体等刚性 painted 件，光晕/挂点/装饰附件留代码。 | 每件有独立 A/B 通过记录、状态与释放正确，材质/尺寸规范未因每件重写。 | 若只有「省代码」而无维护收益，或细节/随机装饰不可保真，停在 P0/绞盘，不扩范围。 |
| 3 批量稳定道具（有条件） | 只扩展确认为稳定模板的 painted 壳：可评估吊杆固定主体、空周转筐/托盘/鱼箱壳；内容、标签、玻璃、伞、杆线不烘入。逐件建/测，不一次性全量。 | 每件减少该部件维护复杂度、可复用且画面/批处理仍通过；不以替换数量作 KPI。 | 模板变体/贴花对齐成本过高、收益低于维护原函数，则该件不做；不要为了「全场景 GLB」硬做。 |
| 4 中型/大型最后考虑 | 灯塔静态主体按新版规范重制（若仍然需要）；贩卖机仅机壳；更大结构需单独立项。建筑与船默认不进入此阶段。 | 前阶段有可复用的材质/尺寸/合批/回归工具，且有明确维护或编辑需求；重型资产另行批准 A/B。 | 收益主要是展示/偏好而非维护、或需要牺牲动态/贴图/合批保真，则不继续；保留现有已还原实现。 |

**当前建议下一步只有一项：** 由负责人决定是否批准「系船柱 P0 验证」；在批准前不安装新包、不写资产/代码、不将本报告的优先级当成既定实施或性能承诺。现有灯塔资产应保持「保留的试验材料」，不直接替换当前已还原灯塔。

## 6. 主要依据索引

- 现状与交付：[组件化架构与迁移 §9](./港景场景组件化架构与迁移方案.md#L127-L162) · [交接文档 §7](./交接-港景场景复刻开工.md#L170-L185) · [主方案 §7](./港景场景复刻方案分析.md#L314-L388)。
- 管线：[HarborRuntime.vue](../src/renderer/src/pages/harbor/scene/HarborRuntime.vue#L170-L256) · [batching.ts](../src/renderer/src/pages/harbor/scene/core/batching.ts#L74-L251) · [toon.ts](../src/renderer/src/pages/harbor/scene/materials/toon.ts#L136-L405) · [buildContext.ts](../src/renderer/src/pages/harbor/scene/core/buildContext.ts#L26-L71) · [worldState.ts](../src/renderer/src/pages/harbor/scene/core/worldState.ts#L130-L184)。
- 试点：[lighthouse.sculta](../assets-src/harbor/lighthouse.sculta#L1-L97) · [lighthouse.glb](../src/renderer/src/assets/harbor/models/lighthouse.glb) · [HarborLighthouseModel.vue](../src/renderer/src/pages/harbor/scene/components/HarborLighthouseModel.vue#L22-L136) · 当前原版 [lighthouse.ts](../src/renderer/src/pages/harbor/scene/landscape/lighthouse.ts#L48-L386)。
- 分组证据：建筑 [buildings/](../src/renderer/src/pages/harbor/scene/buildings/) · 船 [boats/](../src/renderer/src/pages/harbor/scene/boats/) · 道具 [props/](../src/renderer/src/pages/harbor/scene/props/) · 地形 [terrain/](../src/renderer/src/pages/harbor/scene/terrain/) · 岸线 [shoreDetails.ts](../src/renderer/src/pages/harbor/scene/landscape/shoreDetails.ts#L518-L774) · 效果 [fx/](../src/renderer/src/pages/harbor/scene/fx/)。
- 外部只读参考：原版格式化源码 `D:/DSH_workspace_default/harbor-reference/`；45 张导出纹理 `D:/DSH_workspace_default/arenaofbias-harbor-scene/textures/`。本报告未启动 dev/Electron/浏览器，未运行新 Sculta 导出或基准，未测目标 GPU FPS。
