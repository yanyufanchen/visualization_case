// 组件库入口：按组件分包，road 组件放在 ./road 目录下。
// 后续新增其它绘制组件（建筑、植被等）时，在 libs 下新建同名目录并在这里统一导出。
export { RoadGenerator, installPlugins, definePlugin } from './road/index.js';
export {
	vectorsPlugin,
	polygonPlugin,
	meshPlugin,
	materialsPlugin,
	segmentsPlugin,
	intersectionsPlugin,
	trimsPlugin,
	cornerPlugin,
	carriagewayPlugin,
	paintPlugin,
	sidewalkPlugin
} from './road/index.js';
export { createRoadExamples, cloneRoadData, EMPTY_ROAD_DATA } from './road/examples.js';
export { DEFAULT_LANE_WIDTH } from './road/index.js';
export { RoadGenerator as default } from './road/index.js';