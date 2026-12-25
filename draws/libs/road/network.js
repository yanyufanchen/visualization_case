import * as THREE from 'three/webgpu';
import { DEFAULT_LANE_WIDTH, DEFAULT_LANE_LINE, DEFAULT_ROAD_TYPE, CHAIN_JOINT_MIN_SIN, JUNCTION_TOUCH_EPS, CROSSWALK_GAP, CROSSWALK_LENGTH, definePlugin } from './common.js';
export const segmentsPlugin = definePlugin('road.segments', {

	setData() {
		const segmentsData = this.roadData.segments || [];
		const roadStyles = this.roadData.roadStyles || {};
		// 全局单车道宽度：两种道路（两车道/四车道）共用同一参数，道路类型只决定车道数
		const globalLaneWidth = Number(this.roadData.laneWidth) > 0 ? Number(this.roadData.laneWidth) : null;

		// 每条路段用 lineType 声明几何形式：
		//   line  —— 折线，用 points 描述（2 个点即直线段，更多点即折线），相邻点对拆成直线子段；
		//   curve —— 二次贝塞尔样条，用 start / end / control 描述（一个控制点），
		//            按曲率自适应细分成若干近共线的直线子段。
		// 两种形式最终都归一化成同一套「直线子段」数据结构，路口、转角、铺装、
		// 涂料等上层算法完全共用，不需要区分直线与曲线。
		const segments = [];

		segmentsData.forEach(item => {
			const lineType = item.lineType === 'curve' ? 'curve' : 'line';
			const points = lineType === 'curve' ? this.sampleCurve(item) : this.normalizePoints(item);
			if (points.length < 2) return;

			const typeDefault = DEFAULT_ROAD_TYPE[item.type] || DEFAULT_ROAD_TYPE.twoRoad;
			const typeStyle = roadStyles[item.type] || {};
			const laneCount = Number(typeStyle.laneCount) || typeDefault.laneCount;
			const laneWidth = globalLaneWidth != null
				? globalLaneWidth
				: (Number(typeStyle.laneWidth) || DEFAULT_LANE_WIDTH);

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
				edgeWidth: ll.edgeWidth != null ? ll.edgeWidth : (ll.width != null ? ll.width : DEFAULT_LANE_LINE.width),
				edgeStyle: ll.edgeStyle || DEFAULT_LANE_LINE.edgeStyle,
				edgeDouble: ll.edgeDouble != null ? ll.edgeDouble : DEFAULT_LANE_LINE.edgeDouble,
				edgeSpacing: ll.edgeSpacing != null ? ll.edgeSpacing : DEFAULT_LANE_LINE.edgeSpacing
			};

			const partCount = points.length - 1;
			const chainSegments = [];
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
					lineType,
					// 曲线链的子段标记：链内拐点由斜接（miter）连续铺满，
					// 不再生成 L 型转角补件与拐点裁剪
					curved: lineType === 'curve',
					start, end, dir, perp, length,
					laneCount, laneWidth,
					carriagewayWidth, totalWidth, halfW,
					laneLine, polygon,
					crosswalkRanges: [],
					intersections: []
				};
				segments.push(seg);
				chainSegments.push(seg);
			}

			// 链内弧长起点：斑马线这类「可能横跨几个子段」的区间在链弧长上计算，
			// 再映射回各子段，曲线上的斑马线才不会被子段边界切短。
			// prev / next 供 edgePoint 求斜接点，只在曲线链上有意义。
			let chainU = 0;
			chainSegments.forEach(s => {
				s.chainOffset = chainU;
				s.prev = null;
				s.next = null;
				chainU += s.length;
			});

			// 曲线子段共享拐点，各自是矩形；若不做斜接，相邻子段的外侧会留下
			// 半个夹角宽的楔形缺口（内侧则两层重叠）。斜接把两侧边线延长到
			// 交点，相邻多边形边对边拼成一条连续的带状路面。
			if (lineType === 'curve' && chainSegments.length > 1) this.applyMiterJoins(chainSegments);
		});

		this.segments = segments;
	},

	// 把路段的点列规整成 [[x, z], ...]：优先用新结构的 points，兼容旧的 start/end
	normalizePoints(item) {
		if (Array.isArray(item.points) && item.points.length >= 2) return item.points;
		if (Array.isArray(item.start) && Array.isArray(item.end)) return [item.start, item.end];
		return [];
	},

	// 二次贝塞尔样条采样：B(t) = (1-t)^2 P0 + 2(1-t)t C + t^2 P1
	// 起点 start、终点 end、唯一控制点 control（也接受 controlPoint 别名）。
	// 细分数按「弦长 + 控制点外挑距离」估算的弧长自适应：子段越短，
	// 相邻子段的转角越小，链内拐点才能被判为近共线而不触发转角补件。
	// 缺少控制点时退化成直线段，保证数据不完整也能出图。
	sampleCurve(item) {
		const start = item.start;
		const end = item.end;
		const control = item.control || item.controlPoint || item.control1;
		if (!Array.isArray(start) || !Array.isArray(end) || !Array.isArray(control)) {
			return this.normalizePoints(item);
		}
		const x0 = start[0], z0 = start[1];
		const xc = control[0], zc = control[1];
		const x1 = end[0], z1 = end[1];
		const chord = Math.hypot(x1 - x0, z1 - z0);
		const bulge = Math.hypot(xc - (x0 + x1) / 2, zc - (z0 + z1) / 2);
		const approxLength = chord + bulge * 2;
		// 细分数由「总转角」和「弧长」共同决定：每个子段转过的角度不超过约 6°，
		// 单段长度不超过 25 m。前者保证样条足够光滑（斜接交点不会跑远），
		// 后者保证长曲线不会只有几个折点。切向从 C-P0 转到 P1-C，转角即两者的有向夹角。
		const tx0 = xc - x0, tz0 = zc - z0;
		const tx1 = x1 - xc, tz1 = z1 - zc;
		const turn = Math.abs(Math.atan2(tz0 * tx1 - tx0 * tz1, tx0 * tx1 + tz0 * tz1));
		const count = THREE.MathUtils.clamp(
			Math.ceil(Math.max(turn / 0.1, approxLength / 25)), 6, 64
		);
		const points = [];
		for (let i = 0; i <= count; i++) {
			const t = i / count;
			const u = 1 - t;
			points.push([
				u * u * x0 + 2 * u * t * xc + t * t * x1,
				u * u * z0 + 2 * u * t * zc + t * t * z1
			]);
		}
		return points;
	},

	// 斜接（miter）：曲线链的子段各自是矩形，接缝处两侧边线方向不同，
	// 直接拼接会在外侧留下楔形缺口、内侧两层重叠。这里把相邻子段串成 prev / next，
	// 车行道四角统一改用 edgePoint 取斜接点，多边形边对边拼成连续带状路面。
	// 人行道条带、边线、车道分隔线同样通过 edgePoint 取点（见 vectors.js），
	// 因此整条曲线上所有铺装、所有涂料的接缝都共用同一批斜接点，不会各切各的。
	applyMiterJoins(chainSegments) {
		for (let i = 1; i < chainSegments.length; i++) {
			chainSegments[i - 1].next = chainSegments[i];
			chainSegments[i].prev = chainSegments[i - 1];
		}
		// 角点顺序：[起点+, 起点-, 终点-, 终点+]
		chainSegments.forEach(seg => {
			seg.polygon[0].copy(this.edgePoint(seg, 0, seg.halfW));
			seg.polygon[1].copy(this.edgePoint(seg, 0, -seg.halfW));
			seg.polygon[2].copy(this.edgePoint(seg, seg.length, -seg.halfW));
			seg.polygon[3].copy(this.edgePoint(seg, seg.length, seg.halfW));
		});
	}
});

