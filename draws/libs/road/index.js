import * as THREE from 'three/webgpu';
import { DEFAULT_LANE_LINE, installPlugins } from './common.js';
import { vectorsPlugin, polygonPlugin } from './geometry.js';
import { meshPlugin, materialsPlugin } from './materials.js';
import { segmentsPlugin, intersectionsPlugin, trimsPlugin, cornerPlugin } from './network.js';
import { carriagewayPlugin, paintPlugin, sidewalkPlugin } from './surfaces.js';

/**
 * 道路生成组件
 * 输入数据为 roadData：segments（中心线 points / 曲线的 start+end+control）+ roadStyles（道路类型样式）。
 * 结构上对齐 fork.js 的传送线：主路面对应"平面(surface)"，左右人行道对应"挡板(dangban)"。
 */
export class RoadGenerator {
	constructor(options = {}) {
		this.roadData = options.roadData || { segments: [], roadStyles: {} };
		this.laneLine = Object.assign({
			width: DEFAULT_LANE_LINE.width,
			color: null,
			style: DEFAULT_LANE_LINE.style,
			dashLength: DEFAULT_LANE_LINE.dashLength,
			gapLength: DEFAULT_LANE_LINE.gapLength,
			edge: DEFAULT_LANE_LINE.edge,
			edgeColor: null,
			edgeWidth: null,
			edgeStyle: DEFAULT_LANE_LINE.edgeStyle,
			edgeDouble: DEFAULT_LANE_LINE.edgeDouble,
			edgeSpacing: DEFAULT_LANE_LINE.edgeSpacing
		}, options.laneLine || {});
		this.sidewalkWidth = options.sidewalkWidth ?? 4;
		this.sidewalkHeight = options.sidewalkHeight ?? 0.2;
		this.carriagewayThickness = options.carriagewayThickness ?? 0.25;
		this.laneLineHeight = options.laneLineHeight ?? 0.02;

		this.group = new THREE.Group();
		this.group.name = 'RoadGenerator';
		this.segments = [];
		this.materialCache = {};

		this.build();
	}

	build() {
		this.group.traverse(obj => {
			if (obj.geometry) obj.geometry.dispose();
		});
		this.group.clear();
		// 节点材质会编译着色器，重建时复用缓存，避免拖动参数时反复编译
		this.segments = [];
		this.chainJoints = [];
		// 已铺补角件的登记表必须每次重建时清空：它只用于同一次生成内部去重，
		// 若跨次重建保留，第二次生成的所有补角都会被上一轮的残块判成「已铺过」而整块丢弃，
		// 表现就是拖动参数后路口补角沥青 / 人行道突然消失、露出背景。
		this._cwPieces = [];
		this._swPieces = [];
		this._swStrips = [];

		this.setData();
		this.computeIntersections();
		this.computeChainJoints();
		this.computeCrosswalkRanges();
		this.createCarriageways();
		this.createCarriagewayCorners();
		this.createSidewalks();
		this.createSidewalkCorners();
		this.createCrosswalks();
		this.createLaneLines();
		this.createLaneConnections();
	}

	update(options = {}) {
		if (options.roadData) this.roadData = options.roadData;
		if (options.laneLine) this.laneLine = Object.assign({}, this.laneLine, options.laneLine);
		if (options.sidewalkWidth != null) this.sidewalkWidth = options.sidewalkWidth;
		if (options.sidewalkHeight != null) this.sidewalkHeight = options.sidewalkHeight;
		this.build();
	}

	dispose() {
		this.group.traverse(obj => {
			if (obj.geometry) obj.geometry.dispose();
		});
		Object.values(this.materialCache).forEach(m => m.dispose());
		this.materialCache = {};
	}
}

installPlugins(RoadGenerator.prototype, [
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
]);

export { installPlugins, definePlugin, DEFAULT_LANE_WIDTH } from './common.js';
export { vectorsPlugin, polygonPlugin } from './geometry.js';
export { meshPlugin, materialsPlugin } from './materials.js';
export { segmentsPlugin, intersectionsPlugin, trimsPlugin, cornerPlugin } from './network.js';
export { carriagewayPlugin, paintPlugin, sidewalkPlugin } from './surfaces.js';
export default RoadGenerator;