// 道路示例数据（替代原先的 road.json）：仅供演示与调试，道路组件本身不依赖这里的内容。
// 每条示例都是完整的 roadData：segments + roadStyles + laneWidth（统一取 DEFAULT_LANE_WIDTH）。
import { DEFAULT_LANE_WIDTH } from './common.js';

const LEG_LEN = 60;

const legAt = (id, deg, type = 'twoRoad') => {
	const rad = (deg * Math.PI) / 180;
	return {
		id,
		type,
		points: [[0, 0], [+(LEG_LEN * Math.cos(rad)).toFixed(1), +(LEG_LEN * Math.sin(rad)).toFixed(1)]]
	};
};

const exampleRoadData = segments => ({
	segments,
	roadStyles: {
		twoRoad: { laneCount: 2, laneColor: 'red' },
		fourRoad: { laneCount: 4, laneColor: 'red' }
	},
	laneWidth: DEFAULT_LANE_WIDTH
});

// 默认示例：多路口组合（原 road.json 的兜底数据）
const DEFAULT_EXAMPLE = {
	segments: [
		{ id: 1, points: [[-200, 0], [300, 0]], type: 'fourRoad' },
		{ id: 2, points: [[-200, 0], [-200, -200], [200, -70], [200, 70]], type: 'twoRoad' },
		{ id: 3, points: [[100, -300], [100, 300]], type: 'twoRoad' },
		{ id: 4, points: [[-200, 300], [100, 300]], type: 'fourRoad' },
		{ id: 5, points: [[100, -250], [300, -210]], type: 'twoRoad' },
		{ id: 6, points: [[-56.47, -153.35], [-55.9, 0]], type: 'twoRoad' },
		{ id: 7, points: [[7.34, 0], [6.14, -133.01]], type: 'twoRoad' },
	],
	roadStyles: {
		twoRoad: { laneCount: 2, laneColor: 'red' },
		fourRoad: { laneCount: 4, laneColor: 'red' }
	},
	laneWidth: DEFAULT_LANE_WIDTH
};

export function createRoadExamples() {
	return [
		{ name: '默认示例（多路口组合）', data: DEFAULT_EXAMPLE },
		{ name: 'Y 型三等分（120°×3）', data: exampleRoadData([legAt('L1', 0), legAt('L2', 120), legAt('L3', 240)]) },
		{ name: '十字路口（90°×4）', data: exampleRoadData([legAt('L1', 0), legAt('L2', 90), legAt('L3', 180), legAt('L4', 270)]) },
		{ name: 'T 型三叉路', data: exampleRoadData([legAt('L1', 0), legAt('L2', 180), legAt('L3', 90)]) },
		{ name: '五叉路（72°×5）', data: exampleRoadData([legAt('L1', 0), legAt('L2', 72), legAt('L3', 144), legAt('L4', 216), legAt('L5', 288)]) },
		{ name: '直角折线（单段）', data: exampleRoadData([{ id: 'P1', type: 'fourRoad', points: [[-40, 0], [0, 0], [0, 40]] }]) },
		{ name: '缓弯折线（单段）', data: exampleRoadData([{ id: 'P1', type: 'twoRoad', points: [[-40, 0], [0, 0], [30, 10]] }]) },
		{ name: 'Y 型非对称（110°/140°）', data: exampleRoadData([legAt('L1', 0), legAt('L2', 110), legAt('L3', 250)]) },
		{ name: '近距双路口', data: exampleRoadData([
			{ id: 'A', type: 'twoRoad', points: [[-60, 0], [60, 0]] },
			{ id: 'B', type: 'twoRoad', points: [[0, -30], [0, 20]] },
			{ id: 'C', type: 'twoRoad', points: [[30, -30], [30, 20]] }
		]) },
		// lineType: 'curve' 为二次贝塞尔样条：起点 start、终点 end、唯一控制点 control
		{ name: '曲线路段（二次贝塞尔）', data: exampleRoadData([
			{ id: 'C1', type: 'twoRoad', lineType: 'curve', start: [-110, -60], control: [-30, -140], end: [80, -50] }
		]) },
		{ name: '曲线 + 直线路口', data: exampleRoadData([
			{ id: 'C1', type: 'twoRoad', lineType: 'curve', start: [-110, 0], control: [-20, -80], end: [90, 0] },
			{ id: 'S1', type: 'fourRoad', points: [[0, -110], [0, 110]] }
		]) }
	];
}

// 深拷贝一份 roadData：绘制是在示例基础上追加路段，不能直接改示例对象本身
export function cloneRoadData(data) {
	return JSON.parse(JSON.stringify(data));
}

export const EMPTY_ROAD_DATA = {
	segments: [],
	roadStyles: {
		twoRoad: { laneCount: 2, laneColor: 'red' },
		fourRoad: { laneCount: 4, laneColor: 'red' }
	},
	laneWidth: DEFAULT_LANE_WIDTH
};