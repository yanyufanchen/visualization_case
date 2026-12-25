import { float, fract, fwidth, smoothstep } from 'three/tsl';
export function definePlugin(name, methods) {
	return { name, methods };
}

export function installPlugins(target, plugins) {
	plugins.forEach(plugin => {
		Object.entries(plugin.methods).forEach(([key, fn]) => {
			Object.defineProperty(target, key, {
				value: fn,
				writable: true,
				configurable: true,
				enumerable: false
			});
		});
	});
	return target;
}

// 混凝土伸缩缝周期（米），与 roadPlotBuilder 保持一致
export const CONCRETE_JOINT_PERIOD = 1.2; // 混凝土伸缩缝周期（米）

// 斑马线参数（参考图1 红色标注）：条纹与行车方向平行（长轴沿行车方向铺满斑马线深度），
// 沿路宽方向均匀重复：条纹周期 1.2m、半宽 0.3m（白条 0.6m + 间隙 0.6m），
// 沿行车方向总深度 4.2m，与路口沥青面留出 CROSSWALK_GAP。
export const CROSSWALK_STRIPE_PERIOD = 1.2;	// 斑马线条纹周期（米）
export const CROSSWALK_STRIPE_HALF = 0.3; // 斑马线条纹半宽（米）
export const CROSSWALK_LENGTH = 4.2; // 斑马线总深度（米）
// 斑马线与路口沥青面之间的让距（米）
export const CROSSWALK_GAP = 0.6; // 斑马线与路口沥青面之间的让距（米）
// 斑马线涂料颜色（参照图的暖白）
export const CROSSWALK_COLOR = '#dedbd1';

// 折线拐点 / 端点相接道路的最小夹角正弦值（约 8.6°）：低于该值时按「连续直线段」处理。
// 原因：转角裁剪用 getCrossBandRange 求解，其分母 k = dirA · perpB ≈ sin(夹角)，
// 夹角趋近 0 时裁剪区间被放大到远超路段长度，整段人行道被裁掉、车道线被截断；
// 转角圆角的控制点（两条路缘延长线交点）也会被推到 halfW/tan(夹角) 米之外，
// 生成一条几十米长的悬空弧。夹角大于该值时转角区域才与道路宽度相称，可正常圆角。
export const CHAIN_JOINT_MIN_SIN = 0.15;

// 「同一个路口点」的判定容差（米）：绘制工具与示例数据都是把一条道路的端点放在
// 另一条道路的中心线上，坐标只保留两位小数（误差最大 5 mm），中心线交点因此会落在
// 端点之外几毫米。若按 1 mm 容差判定，这类端点相接的路口会被整对漏掉：两条道路之间
// 既没有裁剪也没有转角件，人行道直接铺到对方沥青上、路口外侧还露出 4×4 m 缺口。
// 该容差只用于「点是否落在路段上 / 是否算同一个点」这类拓扑判定，不参与几何计算。
export const JUNCTION_TOUCH_EPS = 0.05;

// 周期性网格线覆盖（混凝土伸缩缝）：按 period 重复，缝宽 halfWidth 米
export function gridLine(coord, period, halfWidth) {
	const g = coord.div(period);
	const d2 = float(0.5).sub(fract(g).sub(0.5).abs());
	const aa = fwidth(g).max(1e-4);
	const hw = halfWidth / period;
	return smoothstep(float(hw).add(aa), float(hw).sub(aa), d2);
}

// 像素级抗锯齿的实心细带：|coord| < halfWidth 处为 1，边缘过渡宽度随 fwidth 自适应，
// 细车道线在远处也不会闪烁（与 city.html 的 lineAA 同一做法）
export function lineAA(coord, halfWidth) {
	const aa = fwidth(coord).max(0.0001);
	return smoothstep(float(halfWidth).add(aa), float(halfWidth).sub(aa), coord.abs());
}

// 车道线默认样式（全局兜底）：细白标线（约 0.25m），边线默认是单条白色实线；
// edgeDouble 置为 true 时才会沿路缘画第二条平行线
export const DEFAULT_LANE_LINE = {
	width: 0.25,
	color: '#ffffff',
	style: 'dashed', // solid | dashed | double
	dashLength: 4,
	gapLength: 4,
	edge: true,
	edgeColor: null,
	edgeWidth: null,
	edgeStyle: 'solid',
	edgeDouble: false,
	edgeSpacing: 0.55
};

// 单车道默认宽度（米）：道路类型只决定车道数，车道宽度全局统一
export const DEFAULT_LANE_WIDTH = 3.5;

// 道路类型默认值：车道数 + 单车道宽度
export const DEFAULT_ROAD_TYPE = {
	twoRoad: { laneCount: 2, laneWidth: DEFAULT_LANE_WIDTH },
	fourRoad: { laneCount: 4, laneWidth: DEFAULT_LANE_WIDTH }
};