export const intersectionsPlugin = definePlugin('road.intersections', {

	// 枚举所有「两条道路在彼此路段范围内相交」的配对。
	// 跳过同一折线的相邻子段（共享端点不是路口）与「近共线的端点相接」
	// （那种情况等价于同一条折线的拐点，交给 computeChainJoints 处理）。
	// 回调参数：A、B、交点 P（Vector3）、A 上的参数 ta、B 上的参数 tb（均已夹到路段内）。
	forEachRoadPair(cb) {
		const eps = JUNCTION_TOUCH_EPS;
		for (let i = 0; i < this.segments.length; i++) {
			for (let j = i + 1; j < this.segments.length; j++) {
				const A = this.segments[i];
				const B = this.segments[j];
				if (this.isChainContinuation(A, B)) continue;
				const p = this.lineIntersect(A.start, A.dir, B.start, B.dir);
				if (!p) continue;
				const ta = this.paramOn(A, p);
				const tb = this.paramOn(B, p);
				if (ta < -eps || ta > A.length + eps) continue;
				if (tb < -eps || tb > B.length + eps) continue;
				// 近共线的两条道路若都是从中间穿过对方（交点落在双方路段内部），
				// 即使夹角小于 CHAIN_JOINT_MIN_SIN 也必须是真路口：跳过不处理的话
				// 两条道路互不裁剪，人行道条带会直接铺到对方沥青上（俯视是几条斜带
				// 横穿路面）。只有端点相接的近共线配对才退回「折线拐点」处理。
				const throughA = ta > eps && ta < A.length - eps;
				const throughB = tb > eps && tb < B.length - eps;
				if (this.isNearCollinear(A, B) && !(throughA && throughB)) continue;
				cb(A, B, new THREE.Vector3(p.x, 0, p.z),
					THREE.MathUtils.clamp(ta, 0, A.length),
					THREE.MathUtils.clamp(tb, 0, B.length));
			}
		}
	},

	// 遍历两条道路的四种侧向组合，跳过被第三条道路车身占住的象限
	forEachQuadrant(A, B, P, cb) {
		[[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sA, sB]) => {
			if (this.quadrantBlockedByOtherRoad(A, B, P, sA, sB)) return;
			cb(sA, sB);
		});
	},

	computeIntersections() {
		this.forEachRoadPair((A, B, point, ta, tb) => {
			A.intersections.push({ point, t: ta, crossRoad: B });
			B.intersections.push({ point, t: tb, crossRoad: A });
		});
		this.propagateChainIntersections();
		this.segments.forEach(seg => seg.intersections.sort((x, y) => x.t - y.t));
	},

	// 曲线链的子段只是样条的离散采样，而交叉道路的车身往往横跨好几个子段：
	// 两条中心线的「相交」只会落在其中一个子段上。若只按这个子段裁剪，
	// 路口区间比子段还长时它会被整段裁空（该子段的人行道、边线完全消失），
	// 相邻子段又完全不知道这里有个路口，斑马线也落在子段之外被直接丢弃。
	// 这里把每个真实路口按链弧长传播到所有被交叉道路车身覆盖的子段：
	// 各子段再按同一对世界坐标线（平行于交叉道路、距离 ±总宽/2）各自裁剪，
	// 人行道与边线就会在路口边界整齐收口，斑马线落在紧邻路口的那个子段上。
	propagateChainIntersections() {
		const chains = new Map();
		this.segments.forEach(seg => {
			if (!seg.curved) return;
			const list = chains.get(seg.chainId) || [];
			list.push(seg);
			chains.set(seg.chainId, list);
		});
		// 只传播本轮真实算出的路口，传播出来的副本不再参与二次传播
		const real = [];
		this.segments.forEach(seg => seg.intersections.forEach(int => {
			if (!int.chainJoint) real.push({ seg, int });
		}));
		real.forEach(({ seg, int }) => {
			const chain = chains.get(seg.chainId);
			if (!chain || chain.length < 2) return;
			const band = this.getCrossBandRange(seg, int, 0, int.crossRoad.totalWidth / 2);
			if (!band) return;
			// 换到链弧长坐标：子段内的参数 + 该子段的链起点偏移
			const lo = seg.chainOffset + band[0];
			const hi = seg.chainOffset + band[1];
			chain.forEach(s => {
				if (s === seg) return;
				// 只传播到车身真正压住的子段，没压住的保持完整、不裁剪
				if (hi - s.chainOffset <= 1e-3 || lo - s.chainOffset >= s.length - 1e-3) return;
				// 同一条交叉道路已在链上登记过时不重复登记（链可能反复穿过同一条道路）
				if (s.intersections.some(x => !x.chainJoint && x.crossRoad === int.crossRoad)) return;
				s.intersections.push({
					point: int.point.clone(),
					t: this.paramOn(s, int.point),
					crossRoad: int.crossRoad,
					virtual: true
				});
			});
		});
	},

	// 两条道路方向是否几乎共线：方向叉积即夹角正弦，小于阈值时视为同一条直线。
	// 这类「路口」的转角裁剪分母 k ≈ 0，裁剪区间会被放大到覆盖整条路段，
	// 表现为单侧人行道被完全裁掉、车道线被截断或沿切线无限延长，
	// 因此直接按连续直线段处理，不生成路口裁剪与转角件。
	isNearCollinear(A, B) {
		const sin = A.dir.x * B.dir.z - A.dir.z * B.dir.x;
		return Math.abs(sin) < CHAIN_JOINT_MIN_SIN;
	},

	// 是否同一条折线的相邻子段：除了 chainId 相同，还必须首尾相接（A 的终点 = B 的起点）。
	// 只按 id 判断会把「复用同一个 id 的多条独立道路」误当成一条折线的两段而跳过路口，
	// 于是这两条道路之间既没有裁剪也没有转角件，人行道直接铺到对方路面上（三等分 Y 型路口）。
	isChainContinuation(A, B) {
		if (A.chainId !== B.chainId) return false;
		return A.end.distanceTo(B.start) < 1e-3 || B.end.distanceTo(A.start) < 1e-3;
	},

	// 在该点收尾 / 起始的所有「腿」：所在路段、由 P 指向道路内部的沿向、端点侧符号（-1 起点 / 1 终点）。
	legsAt(P) {
		const legs = [];
		this.segments.forEach(seg => {
			if (seg.start.distanceTo(P) < JUNCTION_TOUCH_EPS) {
				legs.push({ seg, dir: seg.dir.clone(), endSign: -1 });
			} else if (seg.end.distanceTo(P) < JUNCTION_TOUCH_EPS) {
				legs.push({ seg, dir: seg.dir.clone().negate(), endSign: 1 });
			}
		});
		return legs;
	},

	// 有多少条道路在该点收尾 / 起始。三条及以上（三等分 Y 型路口）时，
	// 任意两条道路之间都没有「同一条车道」可对应，跨路口连接线会互相交叉，
	// 转角边线也只是一条斜穿路面的短划，都属于多余涂料。
	roadCountAtPoint(P) {
		return this.legsAt(P).length;
	},

	// 三条及以上道路共端点的路口点（按坐标去重）。
	// 这些点必须由「路口统一建模」处理，而不是继续用「任意两条道路配对」的老办法：
	// 配对法会把同一个扇区交给不同的道路对各算一遍，同一块空地被铺上两三层，
	// 同高度共面抢深度就是闪面，裁剪碎块就是尖刺。
	collectJunctionPoints() {
		const points = [];
		this.segments.forEach(seg => {
			[seg.start, seg.end].forEach(pt => {
				if (this.roadCountAtPoint(pt) < 3) return;
				if (points.some(q => q.distanceTo(pt) < JUNCTION_TOUCH_EPS)) return;
				points.push(pt.clone());
			});
		});
		return points;
	},

	// 把路口拆成「扇区」：以 P 为顶点，按各条腿的朝向角排序，
	// 相邻两条腿之间围出的那块空地就是一个扇区，由且仅由这对腿负责铺装。
	// 这就是「三条道路共同计算最合适的共转角方式」：外转角只出现在空扇区上，
	// 中间那条腿的两侧都是被它自己占住的窄楔（sweep 小、且另一侧腿就是它），
	// 它只在左右两条道路的边线处被裁切，不参与任何外转角。
	//
	// 返回 null 表示该点不构成多路路口（腿数 < 3）。
	// 每个扇区给出 sA / sB（转角落在 A、B 的哪一侧），与 applyXxxCorner 的约定一致。
	junctionSectors(P) {
		const legs = this.legsAt(P);
		if (legs.length < 3) return null;
		const ang = v => Math.atan2(v.z, v.x);
		legs.sort((a, b) => ang(a.dir) - ang(b.dir));
		const sectors = [];
		for (let i = 0; i < legs.length; i++) {
			const a = legs[i];
			const b = legs[(i + 1) % legs.length];
			let sweep = ang(b.dir) - ang(a.dir);
			if (sweep <= 0) sweep += Math.PI * 2;
			// 侧向符号必须由「扇区的角平分方向」判定，而不能直接拿另一条腿的方向判：
			// 当扇区是优角（sweep > 180°，两条腿夹角很小）时，另一条腿落在本腿的负侧，
			// 直接判符号会把转角件铺到扇区对面（压到别的道路车身里）。
			const midAng = ang(a.dir) + sweep / 2;
			const mid = new THREE.Vector3(Math.cos(midAng), 0, Math.sin(midAng));
			const sA = mid.dot(a.seg.perp) >= 0 ? 1 : -1;
			const sB = mid.dot(b.seg.perp) >= 0 ? 1 : -1;
			sectors.push({
				A: a.seg, B: b.seg, sA, sB, sweep,
				aEndSign: a.endSign, bEndSign: b.endSign
			});
		}
		return sectors;
	},

	// 折线拐点视作「两条道路端点相接」的伪交叉口：
	// 写入 intersections 后，车道线与人行道在拐点处就会按与 L 型转角完全一致的规则裁剪
	// （内侧退到交叉段的人行道外沿、外侧保留到端点），再由转角件闭合。
	//
	// 拐点必须按「全部子段两两首尾相接」扫描，而不能只在单个 points 数组内部相邻查找：
	// 一条折线被拆成多条各自只含一段的记录时（points 里只有首尾两点），
	// 相邻子段落在两条记录里，内部遍历看不到公共端点，拐点既不裁剪也不补件，
	// 于是外侧留下楔形缺口（沥青与人行道同时缺角）、内侧两层网格重叠闪面。
	computeChainJoints() {
		this.chainJoints = [];
		// 只按「无序子段对」扫描一次：同一条边若正反两种顺序各登记一次，
		// 拐点会被重复写入 intersections，沥青补角、人行道转角件、车道线连接全部生成两遍，
		// 两层共面网格互相重叠，表现为拐点处闪面。
		for (let i = 0; i < this.segments.length; i++) {
			const A0 = this.segments[i];
			for (let j = i + 1; j < this.segments.length; j++) {
				const B0 = this.segments[j];
				if (A0.chainId !== B0.chainId) continue;
				let joint = null;
				if (A0.end.distanceTo(B0.start) < 1e-3) joint = { A: A0, B: B0, P: B0.start };
				// 反向书写的折线（B 在前、A 在后）同样要识别，统一整理成 A 终点接 B 起点
				else if (B0.end.distanceTo(A0.start) < 1e-3) joint = { A: B0, B: A0, P: A0.start };
				if (!joint) continue;
				// 曲线链内部的拐点不是真实拐角：子段只是样条的离散采样，
				// 两侧边线已由斜接（miter）连成连续带状路面，再按 L 型转角处理
				// 只会在每个采样点上多铺一块圆角沥青、多画一段边线。
				if (joint.A.curved && joint.B.curved) continue;
				// 夹角过小的拐点（近共线）按连续直线段处理，见 CHAIN_JOINT_MIN_SIN
				if (this.isNearCollinear(joint.A, joint.B)) continue;
				this.chainJoints.push({ A: joint.A, B: joint.B, P: joint.P.clone() });
			}
		}
		this.chainJoints.forEach(({ A, B, P }) => {
			A.intersections.push({ point: P.clone(), t: A.length, crossRoad: B, chainJoint: true });
			B.intersections.push({ point: P.clone(), t: 0, crossRoad: A, chainJoint: true });
		});
		this.segments.forEach(seg => seg.intersections.sort((x, y) => x.t - y.t));
	},

	// 共端点道路 ≥3 时，某个象限若正好是某条道路车身所在的方向，
	// 这一块补件就没有意义：该区域已经被那条道路的路面 / 人行道占住，
	// 补角件落上去只会变成穿进路面的网格。只有不含任何道路车身的扇区才允许生成。
	//
	// 判定用「半平面交集」：象限的两条边界是 A / B 的侧向线（perp * sA、perp * sB），
	// 象限区域就是 {(x-P)·uA > 0} ∩ {(x-P)·uB > 0}，任何一条道路的车身方向
	// （从 P 指向该段另一端）同时落在两个半平面内，这个象限就被占住。
	// 不能用 atan2 的「短弧」角度区间判定：两条侧向线把平面分成四个象限，
	// 短弧只覆盖其中两个，两个钝角象限会被整片漏判 —— 三等分 Y 型路口上
	// 两条道路夹角很小的那个钝角象限里正躺着第三条道路，漏判后两对道路会在
	// 同一块空地上各铺一层转角件，同高度共面抢深度，就是闪面和细长尖刺的来源。
	quadrantBlockedByOtherRoad(A, B, P, sA, sB) {
		if (this.roadCountAtPoint(P) < 3) return false;
		const uA = A.perp.clone().multiplyScalar(sA);
		const uB = B.perp.clone().multiplyScalar(sB);
		const eps = 1e-4;
		const inside = dir => dir.dot(uA) > eps && dir.dot(uB) > eps;
		return this.segments.some(seg => {
			if (seg === A || seg === B) return false;
			const dirs = [];
			if (seg.start.distanceTo(P) < JUNCTION_TOUCH_EPS) {
				dirs.push(seg.dir);
			} else if (seg.end.distanceTo(P) < JUNCTION_TOUCH_EPS) {
				dirs.push(seg.dir.clone().negate());
			} else {
				// 从中间穿过的路段两个方向都占
				const t = this.paramOn(seg, P);
				if (t < JUNCTION_TOUCH_EPS || t > seg.length - JUNCTION_TOUCH_EPS) return false;
				if (Math.abs(this.lateralOn(seg, P)) > seg.halfW) return false;
				dirs.push(seg.dir, seg.dir.clone().negate());
			}
			return dirs.some(inside);
		});
	}
});

