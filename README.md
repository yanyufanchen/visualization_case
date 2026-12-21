# 可视化案例集

几个以 Three.js 为核心的程序化可视化 Demo，覆盖道路生成、园林场景、粒子物理三个方向。各案例相互独立，可单独运行。

## 环境要求

- 较新的 Chrome / Edge（`draws` 与 `particle` 依赖 WebGPU）
- Node.js 18+（`game001` 与 `particle` 使用 Vite）
- `draws` 通过 CDN 加载 three@0.187.0，首次运行需要联网

## 案例一览

| 目录 | 案例 | 技术栈 | 运行方式 |
| --- | --- | --- | --- |
| `draws/` | 道路绘制组件技术预演 | Three.js 0.187 WebGPU + TSL | 静态服务器 |
| `game001/` | 御龙入梦·圆明园 | Three.js 0.180 + Vite + ez-tree | Vite |
| `particle/` | 粒子案例库 | Three.js 0.187 + threejs-particle-fluids | Vite |

## draws — 道路绘制组件技术预演

把“画一条路”做成一块可复用的积木：输入路网数据，自动生成主路面、人行道、路口补角、斑马线和车道线。

- 道路类型支持两车道 / 四车道，结构支持直线、折线、二次贝塞尔曲线。
- 内置 11 组示例场景：多路口组合、Y 型三等分、十字路口、T 型三叉、五叉路、直角折线、缓弯折线、非对称 Y 型、近距双路口、曲线路段、曲线与直线相交。
- 画布上点击「开始绘制」，左键落点、右键结束，绘制过程中有吸附提示与实时预览；左下角可查看实时 `roadData` 数据结构树。
- `RoadGenerator` 与页面解耦：组件只认 `roadData`，输出一个 `THREE.Group`。`libs/road/` 内按几何、路网、铺装、材质拆成插件，后续可复用这套底座扩展建筑、植被等组件。
- 渲染优先使用 WebGPU，浏览器不支持时自动回退到 WebGL2。

运行（任选一种静态服务器，直接双击 `index.html` 会因 ES Module 限制无法加载）：

```powershell
npx serve draws
# 或
python -m http.server 8000 --directory draws
```

然后访问输出的地址。实现细节见 [道路绘制组件技术预演.md](draws/道路绘制组件技术预演.md)。

## game001 — 御龙入梦·圆明园

程序化构建的圆明园场景，支持御龙飞行与入园漫游两种模式，包含战斗、图鉴、时间与天气切换、舆图跳转等交互。场景模型、植被、地形与材质均由代码生成。

```powershell
cd game001
npm install
npm run dev
```

- `index.html`：园林主场景入口。
- `tangmen.html`：唐门·俪影飞星，纯程序化侠客演示（基础几何体拼接 + NodeMaterial/TSL，不使用外部模型或贴图）。
- `dist/`：构建产物，可直接静态服务；由于资源使用 `/assets` 等绝对路径，需要把 `dist` 作为站点根目录。
- `analysis/`：抓取与分析素材，已在 `.gitignore` 中忽略。

## particle — 粒子案例库

基于 `threejs-particle-fluids` 的粒子与流体案例集，通过左侧列表或数字键 1–8 切换：

| 编号 | 案例 | 内容 |
| --- | --- | --- |
| 01 | 星云粒子 | 12 万个点精灵组成四条旋臂，按半径渐变着色并缓慢自转 |
| 02 | 水坝溃决 | 高水柱崩塌，SPH 求解翻卷浪头与破碎液面 |
| 03 | 水滴入池 | 水滴坠入浅水，表面张力回拉并激起涟漪 |
| 04 | 风中布料 | 单角固定的布料在周期风场中鼓起、落下 |
| 05 | 果冻软体 | 形状匹配软体落地压扁再回弹 |
| 06 | 热烟羽流 | 热源驱动浮力，示踪粒子卷成蘑菇状烟柱 |
| 07 | 蜂蜜滴落 | 高黏度液体拉出细长糖丝缓慢流下 |
| 08 | 古典喷泉 | 三层石碗之间的水柱与水帘循环 |

```powershell
cd particle
npm install
npm run dev
```

该案例必须运行在 WebGPU 上（建议 Chrome / Edge 113+ 并开启硬件加速），不支持时会给出提示。`bench-voxel.mjs` 是体素化性能基准脚本，`dist/` 为构建产物。

## 目录结构

```
visualization_case/
├── draws/                 道路绘制组件与演示页面
│   ├── index.html         交互壳
│   ├── libs/road/         道路生成器（几何 / 路网 / 铺装 / 材质 / 示例）
│   ├── libs/index.js      组件库统一出口
│   └── 道路绘制组件技术预演.md
├── game001/               圆明园场景
│   ├── index.html         园林入口
│   ├── tangmen.html       唐门侠客入口
│   ├── src/               场景、龙、骑手、战斗、图鉴等源码
│   └── dist/              构建产物
└── particle/              粒子案例库
    ├── index.html
    ├── src/cases/         8 个粒子案例
    ├── src/lib/studio.js  场景与相机公共封装
    └── dist/              构建产物
```

`node_modules/`、`.vite/`、`game001/analysis/` 不入库。