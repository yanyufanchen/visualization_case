import * as THREE from 'file:///E:/项目/测试/particle/node_modules/three/build/three.webgpu.js';
import { color as tslColor, float, vec3, mix, smoothstep, fract, fwidth, mx_noise_float, mx_fractal_noise_float, positionWorld, normalWorld, uv } from 'file:///E:/项目/测试/particle/node_modules/three/build/three.tsl.js';

// 混凝土伸缩缝周期（米），与 roadPlotBuilder 保持一致
const CONCRETE_JOINT_PERIOD = 1.2;

// 周期性网格线覆盖（混凝土伸缩缝）：按 period 重复，缝宽 halfWidth 米
function gridLine(coord, period, halfWidth) {
	const g = coord.div(period);
	const d2 = float(0.5).sub(fract(g).sub(0.5).abs());
	const aa = fwidth(g).max(1e-4);
	const hw = halfWidth / period;
	return smoothstep(float(hw).add(aa), float(hw).sub(aa), d2);
}

// 车道线默认样式（全局兜底）
const DEFAULT_LANE_LINE = {
	width: 0.6,
	color: '#ffffff',
	style: 'dashed', // solid | dashed | double
	dashLength: 4,
	gapLength: 4,
	edge: true,
	edgeColor: null,
	edgeWidth: null
};

// 道路类型默认值：车道数 + 单车道宽度
const DEFAULT_ROAD_TYPE = {
	twoRoad: { laneCount: 2, laneWidth: 5 },
	fourRoad: { laneCount: 4, laneWidth: 5 }
};