export const trimsPlugin = definePlugin('road.trims', {

	// 路口斑马线的沿路区间：路口两侧各一条，紧贴交叉道路人行道外沿并让出 CROSSWALK_GAP。
	// 折线拐点只是同一条道路的转弯，不是路口，不画斑马线。
	computeCrosswalkRanges() {
		this.segments.forEach(seg => {
			// 曲线子段单独算会把区间落在子段之外丢掉（交叉道路比子段还宽），
			// 统一交给 computeChainCrosswalks 在整条链的弧长上算
			if (seg.curved) {
				seg.crosswalkRanges = [];
				return;
			}
			const ranges = [];
			seg.intersections.forEach(int => {
				if (int.chainJoint) return;
				// 端头相接（T / L 型）不画斑马线：此时道路在路口内终止，
				// 条带会落到交叉道路的沥青面上，方向和位置都不成立。
				if (this.endSignAt(seg, int.t) !== 0) return;
				const B = int.crossRoad;
				if (this.chainEndSignAt(B, int.point) !== 0) return;
				const band = this.getCrossBandRange(seg, int, 0, B.totalWidth / 2);
				if (!band) return;
				const left = { t0: band[0] - CROSSWALK_GAP - CROSSWALK_LENGTH, t1: band[0] - CROSSWALK_GAP };
				const right = { t0: band[1] + CROSSWALK_GAP, t1: band[1] + CROSSWALK_GAP + CROSSWALK_LENGTH };
				[left, right].forEach(r => {
					const t0 = Math.max(r.t0, 0);
					const t1 = Math.min(r.t1, seg.length);
					// 被路口或道路端点切得太短就不画，避免出现半条斑马线
					if (t1 - t0 < Math.min(CROSSWALK_LENGTH * 0.5, 2)) return;
					ranges.push({ t0, t1 });
				});
			});

			seg.crosswalkRanges = this.acceptCrosswalkRanges(ranges);
		});
		this.computeChainCrosswalks();
	},

	// 曲线链的斑马线：区间在整条链的弧长上计算，再按子段边界切回各子段的局部参数。
	// 交叉道路的车身可能比离散子段还宽，路口两侧的斑马线往往落在相邻子段上，
	// 按子段各自计算时 band 会越出子段范围、区间被整条丢弃，斑马线就消失了。
	computeChainCrosswalks() {
		const chains = new Map();
		this.segments.forEach(seg => {
			if (!seg.curved) return;
			const list = chains.get(seg.chainId) || [];
			list.push(seg);
			chains.set(seg.chainId, list);
		});
		chains.forEach(chain => {
			chain.sort((a, b) => a.chainOffset - b.chainOffset);
			const chainLength = chain[chain.length - 1].chainOffset + chain[chain.length - 1].length;
			const ranges = [];
			// 沿链传播出来的虚拟路口与真实路口指向同一个世界位置，只取一次
			const seen = [];
			chain.forEach(seg => seg.intersections.forEach(int => {
				if (int.chainJoint) return;
				// 端头相接不画斑马线；曲线链只有链首 / 链尾才算端头，
				// 子段边界上的路口仍是链中段穿越，必须画
				if (this.chainEndSignAt(seg, int.point) !== 0) return;
				const B = int.crossRoad;
				if (this.chainEndSignAt(B, int.point) !== 0) return;
				if (seen.some(x => x.crossRoad === B && x.point.distanceTo(int.point) < 1e-3)) return;
				seen.push({ crossRoad: B, point: int.point });
				const band = this.getCrossBandRange(seg, int, 0, B.totalWidth / 2);
				if (!band) return;
				const lo = seg.chainOffset + band[0];
				const hi = seg.chainOffset + band[1];
				const left = { t0: lo - CROSSWALK_GAP - CROSSWALK_LENGTH, t1: lo - CROSSWALK_GAP };
				const right = { t0: hi + CROSSWALK_GAP, t1: hi + CROSSWALK_GAP + CROSSWALK_LENGTH };
				[left, right].forEach(r => {
					const t0 = Math.max(r.t0, 0);
					const t1 = Math.min(r.t1, chainLength);
					if (t1 - t0 < Math.min(CROSSWALK_LENGTH * 0.5, 2)) return;
					ranges.push({ t0, t1 });
				});
			}));

			const accepted = this.acceptCrosswalkRanges(ranges);
			// 链弧长区间按子段边界切开，各自写回子段局部参数
			accepted.forEach(r => {
				chain.forEach(seg => {
					const t0 = Math.max(r.t0, seg.chainOffset) - seg.chainOffset;
					const t1 = Math.min(r.t1, seg.chainOffset + seg.length) - seg.chainOffset;
					if (t1 - t0 < Math.min(CROSSWALK_LENGTH * 0.5, 2)) return;
					seg.crosswalkRanges.push({ t0, t1 });
				});
			});
			chain.forEach(seg => seg.crosswalkRanges.sort((a, b) => a.t0 - b.t0));
		});
	},

	// 排序并去掉相互重叠的斑马线区间（相邻路口过近时只保留先出现的一条）
	acceptCrosswalkRanges(ranges) {
		ranges.sort((a, b) => a.t0 - b.t0);
		const accepted = [];
		ranges.forEach(r => {
			if (accepted.some(a => r.t0 < a.t1 - 1e-6 && r.t1 > a.t0 + 1e-6)) return;
			accepted.push(r);
		});
		return accepted;
	},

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
	},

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
	},

	// 把沿本道路的裁剪区间收窄到交叉道路车身真正存在的范围（0 ≤ s ≤ cross.length）。
	// 端点相接时 half/sin(夹角) 在缓弯下会放大到几十米，把本道路的分隔线裁掉大半条，
	// 再用交叉道路的端面把区间收回到拐点附近，只需在拐点处做一段小圆角接续。
	// 区间与交叉道路车身完全不相交时返回 null，表示这里根本不需要裁剪。
	clampBandToCrossBody(segment, int, offset, band) {
		const B = int.crossRoad;
		const k2 = segment.dir.x * B.dir.x + segment.dir.z * B.dir.z;
		const c2 = segment.perp.x * B.dir.x + segment.perp.z * B.dir.z;
		if (Math.abs(k2) < 1e-6) return band;
		const sAt = this.paramOn(B, int.point) + offset * c2;
		const t0 = int.t - sAt / k2;
		const t1 = t0 + B.length / k2;
		const lo = Math.max(band[0], Math.min(t0, t1));
		const hi = Math.min(band[1], Math.max(t0, t1));
		if (lo > hi) return null;
		return [lo, hi];
	},

	// 交叉道路的车身是否压在本侧（lateral 的符号侧）：端点相接（L / T 型）时只压车身所在的内侧，
	// 从中间穿过时两侧都压。
	sideOverlapAt(segment, int, lateral) {
		const B = int.crossRoad;
		// 交叉道路是曲线链时按整条链判定端头：子段边界上的路口仍是链中段穿越，
		// 用子段自身的端头判定会把它误当成端点相接，只裁一侧、另一侧留下压路面的条带。
		const bEndSign = this.chainEndSignAt(B, int.point);
		if (bEndSign === 0) return true;
		const bodyDir = bEndSign === 1 ? -1 : 1;
		const bodyLateral = (B.dir.x * bodyDir) * segment.perp.x + (B.dir.z * bodyDir) * segment.perp.z;
		return Math.sign(bodyLateral) === Math.sign(lateral);
	},

	// 本路段需要让开交叉道路的区间（返回补集，即实际可以绘制的部分）。
	// offset：本线相对道路中心线的侧向偏移；margin：额外收缩量，车道线保留 0.5 避免与路面贴面，
	// 人行道用 0 以便与转角件无缝衔接。
	// sideOnly：只在交叉道路车身确实覆盖该侧时才裁剪（边线 / 条带用）——
	// 交叉道路从中间穿过时两侧都裁剪，端点相接（L/T 型）时只裁剪车身所在的内侧，
	// 外侧保留到端点由转角件衔接，避免被误切留下缝隙。
	// onlyCarriageway：只让到交叉道路的路缘（半宽），而不是人行道外沿（总宽）。
	getFreeRanges(segment, offset = 0, margin = 0.5, { sideOnly = false, onlyCarriageway = false } = {}) {
		const trims = [];
		segment.intersections.forEach(int => {
			const B = int.crossRoad;
			if (sideOnly && !this.sideOverlapAt(segment, int, offset)) return;
			// 折线拐点是同一道路的延续，只退到交叉段的路缘（半宽），分隔线可以贴近拐点；
			// 真实路口则退到交叉道路的人行道外沿，避免压到路口沥青面。
			const half = (int.chainJoint && !sideOnly) || onlyCarriageway ? B.halfW : B.totalWidth / 2;
			// 按本线的实际偏移裁剪：斜交时边线沿路方向多走/少走一段，
			// 只用中心线求解会让边线越过交叉道路路缘，压在路口沥青面上（多余边线）。
			let band = this.getCrossBandRange(segment, int, offset, half);
			if (!band) return;
			if (int.chainJoint && !sideOnly) {
				// 拐点处只用交叉子段的端面裁剪，缓弯下才不会把整条分隔线裁掉
				band = this.clampBandToCrossBody(segment, int, offset, band);
				if (!band) return;
			}
			trims.push([
				Math.max(0, band[0] - margin),
				Math.min(segment.length, band[1] + margin)
			]);
		});
		return this.rangesFromTrims(trims, segment.length);
	}
});