/**
 * 道路生成组件
 * 结构上对齐 fork.js 的传送线：主路面对应"平面(surface)"，左右人行道对应"挡板(dangban)"。
 * 输入数据为 road.json：segments（中心线 start/end 的 xz 坐标）+ roadStyles（道路类型样式）。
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
			edgeWidth: null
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

	// xz 平面内逆时针旋转 90 度（与 fork.js 一致）
	rotate90(v) {
		return new THREE.Vector3(-v.z, 0, v.x);
	}

	crossXZ(a, b) {
		return a.x * b.z - a.z * b.x;
	}

	// 计算 xz 平面内两条直线的交点（与 fork.js 一致）
	lineIntersect(p1, d1, p2, d2) {
		const denom = this.crossXZ(d1, d2);
		if (Math.abs(denom) < 1e-9) return null;
		const diff = new THREE.Vector3(p2.x - p1.x, 0, p2.z - p1.z);
		const t = this.crossXZ(diff, d2) / denom;
		return { x: p1.x + t * d1.x, z: p1.z + t * d1.z };
	}

	// 车道线涂料材质（对齐 roadPlotBuilder.createCrosswalkMaterial）：
	// 涂料磨损噪点 + 骨料颗粒噪点，避免纯色塑料感。
	getMaterial(key, color) {
		if (!this.materialCache[key]) {
			const mat = new THREE.MeshStandardNodeMaterial({
				metalness: 0,
				roughness: 0.62
			});
			const world = positionWorld;
			const wear = mx_noise_float(world.mul(6)).mul(0.5).add(0.5);
			const grain = mx_noise_float(world.mul(30)).mul(0.5).add(0.5);
			mat.colorNode = tslColor(color).mul(wear.mul(0.12).add(grain.mul(0.05)).add(0.86));
			mat.roughnessNode = float(0.62);
			this.materialCache[key] = mat;
		}
		return this.materialCache[key];
	}

	// 沥青路面材质（对齐 roadPlotBuilder.createAsphaltMaterial / createJunctionMaterial）：
	// 世界空间程序化噪声，无贴图依赖，任意多边形挤出几何都能跨网格连续无缝。
	// 低频修补斑块 + 中频摊铺纹理 + 高频骨料颗粒 + 湿滑暗斑。
	createAsphaltMaterial() {
		if (this.materialCache.asphalt) return this.materialCache.asphalt;

		const mat = new THREE.MeshStandardNodeMaterial({
			metalness: 0.02,
			roughness: 0.93
		});

		const world = positionWorld;

		const blotch = mx_fractal_noise_float(world.mul(0.25), 3).mul(0.5).add(0.5);
		const base = mix(tslColor('#24262b'), tslColor('#3b3f46'), blotch);
		const grit = mx_noise_float(world.mul(9)).mul(0.5).add(0.5);
		const gritFine = mx_noise_float(world.mul(26)).mul(0.5).add(0.5);
		const asphalt = base.mul(grit.mul(0.16).add(gritFine.mul(0.06)).add(0.9));
		// 湿滑暗斑：低频噪声取高值区域压暗并降低粗糙度
		const wet = smoothstep(0.74, 0.96, mx_fractal_noise_float(world.mul(0.12), 2).mul(0.5).add(0.5));

		mat.colorNode = mix(asphalt, asphalt.mul(0.55), wet);
		mat.roughnessNode = mix(float(0.93), float(0.34), wet);

		this.materialCache.asphalt = mat;
		return mat;
	}

	// 混凝土人行道材质（对齐 roadPlotBuilder.createConcreteMaterial / createCurbMaterial）：
	// 顶面是带双向伸缩缝的混凝土铺装，侧壁（挤出侧面）按法线朝向切换为路缘石石头颗粒噪点。
	// UV 已在 createShapeGeometry 中改写为「沿路 / 沿路宽」的米制坐标，
	// 因此伸缩缝随道路走向对齐，斜交路段也不会被世界坐标割裂。
	createSidewalkMaterial() {
		if (this.materialCache.sidewalk) return this.materialCache.sidewalk;

		const mat = new THREE.MeshStandardNodeMaterial({
			metalness: 0,
			roughness: 0.9,
			side: THREE.DoubleSide
		});

		const coords = uv();
		const joints = gridLine(coords.x, CONCRETE_JOINT_PERIOD, 0.02).max(
			gridLine(coords.y, CONCRETE_JOINT_PERIOD, 0.02)
		);
		const speckle = mx_noise_float(vec3(coords.x, coords.y, 0).mul(14)).mul(0.5).add(0.5);
		const grain = mx_noise_float(vec3(coords.x, coords.y, 0).mul(38)).mul(0.5).add(0.5);
		const concrete = tslColor('#b9b7b1')
			.mul(speckle.mul(0.14).add(grain.mul(0.06)).add(0.82))
			.mul(joints.mul(-0.3).add(1));

		// 路缘石：世界空间石头颗粒噪点
		const world = positionWorld;
		const stoneSpeckle = mx_noise_float(world.mul(16)).mul(0.5).add(0.5);
		const stoneGrain = mx_noise_float(world.mul(42)).mul(0.5).add(0.5);
		const stone = tslColor('#9c9a94').mul(stoneSpeckle.mul(0.2).add(stoneGrain.mul(0.08)).add(0.78));

		// 法线朝上 = 铺装顶面（混凝土），法线水平 = 侧壁（路缘石）
		const flat = smoothstep(0.75, 0.95, normalWorld.y.abs());

		mat.colorNode = mix(stone, concrete, flat);
		mat.roughnessNode = mix(float(0.82), float(0.9), flat);

		this.materialCache.sidewalk = mat;
		return mat;
	}

	build() {
		this.group.traverse(obj => {
			if (obj.geometry) obj.geometry.dispose();
		});
		this.group.clear();
		// 节点材质会编译着色器，重建时复用缓存，避免拖动参数时反复编译
		this.segments = [];
		this.chainJoints = [];

		this.setData();
		this.computeIntersections();
		this.computeChainJoints();
		this.createCarriageways();
		this.createCarriagewayCorners();
		this.createSidewalks();
		this.createSidewalkCorners();
		this.createLaneLines();
	}

	setData() {
		const segmentsData = this.roadData.segments || [];
		const roadStyles = this.roadData.roadStyles || {};
		// 全局单车道宽度：两种道路（两车道/四车道）共用同一参数，道路类型只决定车道数
		const globalLaneWidth = Number(this.roadData.laneWidth) > 0 ? Number(this.roadData.laneWidth) : null;

		// 新结构：每条路段用 points 折线描述（2 个点即直线段，更多点即折线）。
		// 折线按相邻点对拆成若干直线子段，共享同一 chainId，几何算法仍按直线段处理。
		const segments = [];
		segmentsData.forEach(item => {
			const points = this.normalizePoints(item);
			if (points.length < 2) return;

			const typeDefault = DEFAULT_ROAD_TYPE[item.type] || DEFAULT_ROAD_TYPE.twoRoad;
			const typeStyle = roadStyles[item.type] || {};
			const laneCount = Number(typeStyle.laneCount) || typeDefault.laneCount;
			const laneWidth = globalLaneWidth != null
				? globalLaneWidth
				: (Number(typeStyle.laneWidth) || typeDefault.laneWidth);

			const carriagewayWidth = laneCount * laneWidth;
			const totalWidth = carriagewayWidth + this.sidewalkWidth * 2;
			const halfW = carriagewayWidth / 2;

			// 车道线最终配置优先级：用户自定义 > roadStyles 类型配置 > 全局默认
			const ll = this.laneLine;
			const laneLine = {
				width: ll.width != null ? ll.width : (typeStyle.laneLineWidth != null ? Number(typeStyle.laneLineWidth) : DEFAULT_LANE_LINE.width),
				color: ll.color || typeStyle.laneColor || DEFAULT_LANE_LINE.color,
				style: ll.style || typeStyle.laneLineStyle || DEFAULT_LANE_LINE.style,
				dashLength: ll.dashLength != null ? ll.dashLength : DEFAULT_LANE_LINE.dashLength,
				gapLength: ll.gapLength != null ? ll.gapLength : DEFAULT_LANE_LINE.gapLength,
				edge: ll.edge != null ? ll.edge : DEFAULT_LANE_LINE.edge,
				edgeColor: ll.edgeColor || ll.color || typeStyle.laneColor || DEFAULT_LANE_LINE.color,
				edgeWidth: ll.edgeWidth != null ? ll.edgeWidth : (ll.width != null ? ll.width : DEFAULT_LANE_LINE.width)
			};

			const partCount = points.length - 1;
			const chainSegs = [];
			for (let i = 1; i < points.length; i++) {
				const start = new THREE.Vector3(points[i - 1][0], 0, points[i - 1][1]);
				const end = new THREE.Vector3(points[i][0], 0, points[i][1]);
				const dir = end.clone().sub(start);
				dir.y = 0;
				const length = dir.length();
				if (length <= 1e-9) continue;
				dir.normalize();
				const perp = this.rotate90(dir);

				// 主路面四角（顺序 startA/startB/endB/endA，与 fork.js 一致）
				const polygon = [
					start.clone().add(perp.clone().multiplyScalar(halfW)),
					start.clone().add(perp.clone().multiplyScalar(-halfW)),
					end.clone().add(perp.clone().multiplyScalar(-halfW)),
					end.clone().add(perp.clone().multiplyScalar(halfW))
				];

				const seg = {
					id: item.id,
					chainId: item.id,
					part: i - 1,
					partCount,
					type: item.type,
					start, end, dir, perp, length,
					laneCount, laneWidth,
					carriagewayWidth, totalWidth, halfW,
					laneLine, polygon,
					intersections: []
				};
				segments.push(seg);
				chainSegs.push(seg);
			}

			// 同一折线的相邻子段在公共拐点处首尾相接（A 的终点 = B 的起点）。
			// 这里记录下来，后续按「两条道路端点相接」的 L 型转角规则补齐，
			// 否则拐点处既没有裁剪（人行道条带互穿），也没有圆角（沥青缺弧）。
			for (let i = 1; i < chainSegs.length; i++) {
				this.chainJoints.push({
					A: chainSegs[i - 1],
					B: chainSegs[i],
					P: chainSegs[i].start.clone()
				});
			}
		});
		this.segments = segments;
	}

	// 把路段的点列规整成 [[x, z], ...]：优先用新结构的 points，兼容旧的 start/end
	normalizePoints(item) {
		if (Array.isArray(item.points) && item.points.length >= 2) return item.points;
		if (Array.isArray(item.start) && Array.isArray(item.end)) return [item.start, item.end];
		return [];
	}

	computeIntersections() {
		for (let i = 0; i < this.segments.length; i++) {
			for (let j = i + 1; j < this.segments.length; j++) {
				const a = this.segments[i];
				const b = this.segments[j];
				// 同一折线拆出的相邻子段共享端点，会在线段端点处"相交"，不能当作路口
				if (a.chainId === b.chainId) continue;
				const p = this.lineIntersect(a.start, a.dir, b.start, b.dir);
				if (!p) continue;
				const ta = (p.x - a.start.x) * a.dir.x + (p.z - a.start.z) * a.dir.z;
				const tb = (p.x - b.start.x) * b.dir.x + (p.z - b.start.z) * b.dir.z;
				if (ta < -1e-3 || ta > a.length + 1e-3) continue;
				if (tb < -1e-3 || tb > b.length + 1e-3) continue;
				const point = new THREE.Vector3(p.x, 0, p.z);
				a.intersections.push({ point, t: THREE.MathUtils.clamp(ta, 0, a.length), crossRoad: b });
				b.intersections.push({ point, t: THREE.MathUtils.clamp(tb, 0, b.length), crossRoad: a });
			}
		}
		this.segments.forEach(seg => seg.intersections.sort((x, y) => x.t - y.t));
	}

	// 折线拐点视作「两条道路端点相接」的伪交叉口：
	// 写入 intersections 后，车道线与人行道在拐点处就会按与 L 型转角完全一致的规则裁剪
	// （内侧退到交叉段的人行道外沿、外侧保留到端点），再由转角件闭合。
	computeChainJoints() {
		this.chainJoints.forEach(({ A, B, P }) => {
			A.intersections.push({ point: P.clone(), t: A.length, crossRoad: B, chainJoint: true });
			B.intersections.push({ point: P.clone(), t: 0, crossRoad: A, chainJoint: true });
		});
		this.segments.forEach(seg => seg.intersections.sort((x, y) => x.t - y.t));
	}

	// 将裁剪区间列表转为可绘制区间（求补集，与 fork.js 的 getSubRanges 思路一致）
	rangesFromTrims(trims, totalLength) {
		if (!trims.length) return [{ t0: 0, t1: totalLength }];
		trims.sort((x, y) => x[0] - y[0]);
		const merged = [];
		trims.forEach(t => {
			if (!merged.length || t[0] > merged[merged.length - 1][1] + 1e-6) merged.push([t[0], t[1]]);
			else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], t[1]);
		});
		const result = [];
		let cursor = 0;
		merged.forEach(([a, b]) => {
			if (a > cursor + 1e-6) result.push({ t0: cursor, t1: a });
			cursor = Math.max(cursor, b);
		});
		if (cursor < totalLength - 1e-6) result.push({ t0: cursor, t1: totalLength });
		return result;
	}

	// 计算一条「沿本道路、相对中心线侧向偏移 offset」的线，进入/离开交叉道路车行道的沿路参数。
	// 该线的侧向偏移会随 offset 平移，因此必须以交叉口参数 int.t 为基准、并带上 c*offset 修正：
	//   s(t) = k*(t - int.t) + c*offset，其中 s 为该点到交叉道路中心线的有符号距离。
	// 只按中心线求解（忽略 offset）在 90° 时恰好正确，斜交时会让线穿过交叉道路路面。
	getCrossBandRange(segment, int, offset, half) {
		const B = int.crossRoad;
		const k = segment.dir.x * B.perp.x + segment.dir.z * B.perp.z;
		const c = segment.perp.x * B.perp.x + segment.perp.z * B.perp.z;
		if (Math.abs(k) < 1e-6) return null;
		const tA = int.t + (-half - c * offset) / k;
		const tB = int.t + (half - c * offset) / k;
		return [Math.min(tA, tB), Math.max(tA, tB)];
	}

	// 在交叉口处裁剪出可绘制区间
	// margin：额外收缩量，车道线保留 0.5 以避免与路面贴面，人行道用 0 以便与转角件无缝衔接
	getFreeRanges(segment, offset = 0, margin = 0.5) {
		const trims = [];
		segment.intersections.forEach(int => {
			// 折线拐点是同一道路的延续，只退到交叉段的路缘（半宽），分隔线可以贴近拐点；
			// 真实路口则退到交叉道路的人行道外沿，避免压到路口沥青面。
			const half = int.chainJoint ? int.crossRoad.halfW : int.crossRoad.totalWidth / 2;
			const band = this.getCrossBandRange(segment, int, offset, half);
			if (!band) return;
			trims.push([
				Math.max(0, band[0] - margin),
				Math.min(segment.length, band[1] + margin)
			]);
		});
		return this.rangesFromTrims(trims, segment.length);
	}

	// 道路某侧的可用区间：仅在交叉道路确实覆盖该侧时才裁剪。
	// 交叉道路从中间穿过时两侧都裁剪；端点相接（L/T 型）时只裁剪交叉道路车身所在的内侧，
	// 外侧保留到端点，由转角件衔接，避免被误切留下缝隙。
	getSideFreeRanges(segment, offset, margin = 0, onlyCarriageway = false) {
		const trims = [];
		segment.intersections.forEach(int => {
			const B = int.crossRoad;
			const tb = (int.point.x - B.start.x) * B.dir.x + (int.point.z - B.start.z) * B.dir.z;
			const bEndSign = tb < 1e-3 ? -1 : (tb > B.length - 1e-3 ? 1 : 0);
			let overlaps = bEndSign === 0;
			if (!overlaps) {
				// 交叉道路车身相对本道路中心线的侧向方向
				const bodyDir = bEndSign === 1 ? -1 : 1;
				const lateral = (B.dir.x * bodyDir) * segment.perp.x + (B.dir.z * bodyDir) * segment.perp.z;
				overlaps = Math.sign(lateral) === Math.sign(offset);
			}
			if (!overlaps) return;
			// onlyCarriageway：边线只压到交叉道路的路缘（半宽），人行道则压到人行道外沿（总宽）
			const half = onlyCarriageway ? B.halfW : B.totalWidth / 2;
			// 按本线的实际偏移裁剪：斜交时边线沿路方向多走/少走一段，
			// 只用中心线求解会让边线越过交叉道路路缘，压在路口沥青面上（多余边线）。
			const band = this.getCrossBandRange(segment, int, offset, half);
			if (!band) return;
			trims.push([
				Math.max(0, band[0] - margin),
				Math.min(segment.length, band[1] + margin)
			]);
		});
		return this.rangesFromTrims(trims, segment.length);
	}

	// uvFrame：按道路局部坐标重写 UV（u 沿道路、v 沿路宽），
	// 使铺装板缝随道路方向对齐，而不是始终对齐世界坐标轴。
	createShapeGeometry(polygon, depth, uvFrame = null) {
		const shape = new THREE.Shape();
		shape.moveTo(polygon[0].x, polygon[0].z);
		for (let i = 1; i < polygon.length; i++) shape.lineTo(polygon[i].x, polygon[i].z);
		shape.closePath();
		const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
		if (uvFrame) {
			const pos = geo.attributes.position;
			const uvAttr = geo.attributes.uv;
			const { origin, dir, perp } = uvFrame;
			for (let i = 0; i < pos.count; i++) {
				// 挤出几何的局部 x/y 即世界 x/z
				const dx = pos.getX(i) - origin.x;
				const dz = pos.getY(i) - origin.z;
				uvAttr.setXY(i, dx * dir.x + dz * dir.z, dx * perp.x + dz * perp.z);
			}
			uvAttr.needsUpdate = true;
		}
		return geo;
	}

	// 转角圆角曲线：以两条路缘延长线的交点为控制点的二次贝塞尔曲线。
	// 两端点分别落在两条路缘上，且两端切线严格平行于各自路缘，
	// 因此与直线段路缘平滑相接（不产生折角），直角与非直角转角均适用。
	// insetA / insetB：沿路缘方向的内缩量（边线取半个线宽，路面取 0）。
	getCornerCurve(A, B, P, sA, sB, insetA = 0, insetB = 0) {
		const uA = A.perp.clone().multiplyScalar(sA);
		const uB = B.perp.clone().multiplyScalar(sB);
		const ta = P.clone().add(uA.clone().multiplyScalar(Math.max(A.halfW - insetA, 1e-3)));
		const tb = P.clone().add(uB.clone().multiplyScalar(Math.max(B.halfW - insetB, 1e-3)));
		const va = P.clone().add(uA.clone().multiplyScalar(A.halfW));
		const vb = P.clone().add(uB.clone().multiplyScalar(B.halfW));
		const cross = this.lineIntersect(va, A.dir, vb, B.dir);
		const ctrl = cross ? new THREE.Vector3(cross.x, 0, cross.z) : va.clone().add(vb).sub(P);
		return { ta, tb, ctrl };
	}

	// 采样二次贝塞尔曲线
	sampleCornerCurve({ ta, tb, ctrl }, steps) {
		const pts = [];
		for (let i = 0; i <= steps; i++) {
			const t = i / steps;
			const k0 = (1 - t) * (1 - t);
			const k1 = 2 * t * (1 - t);
			const k2 = t * t;
			pts.push(ta.clone().multiplyScalar(k0)
				.add(ctrl.clone().multiplyScalar(k1))
				.add(tb.clone().multiplyScalar(k2)));
		}
		return pts;
	}

	// 沿曲线法线外扩 width（取远离转角交点的一侧），得到等宽的外边界
	offsetCurve(points, width, from) {
		const out = [];
		for (let i = 0; i < points.length; i++) {
			const prev = points[Math.max(0, i - 1)];
			const next = points[Math.min(points.length - 1, i + 1)];
			const d = next.clone().sub(prev);
			if (d.lengthSq() < 1e-12) {
				out.push(points[i].clone());
				continue;
			}
			const n = this.rotate90(d).normalize();
			if (n.dot(points[i].clone().sub(from)) < 0) n.negate();
			out.push(points[i].clone().add(n.multiplyScalar(width)));
		}
		return out;
	}

	// 主路面（对应传送线平面）
	createCarriageways() {
		const mat = this.createAsphaltMaterial();
		this.segments.forEach(seg => {
			const geo = this.createShapeGeometry(seg.polygon, this.carriagewayThickness);
			const mesh = new THREE.Mesh(geo, mat);
			mesh.name = `carriageway_${seg.id}`;
			mesh.rotation.x = Math.PI / 2;
			mesh.position.y = 0;
			this.group.add(mesh);
		});
	}

	// 两条道路端点相接构成 L 型转角时，外侧角的主路面会留下缺口，此处补齐
	createCarriagewayCorners() {
		const mat = this.createAsphaltMaterial();
		const eps = 1e-3;

		for (let i = 0; i < this.segments.length; i++) {
			for (let j = i + 1; j < this.segments.length; j++) {
				const A = this.segments[i];
				const B = this.segments[j];
				if (A.chainId === B.chainId) continue;
				const p = this.lineIntersect(A.start, A.dir, B.start, B.dir);
				if (!p) continue;
				const ta = (p.x - A.start.x) * A.dir.x + (p.z - A.start.z) * A.dir.z;
				const tb = (p.x - B.start.x) * B.dir.x + (p.z - B.start.z) * B.dir.z;
				if (ta < -eps || ta > A.length + eps) continue;
				if (tb < -eps || tb > B.length + eps) continue;
				const aEndSign = ta < eps ? -1 : (ta > A.length - eps ? 1 : 0);
				const bEndSign = tb < eps ? -1 : (tb > B.length - eps ? 1 : 0);
				// 仅当两条道路端点相接（收尾/起始）时才构成转角，需要补齐外侧缺口
				if (aEndSign === 0 || bEndSign === 0) continue;
				const P = new THREE.Vector3(p.x, 0, p.z);
				this.addCarriagewayCorner(A, B, P, aEndSign, bEndSign, mat);
			}
		}

		// 折线拐点：A 的终点与 B 的起点重合，等价于两条道路端点相接的 L 型转角，
		// 同样补外侧沥青圆角（含沿圆弧连续走线的边线）。
		this.chainJoints.forEach(({ A, B, P }) => {
			this.addCarriagewayCorner(A, B, P, 1, -1, mat);
		});
	}

	addCarriagewayCorner(A, B, P, aEndSign, bEndSign, mat) {
		const signs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
		const steps = 16;
		signs.forEach(([sA, sB]) => {
			// 外侧角位于两条道路端点“越过”的一侧，据此唯一确定 (sA, sB)
			const dx = A.perp.x * (sA * A.halfW) + B.perp.x * (sB * B.halfW);
			const dz = A.perp.z * (sA * A.halfW) + B.perp.z * (sB * B.halfW);
			const alongA = dx * A.dir.x + dz * A.dir.z;
			const alongB = dx * B.dir.x + dz * B.dir.z;
			if ((alongA > 0 ? 1 : -1) !== aEndSign) return;
			if ((alongB > 0 ? 1 : -1) !== bEndSign) return;

			// 外侧路缘不再相交形成尖角，改为圆角曲线：
			// 两端落在两条道路的路缘端头、切线平行于路缘，与直线段路面平滑相接。
			const curve = this.getCornerCurve(A, B, P, sA, sB, 0, 0);
			const poly = [P.clone(), ...this.sampleCornerCurve(curve, steps)];
			// 确保与主路面一致的逆时针绕序，避免背面朝上被裁剪
			let area = 0;
			for (let k = 0; k < poly.length; k++) {
				const q1 = poly[k];
				const q2 = poly[(k + 1) % poly.length];
				area += q1.x * q2.z - q2.x * q1.z;
			}
			if (area < 0) poly.reverse();

			const geo = this.createShapeGeometry(poly, this.carriagewayThickness);
			const mesh = new THREE.Mesh(geo, mat);
			mesh.name = 'carriageway_corner';
			mesh.rotation.x = Math.PI / 2;
			mesh.position.y = 0;
			this.group.add(mesh);

			// 边线沿转角圆弧连续走线（与两条道路的直线段边线首尾相接）
			if (A.laneLine.edge) {
				const ea = A.laneLine.edgeWidth != null ? A.laneLine.edgeWidth : A.laneLine.width;
				const eb = B.laneLine.edgeWidth != null ? B.laneLine.edgeWidth : B.laneLine.width;
				this.drawCornerEdgeLine(A, B, P, sA, sB, ea / 2, eb / 2);
			}
		});
	}

	// 沿转角圆弧绘制边线：曲线内缩半个线宽，与两侧直线段边线接续
	drawCornerEdgeLine(A, B, P, sA, sB, insetA, insetB) {
		const cfg = A.laneLine;
		const color = cfg.edgeColor || cfg.color;
		const width = cfg.edgeWidth != null ? cfg.edgeWidth : cfg.width;
		const mat = this.getMaterial(`line_${color}`, color);
		const y = this.laneLineHeight / 2 + 0.01;
		const curve = this.getCornerCurve(A, B, P, sA, sB, insetA, insetB);
		const pts = this.sampleCornerCurve(curve, 20);

		for (let i = 1; i < pts.length; i++) {
			const p0 = pts[i - 1];
			const p1 = pts[i];
			const seg = p1.clone().sub(p0);
			const len = seg.length();
			if (len < 1e-6) continue;
			const mid = p0.clone().add(p1).multiplyScalar(0.5);
			const geo = new THREE.BoxGeometry(len * 1.05, this.laneLineHeight, width);
			const mesh = new THREE.Mesh(geo, mat);
			mesh.name = 'laneLine_corner';
			mesh.position.set(mid.x, y, mid.z);
			mesh.rotation.y = Math.atan2(-seg.z, seg.x);
			this.group.add(mesh);
		}
	}

	// 半平面裁剪（Sutherland-Hodgman）：保留多边形中满足 dot(p - origin, dir) >= 0 的部分。
	// 用于斜交转角件收口，把越过道路端头的楔形裁掉。
	clipHalfPlane(poly, origin, dir) {
		if (!poly || poly.length < 3) return poly || [];
		const side = p => (p.x - origin.x) * dir.x + (p.z - origin.z) * dir.z;
		const out = [];
		for (let i = 0; i < poly.length; i++) {
			const cur = poly[i];
			const nxt = poly[(i + 1) % poly.length];
			const sc = side(cur);
			const sn = side(nxt);
			const inCur = sc >= -1e-6;
			const inNxt = sn >= -1e-6;
			if (inCur) out.push(cur.clone());
			if (inCur !== inNxt) {
				const denom = sc - sn;
				if (Math.abs(denom) > 1e-9) {
					const t = sc / denom;
					out.push(cur.clone().lerp(nxt, t));
				}
			}
		}
		return out;
	}

	// 统一多边形绕序，保证挤出后正面朝上
	ensureCCW(poly) {
		let area = 0;
		for (let k = 0; k < poly.length; k++) {
			const q1 = poly[k];
			const q2 = poly[(k + 1) % poly.length];
			area += q1.x * q2.z - q2.x * q1.z;
		}
		if (area < 0) poly.reverse();
		return poly;
	}

	// 道路某侧人行道的可用区段，并附带两端的裁剪线。
	// 斜交时裁剪线取「与交叉道路平行、位于其人行道外沿」的直线，
	// 而不是垂直于本道路的切口：这样人行道条带与转角件沿同一条边界闭合，
	// 任何夹角下都不会出现楔形缺口或相互重叠。
	getSidewalkRanges(segment, sSide) {
		const sw = this.sidewalkWidth;
		const aIn = sSide * segment.halfW;
		const aOut = sSide * (segment.halfW + sw);
		const aMid = sSide * (segment.halfW + sw / 2);
		const trims = [];
		const cuts = [];

		segment.intersections.forEach(int => {
			const B = int.crossRoad;
			const tb = (int.point.x - B.start.x) * B.dir.x + (int.point.z - B.start.z) * B.dir.z;
			const bEndSign = tb < 1e-3 ? -1 : (tb > B.length - 1e-3 ? 1 : 0);
			let overlaps = bEndSign === 0;
			if (!overlaps) {
				// 交叉道路车身相对本道路中心线的侧向方向
				const bodyDir = bEndSign === 1 ? -1 : 1;
				const lateral = (B.dir.x * bodyDir) * segment.perp.x + (B.dir.z * bodyDir) * segment.perp.z;
				overlaps = Math.sign(lateral) === Math.sign(aMid);
			}
			if (!overlaps) return;

			// 沿本道路行进时，到交叉道路中心线的侧向偏移变化率 k 与偏置项 c
			const k = segment.dir.x * B.perp.x + segment.dir.z * B.perp.z;
			const c = segment.perp.x * B.perp.x + segment.perp.z * B.perp.z;
			if (Math.abs(k) < 1e-6) return;

			// 人行道内侧边缘进入 / 离开交叉道路人行道外沿的沿路位置。
			// 注意必须以交叉口在本道路上的参数 int.t 为基准：偏移是相对交叉口中心线求解的，
			// 漏掉基准会让切割线整体平移，斜交时出现缺口或重叠。
			const bOut = B.halfW + sw;
			const tA = int.t + (-bOut - c * aIn) / k;
			const tB = int.t + (bOut - c * aIn) / k;
			const lo = Math.min(tA, tB);
			const hi = Math.max(tA, tB);

			// 该边界处的裁剪线：过内侧边缘交点、方向平行于交叉道路
			const cutAt = t => ({
				point: segment.start.clone()
					.add(segment.dir.clone().multiplyScalar(t))
					.add(segment.perp.clone().multiplyScalar(aIn)),
				dir: B.dir.clone()
			});
			trims.push([Math.max(0, lo), Math.min(segment.length, hi)]);
			cuts.push({ lo, hi, cutAt });
		});

		return this.rangesFromTrims(trims, segment.length).map(r => {
			let startLine = null;
			let endLine = null;
			cuts.forEach(cut => {
				if (Math.abs(cut.hi - r.t0) < 1e-3) startLine = cut.cutAt(cut.hi);
				if (Math.abs(cut.lo - r.t1) < 1e-3) endLine = cut.cutAt(cut.lo);
			});
			return { t0: r.t0, t1: r.t1, aIn, aOut, startLine, endLine };
		});
	}

	// 由区段信息构造人行道条带多边形：两端按裁剪线斜切，缺省为垂直于道路的切口
	buildStripPolygon(seg, { t0, t1, aIn, aOut, startLine, endLine }) {
		const innerAt = t => seg.start.clone()
			.add(seg.dir.clone().multiplyScalar(t))
			.add(seg.perp.clone().multiplyScalar(aIn));
		const outerAt = t => seg.start.clone()
			.add(seg.dir.clone().multiplyScalar(t))
			.add(seg.perp.clone().multiplyScalar(aOut));

		// 求某条偏移线（方向 = 本道路）与裁剪线的交点，失败则退回垂直切口
		const meet = (p, line) => {
			if (!line) return p;
			const v = this.lineIntersect(p, seg.dir, line.point, line.dir);
			return v ? new THREE.Vector3(v.x, 0, v.z) : p;
		};

		const i0 = meet(innerAt(t0), startLine);
		const i1 = meet(innerAt(t1), endLine);
		const o1 = meet(outerAt(t1), endLine);
		const o0 = meet(outerAt(t0), startLine);
		return this.ensureCCW([i0, i1, o1, o0]);
	}

	// 左右人行道（对应传送线挡板），交叉口处按侧向感知裁剪，斜交时按交叉道路外沿斜切
	createSidewalks() {
		const mat = this.createSidewalkMaterial();
		const height = this.sidewalkHeight;
		this.segments.forEach(seg => {
			[1, -1].forEach(sSide => {
				this.getSidewalkRanges(seg, sSide).forEach(range => {
					if (range.t1 - range.t0 <= 1e-6) return;
					const poly = this.buildStripPolygon(seg, range);
					const geo = this.createShapeGeometry(poly, height, {
						origin: seg.start,
						dir: seg.dir,
						perp: seg.perp
					});
					const mesh = new THREE.Mesh(geo, mat);
					mesh.name = `sidewalk_${seg.id}`;
					mesh.rotation.x = Math.PI / 2;
					mesh.position.y = height;
					this.group.add(mesh);
				});
			});
		});
	}

	// 在交叉口转角处生成平行四边形人行道转角件，使两条道路的人行道连通
	createSidewalkCorners() {
		const mat = this.createSidewalkMaterial();
		const sw = this.sidewalkWidth;
		const h = this.sidewalkHeight;

		for (let i = 0; i < this.segments.length; i++) {
			for (let j = i + 1; j < this.segments.length; j++) {
				const A = this.segments[i];
				const B = this.segments[j];
				if (A.chainId === B.chainId) continue;
				const p = this.lineIntersect(A.start, A.dir, B.start, B.dir);
				if (!p) continue;
				const ta = (p.x - A.start.x) * A.dir.x + (p.z - A.start.z) * A.dir.z;
				const tb = (p.x - B.start.x) * B.dir.x + (p.z - B.start.z) * B.dir.z;
				if (ta < -1e-3 || ta > A.length + 1e-3) continue;
				if (tb < -1e-3 || tb > B.length + 1e-3) continue;
				const P = new THREE.Vector3(p.x, 0, p.z);
				this.addSidewalkCorner(A, B, P, ta, tb, mat, sw, h);
			}
		}

		// 折线拐点：ta = A.length、tb = 0，等价于 L 型端点相接，
		// 外侧生成包裹人行道的 L 型转角件，内侧由平行四边形转角件把两条条带接合，
		// 与两侧条带的裁剪线（平行于相邻子段）沿同一条边界闭合。
		this.chainJoints.forEach(({ A, B, P }) => {
			this.addSidewalkCorner(A, B, P, A.length, 0, mat, sw, h);
		});
	}

	addSidewalkCorner(A, B, P, ta, tb, mat, sw, h) {
		const eps = 1e-3;
		// 记录两条道路在该交点处是否收尾/起始：1 表示终点在此、-1 表示起点在此、0 表示从中间穿过
		const aEndSign = ta < eps ? -1 : (ta > A.length - eps ? 1 : 0);
		const bEndSign = tb < eps ? -1 : (tb > B.length - eps ? 1 : 0);
		const signs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
		signs.forEach(([sA, sB]) => {
			const aIn = sA * A.halfW;
			const aOut = sA * (A.halfW + sw);
			const bIn = sB * B.halfW;
			const bOut = sB * (B.halfW + sw);

			// 转角中心：判断该转角是否落在两条道路实际延伸的象限内（避免在端点处生成悬空转角）
			const centerA = sA * (A.halfW + sw / 2);
			const centerB = sB * (B.halfW + sw / 2);
			const dx = A.perp.x * centerA + B.perp.x * centerB;
			const dz = A.perp.z * centerA + B.perp.z * centerB;
			const alongA = dx * A.dir.x + dz * A.dir.z;
			const alongB = dx * B.dir.x + dz * B.dir.z;
			const aReaches = alongA > 0 ? ta < A.length - eps : ta > eps;
			const bReaches = alongB > 0 ? tb < B.length - eps : tb > eps;
			const aPast = (alongA > 0 ? 1 : -1) === aEndSign;
			const bPast = (alongB > 0 ? 1 : -1) === bEndSign;

			// 两条道路端点相接构成 L 型转角时，外侧角需要一整块 L 形包裹件（平行四边形只覆盖重叠角，会留缝）
			if (aEndSign !== 0 && bEndSign !== 0 && aPast && bPast) {
				this.addSidewalkLCorner(A, B, P, sA, sB, aIn, aOut, bIn, bOut, mat, sw, h);
				return;
			}

			if (!(aReaches && bReaches)) return;

			const v1 = this.lineIntersect(
				P.clone().add(A.perp.clone().multiplyScalar(aIn)), A.dir,
				P.clone().add(B.perp.clone().multiplyScalar(bIn)), B.dir
			);
			const v2 = this.lineIntersect(
				P.clone().add(A.perp.clone().multiplyScalar(aIn)), A.dir,
				P.clone().add(B.perp.clone().multiplyScalar(bOut)), B.dir
			);
			const v3 = this.lineIntersect(
				P.clone().add(A.perp.clone().multiplyScalar(aOut)), A.dir,
				P.clone().add(B.perp.clone().multiplyScalar(bOut)), B.dir
			);
			const v4 = this.lineIntersect(
				P.clone().add(A.perp.clone().multiplyScalar(aOut)), A.dir,
				P.clone().add(B.perp.clone().multiplyScalar(bIn)), B.dir
			);
			if (!v1 || !v2 || !v3 || !v4) return;

			let poly = [
				new THREE.Vector3(v1.x, 0, v1.z),
				new THREE.Vector3(v2.x, 0, v2.z),
				new THREE.Vector3(v3.x, 0, v3.z),
				new THREE.Vector3(v4.x, 0, v4.z)
			];
			// 斜交时两带交集是细长的楔形，会越过道路端头伸到路口外，按两条道路的实际范围裁剪收口
			poly = this.clipHalfPlane(poly, A.start, A.dir);
			poly = this.clipHalfPlane(poly, A.end, A.dir.clone().negate());
			poly = this.clipHalfPlane(poly, B.start, B.dir);
			poly = this.clipHalfPlane(poly, B.end, B.dir.clone().negate());
			if (poly.length < 3) return;

			const geo = this.createShapeGeometry(this.ensureCCW(poly), h, {
				origin: A.start,
				dir: A.dir,
				perp: A.perp
			});
			const mesh = new THREE.Mesh(geo, mat);
			mesh.name = 'sidewalk_corner';
			mesh.rotation.x = Math.PI / 2;
			mesh.position.y = h;
			this.group.add(mesh);
		});
	}

	// L 型端点相接的外侧角：生成包裹两条道路外侧人行道的转角件。
	// 参考城市天际线（Cities: Skylines）的交叉口圆角：内边界是贴着两条路缘的圆角曲线，
	// 两端落在路缘端头、切线平行于路缘；外边界沿法线等宽外扩 sw，
	// 因此转角处人行道带宽与直线段完全一致，两端切口与条带端面平齐、无缝。
	addSidewalkLCorner(A, B, P, sA, sB, aIn, aOut, bIn, bOut, mat, sw, h) {
		if (A.halfW <= 1e-6 || B.halfW <= 1e-6) return;

		// 内边界与主路面补角用的是同一条曲线，保证人行道内沿紧贴路面外沿
		const curve = this.getCornerCurve(A, B, P, sA, sB, 0, 0);
		const steps = 24;
		const innerPts = this.sampleCornerCurve(curve, steps);
		const outerPts = this.offsetCurve(innerPts, sw, P);

		const poly = [...innerPts, ...outerPts.reverse()];

		const geo = this.createShapeGeometry(poly, h, {
			origin: A.start,
			dir: A.dir,
			perp: A.perp
		});
		const mesh = new THREE.Mesh(geo, mat);
		mesh.name = 'sidewalk_corner';
		mesh.rotation.x = Math.PI / 2;
		mesh.position.y = h;
		this.group.add(mesh);
	}

	// 车道线：车道分隔线 + 边缘线，交叉口处裁剪
	createLaneLines() {
		this.segments.forEach(seg => {
			const cfg = seg.laneLine;
			const dividers = [];
			for (let i = 1; i < seg.laneCount; i++) dividers.push(-seg.halfW + i * seg.laneWidth);
			dividers.forEach(offset => {
				// 每条分隔线按自身偏移单独裁剪，斜交时才不会伸进路口沥青面
				const ranges = this.getFreeRanges(seg, offset);
				ranges.forEach(r => this.drawLaneLine(seg, offset, r, cfg, cfg.style));
			});

			if (cfg.edge) {
				const ew = cfg.edgeWidth != null ? cfg.edgeWidth : cfg.width;
				const inset = ew / 2;
				const edgeStyle = cfg.edgeStyle || 'solid';
				// 边线与人行道一致，按侧向裁剪：L 型转角外侧保留到道路端点，
				// 末端正好落在转角圆弧的起点；内侧只压到交叉道路的路缘（半宽）。
				const outer = seg.halfW - inset;
				const inner = -(seg.halfW - inset);
				this.getSideFreeRanges(seg, outer, 0, true).forEach(r => this.drawLaneLine(seg, outer, r, cfg, edgeStyle, true));
				this.getSideFreeRanges(seg, inner, 0, true).forEach(r => this.drawLaneLine(seg, inner, r, cfg, edgeStyle, true));
			}
		});
	}

	drawLaneLine(segment, offset, range, cfg, style, isEdge = false) {
		const { t0, t1 } = range;
		const len = t1 - t0;
		if (len <= 1e-6) return;
		const base = segment.start.clone().add(segment.dir.clone().multiplyScalar(t0)).add(segment.perp.clone().multiplyScalar(offset));
		const color = isEdge ? (cfg.edgeColor || cfg.color) : cfg.color;
		const width = isEdge ? (cfg.edgeWidth != null ? cfg.edgeWidth : cfg.width) : cfg.width;
		const mat = this.getMaterial(`line_${color}`, color);
		const y = this.laneLineHeight / 2 + 0.01;

		const addBox = (center, boxLen) => {
			const geo = new THREE.BoxGeometry(boxLen, this.laneLineHeight, width);
			const mesh = new THREE.Mesh(geo, mat);
			mesh.name = `laneLine_${segment.id}`;
			mesh.position.set(center.x, y, center.z);
			mesh.rotation.y = Math.atan2(-segment.dir.z, segment.dir.x);
			this.group.add(mesh);
		};

		if (style === 'dashed') {
			const period = cfg.dashLength + cfg.gapLength;
			if (period <= 0) return;
			let t = t0;
			while (t < t1) {
				const dashEnd = Math.min(t + cfg.dashLength, t1);
				if (dashEnd > t) {
					const midT = (t + dashEnd) / 2;
					const center = base.clone().add(segment.dir.clone().multiplyScalar(midT - t0));
					addBox(center, dashEnd - t);
				}
				t += period;
			}
		} else if (style === 'double') {
			const singleW = width * 0.4;
			const half = width / 2 + singleW / 2;
			[-half, half].forEach(o => {
				const center = base.clone().add(segment.perp.clone().multiplyScalar(o));
				const geo = new THREE.BoxGeometry(len, this.laneLineHeight, singleW);
				const mesh = new THREE.Mesh(geo, mat);
				mesh.name = `laneLine_${segment.id}`;
				mesh.position.set(center.x, y, center.z);
				mesh.rotation.y = Math.atan2(-segment.dir.z, segment.dir.x);
				this.group.add(mesh);
			});
		} else {
			const center = base.clone().add(segment.dir.clone().multiplyScalar(len / 2));
			addBox(center, len);
		}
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