export const cornerPlugin = definePlugin('road.corner', {

	// 转角中心（两条侧向偏移线的合矢）在两条道路上的沿向投影符号。
	// 用于区分「转角越过道路端点（外角）」还是「落在端点之内（内角）」。
	cornerProjection(A, B, lateralA, lateralB) {
		const dx = A.perp.x * lateralA + B.perp.x * lateralB;
		const dz = A.perp.z * lateralA + B.perp.z * lateralB;
		return {
			sgnA: (dx * A.dir.x + dz * A.dir.z) > 0 ? 1 : -1,
			sgnB: (dx * B.dir.x + dz * B.dir.z) > 0 ? 1 : -1
		};
	},

	// 转角圆角曲线：以两条路缘延长线的交点为控制点的二次贝塞尔曲线。
	// 两端点分别落在两条路缘上，且两端切线严格平行于各自路缘，
	// 因此与直线段路缘平滑相接（不产生折角），直角与非直角转角均适用。
	// insetA / insetB：沿路缘方向的内缩量（边线取半个线宽，路面取 0）。
	//
	// sharp 标记：两条路缘延长线交点距离落在「正常圆角」区间之外。交点过近
	// （夹角很小，二次贝塞尔被压成尖角）或过远（近乎直通的缓弯 / 小角度交叉的
	// 内侧包角，二次贝塞尔弧顶鼓出十几米）时置位，此时同时生成三次贝塞尔圆角
	// arc，调用方一律沿 arc 收口，尖角与鼓包都被抹成平滑圆角。
	getCornerCurve(A, B, P, sA, sB, insetA = 0, insetB = 0) {
		const uA = A.perp.clone().multiplyScalar(sA);
		const uB = B.perp.clone().multiplyScalar(sB);
		const ta = P.clone().add(uA.clone().multiplyScalar(Math.max(A.halfW - insetA, 1e-3)));
		const tb = P.clone().add(uB.clone().multiplyScalar(Math.max(B.halfW - insetB, 1e-3)));
		const va = P.clone().add(uA.clone().multiplyScalar(A.halfW));
		const vb = P.clone().add(uB.clone().multiplyScalar(B.halfW));
		const cross = this.lineIntersect(va, A.dir, vb, B.dir);
		const ctrl = cross ? new THREE.Vector3(cross.x, 0, cross.z) : va.clone().add(vb).sub(P);
		// 同宽道路下交点距离为 halfW / cos(θ/2)，θ 为该侧路缘线夹角：
		// θ = 90° → 1.41 halfW（正常圆角），θ = 30° → 1.03 halfW（退化为尖角），
		// θ = 150° → 3.86 halfW（二次贝塞尔弧顶被甩到 2.4 halfW 外，远超路缘）。
		// 因此两端都要判：交点过近（θ 小，尖角）与交点过远（θ 大，近乎直通的缓弯、
		// 两条道路小角度交叉时的内侧包角）都不能用二次贝塞尔 —— 前者被压成尖角，
		// 后者弧顶会鼓出十几米压进人行道、外扩时还会自交画出半圆鼓包和尖刺。
		// 以两条道路半宽之和为基准：0.6 对应 θ ≈ 56°，1.3 对应 θ ≈ 135°，
		// 直角（0.71）与 120° 的 Y 型路口（1.0）都落在二次贝塞尔区间内。
		const size = A.halfW + B.halfW;
		const ctrlDist = ctrl.distanceTo(P);
		const near = ctrlDist < size * 0.6;
		const sharp = near || ctrlDist > size * 1.3;
		// 尖角与宽角都用三次贝塞尔圆角，只是「夹角过小 / 过大」的成因不同：
		//   夹角过小（near）：交点紧贴 P，二次贝塞尔的控制点被压到 P 附近，
		//     曲线退化成一条几乎贴着端面的直线，转角就成了尖角 + 缺口；
		//   夹角过大（宽角）：交点被甩到十几米外，二次贝塞尔的弧顶鼓到 2.4 halfW 以外，
		//     既超出路缘又会让外扩的人行道自交。两条道路以小角度交叉时，内侧包角
		//     就属于这一类（两条路缘几乎同向、交点落在端点背后很远）。
		// 三次贝塞尔把两端控制柄都指向路缘延长线交点、长度取弦长的固定比例，
		// 两端切线因此严格平行于各自路缘（与直线段路缘 G1 连续），
		// 弧顶鼓出量只与弦长成正比、尺度有界（半径约 0.6~1.2 倍半宽，大于人行道宽度，
		// 外扩不会自交），两种退化都被抹成平滑圆角。
		let arc = null;
		if (sharp) {
			const dirA = ctrl.clone().sub(ta);
			const dirB = ctrl.clone().sub(tb);
			const ok = dirA.lengthSq() > 1e-12 && dirB.lengthSq() > 1e-12;
			if (ok) {
				dirA.normalize();
				dirB.normalize();
				const h = ta.distanceTo(tb) * 0.3;
				arc = {
					p0: ta.clone(),
					p1: ta.clone().add(dirA.multiplyScalar(h)),
					p2: tb.clone().add(dirB.multiplyScalar(h)),
					p3: tb.clone()
				};
			}
		}
		return { ta, tb, ctrl, sharp, near, arc };
	},

	// 采样转角曲线：退化场景（sharp）走三次贝塞尔圆角（curve.arc），其余走二次贝塞尔
	sampleCornerCurve(curve, steps) {
		if (curve.arc) {
			const { p0, p1, p2, p3 } = curve.arc;
			const pts = [];
			for (let i = 0; i <= steps; i++) {
				const t = i / steps;
				const k0 = (1 - t) * (1 - t) * (1 - t);
				const k1 = 3 * t * (1 - t) * (1 - t);
				const k2 = 3 * t * t * (1 - t);
				const k3 = t * t * t;
				pts.push(p0.clone().multiplyScalar(k0)
					.add(p1.clone().multiplyScalar(k1))
					.add(p2.clone().multiplyScalar(k2))
					.add(p3.clone().multiplyScalar(k3)));
			}
			return pts;
		}
		const { ta, tb, ctrl } = curve;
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
	},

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
});