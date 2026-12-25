import * as THREE from 'three/webgpu';
import { definePlugin } from './common.js';
export const carriagewayPlugin = definePlugin('road.carriageway', {

	// 主路面（对应传送线平面）。路口处多条道路的矩形会在同一高度直接叠加：两层共面沥青互相抢深度，
	// 就是路口整片闪面。这里按段序依次减去前面各段的矩形：路口那块归先铺的道路，
	// 后面的道路只铺自己独有的部分。各块互不重叠，并集仍等于所有矩形的并集，因此不会在路口挖出空洞。
	createCarriageways() {
		const mat = this.createAsphaltMaterial();
		this._asphaltPieces = [];
		this.segments.forEach((seg, i) => {
			let pieces = [this.ensureCCW(seg.polygon)];
			for (let j = 0; j < i; j++) pieces = this.subtractFromPieces(pieces, this.segments[j].polygon);
			pieces = pieces.map(p => this.cleanPoly(p)).filter(p => p.length >= 3 && this.polygonArea(p) > 1e-3);
			pieces.forEach(p => {
				this._asphaltPieces.push(p.map(v => v.clone()));
				this.addFlatMesh(this.createShapeGeometry(p, this.carriagewayThickness), mat, `carriageway_${seg.id}`, 0);
			});
		});
	},

	// 两条道路端点相接构成 L 型转角时，外侧角的主路面会留下缺口，此处补齐
	createCarriagewayCorners() {
		const mat = this.createAsphaltMaterial();
		this._cwPieces = [];

		// 三条及以上道路共端点：按扇区统一建模，每个扇区只由围出它的那对相邻腿补一次。
		// 先做这一步，后面的「两条道路配对」只负责真正的两路转角，不再碰这些点。
		this.collectJunctionPoints().forEach(P => {
			const sectors = this.junctionSectors(P);
			if (!sectors) return;
			sectors.forEach(sec => {
				// 扇区里若还有别的道路车身穿过（例如第四条道路横穿路口），这一块由它自己铺
				if (this.quadrantBlockedByOtherRoad(sec.A, sec.B, P, sec.sA, sec.sB)) return;
				this.applyCarriagewayCorner(
					sec.A, sec.B, P, sec.sA, sec.sB,
					sec.aEndSign, sec.bEndSign, mat, false, true
				);
			});
		});

		this.forEachRoadPair((A, B, P, ta, tb) => {
			// 曲线链的子段端面不是道路端头：路口正好落在子段边界时，
			// 按子段范围判定会误当成 L 型端点相接，补出一块并不存在的转角沥青，
			// 与两侧道路的矩形互相咬合（共面闪面 / 多余补件）。端头判定一律按整条链。
			const aEndSign = this.chainEndSignAt(A, P);
			const bEndSign = this.chainEndSignAt(B, P);
			// 仅当两条道路端点相接（收尾/起始）时才构成转角，需要补齐外侧缺口
			if (aEndSign === 0 || bEndSign === 0) return;
			// 多路路口已在上面按扇区统一处理，这里不再按「两条道路配对」重复补一遍
			if (this.roadCountAtPoint(P) >= 3) return;
			this.addCarriagewayCorner(A, B, P, aEndSign, bEndSign, mat);
		});

		// 折线拐点：A 的终点与 B 的起点重合，等价于两条道路端点相接的 L 型转角，
		// 同样补外侧沥青圆角（含沿圆弧连续走线的边线）。
		// 内角不补：两条子段的路面矩形都延伸到穿过拐点的端面，内角楔形早已被铺满，
		// 再补一块同高的三角形就变成两层共面沥青互相抢深度（缓弯处闪面）。
		this.chainJoints.forEach(({ A, B, P }) => {
			// 该点还有第三条道路时按路口处理（见上），不再重复补拐点沥青，
			// 否则同一楔形会被铺两层、共面闪面。
			if (this.roadCountAtPoint(P) >= 3) return;
			this.addCarriagewayCorner(A, B, P, 1, -1, mat, true);
		});
	},

	addCarriagewayCorner(A, B, P, aEndSign, bEndSign, mat, outerOnly = false) {
		this.forEachQuadrant(A, B, P, (sA, sB) =>
			this.applyCarriagewayCorner(A, B, P, sA, sB, aEndSign, bEndSign, mat, outerOnly));
	},

	// 单个扇区的沥青补角。sA / sB 是「转角落在两条道路的哪一侧」的符号：
	// 两条道路共点时由 addCarriagewayCorner 遍历四种组合再按象限阻塞过滤；
	// 三条及以上道路共点时由 junctionSectors 显式给出，每个扇区只调用一次。
	// sectorMode 为真时（扇区显式给出），这块区域一定落在两条腿之间、两条路缘都朝向它，
	// 必然是外角圆角，不再用 endSign 的沿向投影去区分内外角。
	applyCarriagewayCorner(A, B, P, sA, sB, aEndSign, bEndSign, mat, outerOnly = false, sectorMode = false) {
		const steps = 16;
		// 两条道路在拐点处各有一个转角侧：
		//   外角（凸侧）：落在两条道路端点"越过"的一侧，符号与 aEndSign / bEndSign 同向；
		//   内角（凹侧）：落在两条道路"背对背"的一侧，符号与 aEndSign / bEndSign 反向。
		// 内角是两条路面各自到端点就终止、中间留下的楔形空洞，同样必须补沥青，
		// 否则会露出背景（缓弯内角表现为一个黑色三角形）。
		const { sgnA, sgnB } = this.cornerProjection(A, B, sA * A.halfW, sB * B.halfW);
		const outer = sectorMode || (sgnA === aEndSign && sgnB === bEndSign);
		const inner = !sectorMode && sgnA === -aEndSign && sgnB === -bEndSign;
		if (!outer && !inner) return;
		if (outerOnly && !outer) return;

		// 外侧路缘不再相交形成尖角，改为圆角曲线：
		// 两端落在两条道路的路缘端头、切线平行于路缘，与直线段路面平滑相接。
		// 夹角过小 / 过大（二次贝塞尔退化的尖角、缓弯）由 getCornerCurve 返回
		// 三次贝塞尔圆角（curve.arc），补角沿圆弧收口，尖角被抹圆；
		// 只有极端退化（无法给出控制柄方向）才退回两条路缘端点构成的小三角。
		const curve = this.getCornerCurve(A, B, P, sA, sB, 0, 0);
		// 确保与主路面一致的逆时针绕序，避免背面朝上被裁剪
		const poly = this.ensureCCW((outer && (curve.arc || !curve.sharp))
			? [P.clone(), ...this.sampleCornerCurve(curve, steps)]
			: [P.clone(), curve.ta.clone(), curve.tb.clone()]);

		// 沥青补角件不能与任何车行道矩形共面重叠：路口沥青已由各道路矩形铺满，
		// 补角只要压在其中任何一块上就是两层同高沥青互相抢深度闪面。
		// 车行道各块已按段序互减过，这里逐块减掉，只保留真正落在路缘之外的部分。
		let pieces = this.dedupePieces([poly], this._asphaltPieces || []);
		// 补角件之间同样不允许共面重叠，否则两层沥青互相抢深度闪面
		pieces = this.dedupePieces(pieces, this._cwPieces || []);
		pieces.forEach(q => {
			this._cwPieces.push(q.map(v => v.clone()));
			this.addFlatMesh(this.createShapeGeometry(q, this.carriagewayThickness), mat, 'carriageway_corner', 0);
		});

		// 边线沿转角圆弧连续走线（与两条道路的直线段边线首尾相接）。
		// 内角是凹角，两条边线各自到端点即可，不需要沿内角连线再接一段（会压在路面上）。
		// 三条及以上道路共端点的路口（三等分 Y 型）没有可包裹的转角，
		// 这条边线只会变成一条斜穿路口的短划，属于多余涂料，直接不画。
		if (outer && A.laneLine.edge && this.roadCountAtPoint(P) < 3) {
			// 与直线段边线一一对应：外线内缩半个线宽，双线时再沿圆弧画一条内线
			const insetsA = this.edgeInsets(A.laneLine);
			const insetsB = this.edgeInsets(B.laneLine);
			insetsA.forEach((ia, i) => this.drawCornerEdgeLine(A, B, P, sA, sB, ia, insetsB[Math.min(i, insetsB.length - 1)]));
		}
	}
});

export const paintPlugin = definePlugin('road.paint', {

	// 沿转角圆弧绘制边线：曲线内缩半个线宽，与两侧直线段边线接续
	drawCornerEdgeLine(A, B, P, sA, sB, insetA, insetB) {
		const cfg = A.laneLine;
		const color = cfg.edgeColor || cfg.color;
		const width = cfg.edgeWidth != null ? cfg.edgeWidth : cfg.width;
		const style = cfg.edgeStyle || 'solid';
		// 边线中心线必须取「路缘圆弧的等距内缩」，而不是把贝塞尔的两个端点内缩：
		// 二次贝塞尔共享控制点，只内缩端点时弧中部几乎不动（实测只内缩 0.07 m），
		// 条带的抗锯齿外沿会在弧中部越过路缘、压到人行道上（每个转角约 0.65 m²）。
		// 这里按 0 内缩采样路缘圆弧，再逐点沿法线向路口内推半个带宽：
		// 条带外沿正好压在路缘圆弧上，与两侧直线段边线（同样按带宽内缩）首尾接平。
		const curb = this.getCornerCurve(A, B, P, sA, sB, 0, 0);
		const half = this.paintBandHalf(width, style);
		const offA = Math.max(insetA, half);
		const offB = Math.max(insetB, half);
		let pts;
		if (curb.sharp && !curb.arc) {
			// 极端退化（无可用圆角曲线）时边线直接两点直线连接两个路缘端点，避免曲线自交
			pts = [
				this.sidePoint(P, A, sA * Math.max(A.halfW - offA, 1e-3)),
				this.sidePoint(P, B, sB * Math.max(B.halfW - offB, 1e-3))
			];
		} else {
			// 采样步数与路面补角、人行道转角件保持一致（都是 16）：
			// 三条折线若用不同步数逼近同一条曲线，中间会错开一个弦高，
			// 边线条带外沿就会越过路缘，压到人行道上。
			const raw = this.sampleCornerCurve(curb, 16);
			pts = raw.map((p, i) => {
				const t = i / (raw.length - 1);
				const d = offA + (offB - offA) * t;
				const prev = raw[Math.max(0, i - 1)];
				const next = raw[Math.min(raw.length - 1, i + 1)];
				const tangent = next.clone().sub(prev);
				if (tangent.lengthSq() < 1e-12) return p;
				const normal = this.rotate90(tangent).normalize();
				// 法线取指向路口（P）的一侧，即路缘内侧
				if (normal.dot(P.clone().sub(p)) < 0) normal.negate();
				return p.clone().add(normal.multiplyScalar(d));
			});
		}
		this.drawPaintRibbon(pts, width, color, style, cfg, 'laneLine_corner');
	},

	// 沿折线铺一条涂料条带（曲线车道线 / 转角边线共用）：
	// 逐点取法线向两侧外扩半个带宽，u 记录弧长、v 为带宽方向的有符号偏移，
	// 与 createPaintMaterial 的 UV 约定一致，虚线 / 双线 / 抗锯齿全部交给材质。
	drawPaintRibbon(points, width, color, style, cfg, name) {
		if (!points || points.length < 2) return;
		const half = this.paintBandHalf(width, style);
		const mat = this.createPaintMaterial(color, style, width, cfg.dashLength, cfg.gapLength);

		const positions = [];
		const uvs = [];
		const indices = [];
		let acc = 0;
		for (let i = 0; i < points.length; i++) {
			const p = points[i];
			const prev = points[Math.max(0, i - 1)];
			const next = points[Math.min(points.length - 1, i + 1)];
			const tangent = next.clone().sub(prev);
			const normal = tangent.lengthSq() < 1e-12
				? new THREE.Vector3(0, 0, 1)
				: new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
			if (i > 0) acc += p.distanceTo(points[i - 1]);
			const left = p.clone().add(normal.clone().multiplyScalar(-half));
			const right = p.clone().add(normal.clone().multiplyScalar(half));
			positions.push(left.x, 0, left.z, right.x, 0, right.z);
			uvs.push(acc, -half, acc, half);
			if (i > 0) {
				const a = (i - 1) * 2;
				indices.push(a, a + 1, a + 3, a, a + 3, a + 2);
			}
		}

		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
		geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
		geo.setIndex(indices);
		geo.computeVertexNormals();

		this.addPaintMesh(geo, mat, name || 'laneLine_paint', 2);
	},

	// 车道线：车道分隔线 + 边缘线，交叉口处裁剪
	// 涂料不再是逐段 BoxGeometry：每条线只生成一块贴合路面宽度的平面条带，
	// 虚线断口 / 双线间距 / 线宽抗锯齿全部由 TSL 材质按 UV 计算。
	createLaneLines() {
		this.segments.forEach(seg => {
			const cfg = seg.laneLine;
			const holes = seg.crosswalkRanges || [];
			this.getDividerOffsets(seg).forEach(offset => {
				// 每条分隔线按自身偏移单独裁剪，斜交时才不会伸进路口沥青面；
				// 再挖掉斑马线区间，分隔线止于斑马线边缘而不是压在白条上
				const ranges = this.subtractRanges(this.getFreeRanges(seg, offset), holes);
				ranges.forEach(r => this.drawPaintLine(seg, offset, r, cfg, cfg.style));
			});

			if (cfg.edge) {
				const edgeStyle = cfg.edgeStyle || 'solid';
				// 边线与人行道一致，按侧向裁剪：L 型转角外侧保留到道路端点，
				// 末端正好落在转角圆弧的起点；内侧只压到交叉道路的路缘（半宽）。
				// 双线边线（参考图路缘处的两条细白线）逐条按自身偏移裁剪。
				// paintBandHalf 为抗锯齿把条带做得比线宽略宽（实线多 0.08 m），
				// 若仍按「线中心内缩半个线宽」摆放，条带外沿会越过路缘 8 cm、压到人行道内沿；
				// 因此实线边线按条带半宽内缩，外沿正好落在路缘上（双线本身已内缩，保持原样）。
				const ew = cfg.edgeWidth != null ? cfg.edgeWidth : cfg.width;
				const minInset = this.paintBandHalf(ew, edgeStyle);
				this.edgeInsets(cfg).forEach(inset => {
					const off = Math.max(inset, minInset);
					const outer = seg.halfW - off;
					const inner = -(seg.halfW - off);
					const sideOpts = { sideOnly: true, onlyCarriageway: true };
					this.getFreeRanges(seg, outer, 0, sideOpts).forEach(r => this.drawPaintLine(seg, outer, r, cfg, edgeStyle, true));
					this.getFreeRanges(seg, inner, 0, sideOpts).forEach(r => this.drawPaintLine(seg, inner, r, cfg, edgeStyle, true));
				});
			}
		});
	},

	// 从绘制区间中挖掉被覆盖的区间（斑马线压住分隔线处）
	subtractRanges(ranges, holes) {
		if (!holes || !holes.length) return ranges;
		const result = [];
		ranges.forEach(r => {
			let pieces = [{ t0: r.t0, t1: r.t1 }];
			holes.forEach(h => {
				pieces = pieces.reduce((acc, p) => {
					if (h.t1 <= p.t0 + 1e-6 || h.t0 >= p.t1 - 1e-6) {
						acc.push(p);
						return acc;
					}
					if (h.t0 > p.t0 + 1e-6) acc.push({ t0: p.t0, t1: h.t0 });
					if (h.t1 < p.t1 - 1e-6) acc.push({ t0: h.t1, t1: p.t1 });
					return acc;
				}, []);
			});
			pieces.forEach(p => result.push(p));
		});
		return result;
	},

	// 边线的内缩量列表（相对车行道边缘，米）：外线内缩半个线宽；
	// 双线时再加一条内线，间距至少 1.2 倍线宽，任何线宽下两条线都不会粘连。
	edgeInsets(cfg) {
		const ew = cfg.edgeWidth != null ? cfg.edgeWidth : cfg.width;
		const insets = [ew / 2];
		if (cfg.edgeDouble) insets.push(ew / 2 + Math.max(cfg.edgeSpacing, ew * 1.2));
		return insets;
	},

	// 涂料条带的半宽（米）：比实际线宽略宽一点，让边缘抗锯齿发生在条带内部，
	// 而不是正好压在几何边界上被裁掉半个像素。双线的两条细线分别落在 ±0.7 倍线宽处、
	// 各自半宽 0.2 倍线宽，外沿到 0.9 倍线宽，因此条带取 0.95 倍。
	paintBandHalf(width, style) {
		return style === 'double' ? width * 0.95 : width * 0.5 + 0.08;
	},

	// 沿路段铺一块涂料条带：u 沿行车方向（米），v 沿路宽方向、以 offset 所在线为 0（米），
	// 与 createPaintMaterial / createCrosswalkMaterial 的 UV 约定一一对应。
	// 四角一律经 edgePoint 取点：曲线链的子段接缝处自动换成斜接角点，
	// 相邻子段的条带才会首尾接平。直接用 atPoint 时两侧边线按各自的法向偏移，
	// 接缝外侧会留下随侧向偏移放大的楔形缺口（边线在 9.9 m 处可达 0.5 m），
	// 俯视就是「边线断开」。
	addPaintBand(seg, t0, t1, offset, half, mat, name, order) {
		const along = t1 - t0;
		if (along <= 1e-6) return;
		const corners = [
			this.edgePoint(seg, t0, offset - half),
			this.edgePoint(seg, t1, offset - half),
			this.edgePoint(seg, t1, offset + half),
			this.edgePoint(seg, t0, offset + half)
		];
		this.addPaintMesh(
			this.createQuadGeometry(corners, [0, -half, along, -half, along, half, 0, half]),
			mat, name, order
		);
	},

	// 铺一条车道线 / 边线的可见区间
	drawPaintLine(segment, offset, range, cfg, style, isEdge = false) {
		const t0 = Math.max(range.t0, 0);
		const t1 = Math.min(range.t1, segment.length);
		if (t1 - t0 <= 1e-6) return;

		const color = isEdge ? (cfg.edgeColor || cfg.color) : cfg.color;
		const width = isEdge ? (cfg.edgeWidth != null ? cfg.edgeWidth : cfg.width) : cfg.width;
		const mat = this.createPaintMaterial(color, style, width, cfg.dashLength, cfg.gapLength);
		const half = this.paintBandHalf(width, style);

		this.addPaintBand(segment, t0, t1, offset, half, mat, `laneLine_${segment.id}`, 2);
	},

	// 路口斑马线：在每条道路的每个路口端铺一条横跨整条车行道的条带，
	// 条带 u 轴沿行车方向、v 轴沿路宽，条纹由 createCrosswalkMaterial 的 gridLine
	// 沿 v 轴周期生成，因此白条与行车方向平行、横向等宽等距；两端让出 CROSSWALK_GAP。
	createCrosswalks() {
		const mat = this.createCrosswalkMaterial();
		this.segments.forEach(seg => {
			seg.crosswalkRanges.forEach(range => {
				const t0 = Math.max(range.t0, 0);
				const t1 = Math.min(range.t1, seg.length);
				if (t1 - t0 <= 1e-6) return;

				const half = seg.halfW;

				// 斑马线画在车道线之上：即使边线一路延伸到路缘，也不会在白条上留缝
				this.addPaintBand(seg, t0, t1, 0, half, mat, `crosswalk_${seg.id}`, 3);
			});
		});
	},

	// 车道分隔线的偏移（相对中心线）：按车道等分，跳过两侧边线
	getDividerOffsets(seg) {
		const offsets = [];
		for (let i = 1; i < seg.laneCount; i++) offsets.push(-seg.halfW + i * seg.laneWidth);
		return offsets;
	},

	// 转角处的车道线连接：把两条道路的车道分隔线沿转角连起来。
	// 车道数相同一对一；车道数不同时按同一侧的比例映射（四车道 3 条汇到两车道 1 条）。
	createLaneConnections() {
		const joints = [];

		this.forEachRoadPair((A, B, P, ta, tb) => {
			// 只有两条道路都在此收尾/起始（L 型转角）才需要跨转角连接分隔线。
			// 曲线链的子段边界不是道路端头，端头判定按整条链做，
			// 否则路口恰好落在子段边界时会多画一段斜穿路面的连接线。
			if (this.chainEndSignAt(A, P) === 0 || this.chainEndSignAt(B, P) === 0) return;
			// 三条及以上道路共端点（三等分 Y 型路口）：两两之间的连接曲线会在路口中央
			// 互相交叉成 X 形，也没有「同一条车道」可对应，属于多余涂料，直接不画；
			// 分隔线在路口边界处收口，路口内保持纯沥青面。
			if (this.roadCountAtPoint(P) >= 3) return;
			joints.push({
				A, B, ta, tb,
				// 与 getFreeRanges 一致：真实路口退到人行道外沿，折线拐点只退到路缘
				halfA: B.totalWidth / 2,
				halfB: A.totalWidth / 2
			});
		});

		// 折线拐点等价于端点相接的 L 型转角，只退到交叉段路缘（半宽）。
		// 但该点若是三条及以上道路共端点的路口（三等分 Y 型），拐点本身就是路口中心，
		// 这里的连接线只会变成一条斜穿路口的短划，与上面两两之间的连接一样属于多余涂料，
		// 必须同样跳过，否则路口中央会残留一条交叉车道线。
		this.chainJoints.forEach(({ A, B, P }) => {
			if (this.roadCountAtPoint(P) >= 3) return;
			joints.push({ A, B, ta: A.length, tb: 0, halfA: B.halfW, halfB: A.halfW });
		});

		joints.forEach(joint => this.connectJointDividers(joint));
	},

	connectJointDividers({ A, B, ta, tb, halfA, halfB }) {
		const offA = this.getDividerOffsets(A);
		const offB = this.getDividerOffsets(B);
		if (!offA.length || !offB.length) return;

		// 以两条道路横向方向的合成轴排序，把「同一侧」的分隔线配成一对，
		// 这样连接曲线互不交叉；车道数不同时，多的一方逐条映射到少的一方。
		const axis = A.perp.clone().add(B.perp);
		if (axis.lengthSq() < 1e-8) axis.copy(A.perp);
		axis.normalize();
		const sA = Math.sign(A.perp.dot(axis)) || 1;
		const sB = Math.sign(B.perp.dot(axis)) || 1;
		const listA = offA.slice().sort((x, y) => (x - y) * sA);
		const listB = offB.slice().sort((x, y) => (x - y) * sB);

		const useA = listA.length >= listB.length;
		const big = useA ? listA : listB;
		const small = useA ? listB : listA;
		const ratio = small.length > 1 ? (small.length - 1) / (big.length - 1) : 0;

		for (let i = 0; i < big.length; i++) {
			const j = small.length > 1 ? Math.round(i * ratio) : 0;
			const oA = useA ? big[i] : small[j];
			const oB = useA ? small[j] : big[i];
			const pA = this.getJointDividerPoint(A, B, ta, oA, halfA);
			const pB = this.getJointDividerPoint(B, A, tb, oB, halfB);
			if (!pA || !pB) continue;
			this.drawJointDivider(A, B, pA, pB, A.laneLine);
		}
	},

	// 分隔线在转角处的端点：与 getFreeRanges 用同一套裁剪边界，
	// 保证连接曲线与直线段分隔线的端点严丝合缝。
	getJointDividerPoint(seg, cross, t, offset, half) {
		const int = { t, crossRoad: cross, point: this.atPoint(seg, t, 0) };
		let band = this.getCrossBandRange(seg, int, offset, half);
		if (!band) return null;
		band = this.clampBandToCrossBody(seg, int, offset, band);
		const margin = 0.5;
		// 转角在本路段起点一侧时，直线段从裁剪区间上端开始；在终点一侧时在下端结束
		const atStart = t <= seg.length / 2;
		const tt = atStart
			? Math.max(0, band[1] + margin)
			: Math.min(seg.length, band[0] - margin);
		return this.atPoint(seg, tt, offset);
	},

	// 沿转角绘制一条连接分隔线：控制点取两条分隔线的交点，两端切线平行于各自道路，
	// 因此与直线段分隔线首尾相接；线宽 / 双线 / 虚线同样由 createPaintMaterial 生成。
	drawJointDivider(A, B, p0, p1, cfg) {
		const ctrl = this.linePoint(p0, A.dir, p1, B.dir);
		// 两条分隔线平行（理论上不会出现）时退化为直线连接
		const pts = ctrl ? this.sampleCornerCurve({ ta: p0, tb: p1, ctrl }, 24) : [p0.clone(), p1.clone()];
		// 单线 / 双线 / 虚线都在材质里区分，这里只铺一条带宽足够的条带
		this.drawPaintRibbon(pts, cfg.width, cfg.color, cfg.style, cfg, 'laneLine_joint');
	}
});

export const sidewalkPlugin = definePlugin('road.sidewalk', {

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

			// 端点相接（L 型转角 / 折线拐点）时按侧区分处理，不能一律放行：
			//   凸侧（外角）：交叉道路不在这侧，条带无需让位，直接走到端点、按垂直于本段的端面收口，
			//     与转角件（缓弯四边形件 / 圆弧件）的端面共享同一条边，不会留下楔形缺口；
			//   凹侧（内角）：交叉道路车身就在这侧，两条道路的条带在拐点附近互相压住，
			//     必须继续按交叉道路人行道外沿裁剪，否则两层共面网格重叠会闪烁、并甩出多余薄片；
			//     被裁掉的空缺由平行四边形转角件填满（其两条边正是这里的裁剪线）。
			if (!this.sideOverlapAt(segment, int, aMid)) return;

			// 人行道内侧边缘进入 / 离开交叉道路人行道外沿的沿路位置。
			// 必须按本侧的实际偏移 aIn 求解：漏掉偏移会让切割线整体平移，斜交时出现缺口或重叠。
			const band = this.getCrossBandRange(segment, int, aIn, B.halfW + sw);
			if (!band) return;
			const [lo, hi] = band;

			// 该边界处的裁剪线：过内侧边缘交点、方向平行于交叉道路
			const cutAt = t => ({ point: this.atPoint(segment, t, aIn), dir: B.dir.clone() });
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
	},

	// 由区段信息构造人行道条带多边形：两端按裁剪线斜切，缺省为垂直于道路的切口
	buildStripPolygon(seg, { t0, t1, aIn, aOut, startLine, endLine }) {
		// 求某条偏移线（方向 = 本道路）与裁剪线的交点，失败则退回垂直切口。
		// 没有裁剪线时用 edgePoint：曲线链的子段接缝处取斜接点，
		// 相邻条带才会边对边贴合，而不是外侧留楔形缺口、内侧两层重叠。
		const meet = (t, lateral, line) => {
			if (!line) return this.edgePoint(seg, t, lateral);
			const p = this.atPoint(seg, t, lateral);
			return this.linePoint(p, seg.dir, line.point, line.dir) || p;
		};

		const i0 = meet(t0, aIn, startLine);
		const i1 = meet(t1, aIn, endLine);
		const o1 = meet(t1, aOut, endLine);
		const o0 = meet(t0, aOut, startLine);
		return this.ensureCCW([i0, i1, o1, o0]);
	},

	// 左右人行道（对应传送线挡板），交叉口处按侧向感知裁剪，斜交时按交叉道路外沿斜切
	createSidewalks() {
		const mat = this.createSidewalkMaterial();
		const height = this.sidewalkHeight;
		// 记录已经铺下的条带，供转角件避让：转角件只要压在条带上就是两层共面网格，
		// 会互相抢深度闪面，因此转角件一律先减掉条带占地，只保留真正空缺的部分。
		this._swStrips = [];
		this._swPieces = [];
		this.segments.forEach(seg => {
			// 三条及以上道路共端点（三等分 Y 型路口）时，条带不再按「交叉道路人行道外沿」斜切：
			// 那种斜切会把转角处的楔形区域整块切掉，而转角件（带圆弧、非凸）在多次裁剪去重后
			// 经常整块被丢弃，最终在路口外圈留下缺口或细缝。
			// 这里改为整条道路的完整人行道带，先减掉所有交叉道路的车行道占地与沥青补角，
			// 再与已铺条带互相去重：两条带在路口处正好以交叉道路的路缘 / 端面为共同边界，
			// 既不会留缝，也不会出现两层同高度网格互相抢深度。
			// 曲线参与的路口同样走完整条带：曲线离散成十几个子段，任何一个子段的车行道
			// 都不是一条直线，按「平行于交叉道路外沿」的直线裁剪会让条带与真实路缘错开
			// （斜交时尤其明显，条带整段压在沥青上、或与转角件之间留出十几厘米的缝）。
			// 完整条带只按各道路真实的车行道占地裁剪，路缘一律贴着实测几何走。
			const multi = this.segmentAtMultiJunction(seg) || this.segmentOnCurvedCrossing(seg) || this.segmentOnShallowCrossing(seg);
			[1, -1].forEach(sSide => {
				if (multi) {
					this.buildFullBandPieces(seg, sSide).forEach(poly => this.addSidewalkStrip(seg, poly, mat, height));
					return;
				}
				this.getSidewalkRanges(seg, sSide).forEach(range => {
					if (range.t1 - range.t0 <= 1e-6) return;
					this.addSidewalkStrip(seg, this.buildStripPolygon(seg, range), mat, height);
				});
			});
		});
	},

	// 该道路是否参与「三条及以上道路共端点」的路口
	segmentAtMultiJunction(seg) {
		return seg.intersections.some(int => this.roadCountAtPoint(int.point) >= 3);
	},

	// 该道路自身是曲线子段，或它的某个路口是与曲线链相交的：
	// 这两种情况下「平行于交叉道路的直线裁剪线」不再贴合真实路缘，必须改用完整条带。
	segmentOnCurvedCrossing(seg) {
		if (seg.curved) return true;
		return seg.intersections.some(int => int.crossRoad && int.crossRoad.curved);
	},

	// 两条道路以锐角（< 45°）斜交：此时「平行于交叉道路人行道外沿」的裁剪线
	// 与本条道路近乎平行，条带会被斜切出一条几十米长的尖楔，转角件只能补出
	// 同样细长的楔形薄片（俯视是一条刀刃状的尖角，3D 里是一堵竖起来的窄墙）。
	// 这种路口改走完整条带：条带按真实车行道占地裁剪、条带之间互相去重，
	// 楔形区域被两侧条带自然铺满，不再产生细长补件。
	segmentOnShallowCrossing(seg) {
		return seg.intersections.some(int => {
			const B = int.crossRoad;
			if (!B) return false;
			const sin = Math.abs(seg.dir.x * B.dir.z - seg.dir.z * B.dir.x);
			return sin < Math.sin(Math.PI / 4);
		});
	},

	// 整条道路某一侧的完整人行道带：直接取 lateral ∈ [halfW, halfW+sw] 的矩形，
	// 再逐块减掉其它道路的车行道占地（路缘之内都是沥青，人行道不能压上去）、
	// 沥青补角（转角圆角属于路面，人行道必须让开）与已铺条带。
	buildFullBandPieces(seg, sSide) {
		const aIn = sSide * seg.halfW;
		const aOut = sSide * (seg.halfW + this.sidewalkWidth);
		const band = this.ensureCCW([
			this.edgePoint(seg, 0, aIn),
			this.edgePoint(seg, 0, aOut),
			this.edgePoint(seg, seg.length, aOut),
			this.edgePoint(seg, seg.length, aIn)
		]);
		let pieces = this.carveOutsideCarriageways(band);
		// 沥青补角件同样是真实铺装（转角圆角属于路面），条带不能压上去：
		// 人行道抬高了 0.15 m，压上去就等于把人行道的方块盖在路口圆角上，
		// 圆角被整块吃掉、路口处人行道穿入路面。补角件是凸的圆弧楔形，
		// 用凸减法切条带不会切出自相重叠的碎块。
		pieces = this.dedupePieces(pieces, this._cwPieces || []);
		pieces = this.dedupePieces(pieces, this._swStrips);
		return pieces;
	},

	addSidewalkStrip(seg, poly, mat, height) {
		if (!poly || poly.length < 3 || this.polygonArea(poly) < 1e-3) return;
		this._swStrips.push(poly.map(v => v.clone()));
		this.addFlatMesh(this.createShapeGeometry(poly, height, {
			origin: seg.start,
			dir: seg.dir,
			perp: seg.perp
		}), mat, `sidewalk_${seg.id}`, height);
	},

	// 在交叉口转角处生成平行四边形人行道转角件，使两条道路的人行道连通
	createSidewalkCorners() {
		const mat = this.createSidewalkMaterial();
		const sw = this.sidewalkWidth;
		const h = this.sidewalkHeight;

		// 三条及以上道路共端点：按扇区统一建模。每个扇区只由围出它的那对相邻腿生成一次，
		// 中间那条腿只在左右两条道路的边线处被裁切，不参与任何外转角计算。
		this.collectJunctionPoints().forEach(P => {
			const sectors = this.junctionSectors(P);
			if (!sectors) return;
			sectors.forEach(sec => {
				if (this.quadrantBlockedByOtherRoad(sec.A, sec.B, P, sec.sA, sec.sB)) return;
				this.applySidewalkCorner(
					sec.A, sec.B, P, sec.sA, sec.sB,
					sec.aEndSign, sec.bEndSign, mat, sw, h, true
				);
			});
		});

		this.forEachRoadPair((A, B, P, ta, tb) => {
			// 多路路口已按扇区统一处理，这里不再按「两条道路配对」重复铺一遍
			if (this.roadCountAtPoint(P) >= 3) return;
			this.addSidewalkCorner(A, B, P, ta, tb, mat, sw, h);
		});

		// 折线拐点：ta = A.length、tb = 0，等价于 L 型端点相接，
		// 外侧生成包裹人行道的 L 型转角件，内侧由平行四边形转角件把两条条带接合，
		// 与两侧条带的裁剪线（平行于相邻子段）沿同一条边界闭合。
		this.chainJoints.forEach(({ A, B, P }) => {
			// 该点还有第三条道路时按路口处理（见上），不再单独补拐点转角件，
			// 否则同一扇区会被铺两层、共面闪面。
			if (this.roadCountAtPoint(P) >= 3) return;
			this.addSidewalkCorner(A, B, P, A.length, 0, mat, sw, h);
		});
	},

	addSidewalkCorner(A, B, P, ta, tb, mat, sw, h) {
		// 曲线链的子段端面不是道路端头（折线拐点则确实是端点相接，但那些子段不是曲线，
		// chainEndSignAt 会退回子段自身的端头判定），因此统一按整条链判定。
		const aEndSign = this.chainEndSignAt(A, P);
		const bEndSign = this.chainEndSignAt(B, P);
		this.forEachQuadrant(A, B, P, (sA, sB) =>
			this.applySidewalkCorner(A, B, P, sA, sB, aEndSign, bEndSign, mat, sw, h));
	},

	// 单个扇区的人行道转角件。sA / sB 的含义与 applyCarriagewayCorner 一致：
	// 两条道路共点时由 addSidewalkCorner 遍历四种组合并按象限阻塞过滤；
	// 三条及以上道路共点时由 junctionSectors 显式给出，每个扇区只调用一次。
	// sectorMode 为真时（扇区显式给出），这块区域一定落在两条腿之间的空扇区上，
	// 必然需要沿路缘圆弧外扩的 L 型包裹件，不再用沿向投影去判断是否越过端点。
	applySidewalkCorner(A, B, P, sA, sB, aEndSign, bEndSign, mat, sw, h, sectorMode = false) {
		const aIn = sA * A.halfW;
		const aOut = sA * (A.halfW + sw);
		const bIn = sB * B.halfW;
		const bOut = sB * (B.halfW + sw);

		// 转角中心：判断该转角是否落在两条道路实际延伸的象限内（避免在端点处生成悬空转角）
		const { sgnA, sgnB } = this.cornerProjection(A, B, sA * (A.halfW + sw / 2), sB * (B.halfW + sw / 2));
		const aPast = sgnA === aEndSign;
		const bPast = sgnB === bEndSign;

		// 两条道路端点相接构成 L 型转角时，外侧角需要一整块 L 形包裹件
		// （平行四边形只覆盖重叠角，会留缝）。共端点道路 ≥3 时同样需要它来补外圈，
		// 与条带 / 其它补件的重叠统一由 addSidewalkPolygon 里的去重逻辑切掉。
		if (sectorMode || (aEndSign !== 0 && bEndSign !== 0 && aPast && bPast)) {
			this.addSidewalkLCorner(A, B, P, sA, sB, aIn, aOut, bIn, bOut, mat, sw, h);
			return;
		}

		// 其余情况是「两条条带各自被对方裁掉一块」留下的空缺。
		// 判定「某条道路的条带在本侧被对方车身裁掉」：对方车身方向指向本侧即为裁掉；
		// 对方从中间穿过（endSign === 0）时车身向两侧延伸，两侧都算被裁。
		// 门控只要求「至少一侧被裁」：只要有一侧的条带在此终止，这块平行四边形
		// 就不会被另一侧连续的条带覆盖，必须补上，否则路口外侧会露出背景
		//（T 型 / 十字路口远端外侧的 4×4 m 缺口，就是漏判这一侧造成的）。
		// 补件与条带 / 沥青 / 其它补件的重叠，统一由 addSidewalkPolygon 的去重逻辑切掉。
		// 两条道路以锐角（< 45°）斜交，无论横穿、T 型还是端点相接的 V 型：
		// 路口处的空缺由完整条带（buildFullBandPieces）铺满，条带按真实车行道占地裁剪，
		// 边界就是两条路缘；V 型的外侧角另有 L 型包裹件沿圆角外扩，都不需要这块补件。
		// 若仍补这个平行四边形，四条边界线两两求交、夹角越小交点越远，
		// 会沿两条近乎平行的路缘甩出一片长尖楔（实测 20° 夹角下顶点伸到路口外 11.5 m，
		// 俯视就是人行道外沿多出两个向下的尖刺），故锐角斜交一律跳过。
		const sinCross = Math.abs(A.dir.x * B.dir.z - A.dir.z * B.dir.x);
		if (sinCross < Math.sin(Math.PI / 4)) return;

		const aBodyDir = aEndSign === 1 ? A.dir.clone().negate() : A.dir.clone();
		const bBodyDir = bEndSign === 1 ? B.dir.clone().negate() : B.dir.clone();
		const aTrimmed = bEndSign === 0 || bBodyDir.dot(A.perp) * sA > 0;
		const bTrimmed = aEndSign === 0 || aBodyDir.dot(B.perp) * sB > 0;
		if (!aTrimmed && !bTrimmed) return;

		// 四条边界线两两相交围出平行四边形：内沿贴着两条路缘、外沿贴着人行道外沿
		const v1 = this.linePoint(this.sidePoint(P, A, aIn), A.dir, this.sidePoint(P, B, bIn), B.dir);
		const v2 = this.linePoint(this.sidePoint(P, A, aIn), A.dir, this.sidePoint(P, B, bOut), B.dir);
		const v3 = this.linePoint(this.sidePoint(P, A, aOut), A.dir, this.sidePoint(P, B, bOut), B.dir);
		const v4 = this.linePoint(this.sidePoint(P, A, aOut), A.dir, this.sidePoint(P, B, bIn), B.dir);
		if (!v1 || !v2 || !v3 || !v4) return;

		let poly = [v1, v2, v3, v4];
		// 这块四边形的两条边就是两条条带的裁剪线（平行于交叉道路人行道外沿），
		// 端点相接时它合法地跨过 A 的终点 / B 的起点，因此只裁剪「非路口端」，
		// 否则会被单条道路的范围切成碎片、留下缺口。
		// 曲线链的子段端面不是道路端头：路口中心紧贴子段边界时若按子段范围裁，
		// 转角件会被削掉一块，路口角落露出背景。裁剪范围一律按整条链的端头判定。
		const aEnds = this.chainEnds(A);
		const bEnds = this.chainEnds(B);
		const aClipSign = this.chainEndSignAt(A, P);
		const bClipSign = this.chainEndSignAt(B, P);
		if (aClipSign !== -1) poly = this.clipHalfPlane(poly, aEnds.start, aEnds.startDir);
		if (aClipSign !== 1) poly = this.clipHalfPlane(poly, aEnds.end, aEnds.endDir.clone().negate());
		if (bClipSign !== -1) poly = this.clipHalfPlane(poly, bEnds.start, bEnds.startDir);
		if (bClipSign !== 1) poly = this.clipHalfPlane(poly, bEnds.end, bEnds.endDir.clone().negate());
		this.addSidewalkPolygon(poly, A, B, mat, h, P);
	},

	// 一条道路的完整占地（车行道 + 两侧人行道）矩形。
	// 用于让转角件避让「第三条道路」：三等分 Y 型路口的每个转角件都会有一部分
	// 落在对面那条道路的占地上，不裁掉就会变成穿进路面的人行道。
	// 取点必须用 edgePoint：曲线链的子段端面在斜接（miter）处是延长后的角点，
	// 用垂足矩形会让占地比真实沥青短一截，斜接处的沥青楔形露在裁剪范围之外，
	// 人行道条带就会在子段接缝附近压到沥青上（俯视是一列骑在路缘上的小方块）。
	roadFootprint(seg, extra = this.sidewalkWidth) {
		const w = seg.halfW + extra;
		return this.ensureCCW([
			this.edgePoint(seg, 0, w),
			this.edgePoint(seg, 0, -w),
			this.edgePoint(seg, seg.length, -w),
			this.edgePoint(seg, seg.length, w)
		]);
	},

	// 减掉所有道路的车行道占地，只保留路缘之外的部分。
	// 共端点道路 ≥3 时路口沥青由各道路矩形叠出来，转角件落在其中任何一块上
	// 都会变成两层共面沥青互相抢深度，必须整体挖掉。
	carveOutsideCarriageways(poly) {
		let pieces = [this.ensureCCW(poly)];
		this.segments.forEach(seg => {
			pieces = this.subtractFromPieces(pieces, this.roadFootprint(seg, 0));
		});
		return pieces.filter(p => p.length >= 3);
	},

	// 铺一块人行道转角件：先减去所有「第三条道路」的占地，再逐块挤出。
	// 避让后为空的块（整块落在别的道路路面上）直接丢弃。
	// avoid 为额外必须让开的铺装（路口圆角沥青件）。
	addSidewalkPolygon(poly, A, B, mat, h, P, avoid) {
		// 共端点道路达到三条时，第三条道路的人行道条带会紧贴转角件外沿，
		// 若仍按「车行道 + 人行道」的完整占地裁剪，转角件几乎被削光、路口外圈露出背景。
		// 此时只避让对方的车行道，外沿交给扇区裁剪来收口。
		const multi = !!P && this.roadCountAtPoint(P) >= 3;
		let pieces = [this.ensureCCW(poly)];
		this.segments.forEach(seg => {
			// 两条道路共点的普通转角：转角件的内边界就是 A / B 的路缘线，
			// 与这两条道路自己的车行道只共边、不重叠，减掉只会切出碎边，故跳过。
			// 但多路路口（扇区）不行：条带被裁后转角件的内边界可能是两个路缘端点的
			// 弦（sharp 收口），这条弦会横穿两条道路自己的车行道，不减就会有一块
			// 抬高 0.15 m 的人行道压在路口沥青上（俯视就是路面缺一块）。
			if ((seg === A || seg === B) && !multi) return;
			// 同一条折线 / 曲线链的相邻子段不是「第三条道路」：曲线离散后每个子段的
			// 「车行道 + 人行道」完整占地是一块横穿路口转角的矩形，若照第三条道路处理，
			// 路口转角件会被相邻子段整块削掉，转角处只剩几条细缝、外侧露出背景。
			// 这类子段只避让车行道（那块确实是沥青），人行道部分交给条带与转角件去重。
			const sameChain = this.isChainContinuation(seg, A) || this.isChainContinuation(seg, B);
			pieces = this.subtractFromPieces(
				pieces,
				this.roadFootprint(seg, (multi || sameChain) ? 0 : this.sidewalkWidth)
			);
		});
		// 条带与已经铺下的补件都要让开：转角件只填真正空出来的缝隙，
		// 这样路口处既不会出现两层人行道叠在一起闪面，也不会因为整块被挖掉而露出背景。
		if (avoid && avoid.length) pieces = this.dedupePieces(pieces, avoid);
		pieces = this.dedupePieces(pieces, this._swStrips || []);
		// 三条及以上道路共端点时，各扇区的转角件本就互不重叠、只共边相接，
		// 若仍逐块与「已铺转角件」做减法，圆弧/多边形在共边处的判定误差会触发凸减法，
		// 把一整块干净的转角件拆成十几块三角形碎块，外圈收口呈锯齿状、留下缺口。
		// 此时只避让条带与车行道，转角件之间按扇区自然拼接成连续外圈。
		if (!multi) pieces = this.dedupePieces(pieces, this._swPieces || []);

		pieces.forEach(p => {
			// 已铺列表里保留原始块（可能是非凸的圆弧转角件），去重时按覆盖率判定即可，
			// 若拆成几十个三角形登记，裁剪体的数量会成倍增长、逐块减法的时间爆炸。
			this._swPieces.push(p.map(v => v.clone()));
			this.addFlatMesh(this.createShapeGeometry(p, h, {
				origin: A.start,
				dir: A.dir,
				perp: A.perp
			}), mat, 'sidewalk_corner', h);
		});
	},

	// L 型端点相接的外侧角：生成包裹两条道路外侧人行道的转角件。
	// 参考城市天际线（Cities: Skylines）的交叉口圆角：内边界是贴着两条路缘的圆角曲线，
	// 两端落在路缘端头、切线平行于路缘；外边界沿法线等宽外扩 sw，
	// 因此转角处人行道带宽与直线段完全一致，两端切口与条带端面平齐、无缝。
	addSidewalkLCorner(A, B, P, sA, sB, aIn, aOut, bIn, bOut, mat, sw, h) {
		if (A.halfW <= 1e-6 || B.halfW <= 1e-6) return;

		// 内边界与路面补角用的是同一条曲线，保证人行道内沿紧贴路面外沿。
		const curve = this.getCornerCurve(A, B, P, sA, sB, 0, 0);

		let poly, avoid = null;
		// 内边界必须与路面补角完全一致，否则两者会互相咬进一小条：人行道抬高 0.15 m，
		// 咬进去就是盖在路面上的细长重叠面；两条近乎平行的边界再触发逐块凸减法，
		// 就会切出一串细长碎边，渲染成小尖刺 / 黑缝。
		// 臂（P + 侧向 * 半宽 ~ P + 侧向 * (半宽 + sw)）正好是两侧条带的端面，
		// 因此转角件与条带、路面补角都只共边、不重叠。
		// 三条及以上道路共端点（三等分 Y 型路口）同样走这套：每个空扇区各铺一块，
		// 扇区之间被道路车行道隔开，天然互不重叠。
		if (curve.sharp && !curve.arc) {
			// 极端退化（两条路缘线近乎重合、无法给出圆角控制柄方向）时，
			// 内边界直接取两个路缘端点，外边界沿两条人行道外沿走，用四边形 / 五边形收口。
			// 臂必须与两侧条带的端面完全重合：条带在路口端是按垂直于本段的方向切口、
			// 止于端点参数（起点 t=0 / 终点 t=length），因此内沿端点取 P + aIn*perp、
			// 外沿端点取 P + aOut*perp。若改用圆弧切点（curve.ta / curve.tb，参数在端点之内），
			// 转角件的臂会缩回到条带内部、整块压住条带端头，去重时被切成几十块碎片。
			const iA = this.sidePoint(P, A, aIn);
			const iB = this.sidePoint(P, B, bIn);
			const oA = this.sidePoint(P, A, aOut);
			const oB = this.sidePoint(P, B, bOut);
			// 两条人行道外沿的交点就是转角的「斜接角」：只有把转角件补到这个点，
			// 外圈才是一条连续的路缘线；只连 oA-oB 会在外侧留一个三角形缺口（露出背景）。
			const X = this.linePoint(oA, A.dir, oB, B.dir);
			// 斜接臂长随「两条外沿夹角 θ」急剧放大：臂长 = d·cot(θ/2)，d = halfW + sw。
			// θ = 90° 时臂长正好等于 d（正常转角），θ = 20° 时臂长 5.7d（实测 51 m），
			// 斜接点会被甩到几十米外，路口外侧多出一整块巨大的人行道尖刺（多余构件），
			// 还会盖住相邻道路。这里用「臂长 / 转角尺寸」的比值判定，与路宽、人行道宽都无关：
			// 比值 ≤ 2（θ ≥ 53°）用斜接收口，更尖的扇区退化为直线斜切，不让外沿无限外延。
			const dA = oA.distanceTo(P);
			const dB = oB.distanceTo(P);
			const miter = X
				&& dA > 1e-6 && dB > 1e-6
				&& X.distanceTo(oA) <= dA * 2
				&& X.distanceTo(oB) <= dB * 2
				&& X.distanceTo(P) > dA
				&& X.distanceTo(P) > dB;
			// 顶点必须沿转角的真实边界走一圈：A 的内沿端点 → A 的外沿端点 → 斜接角 →
			// B 的外沿端点 → B 的内沿端点，再回到起点。
			// 写成 [iA, iB, oB, oA] 是自交的蝴蝶结四边形，挤出后顶面三角化会把这块区域
			// 撕成两半，转角处就会出现 V 形缺口和尖角。
			poly = this.ensureCCW(miter
				? [iA, oA, X, oB, iB]
				: [iA, oA, oB, iB]);
			// 直线收口的内边是两个路缘端点的连线，而路面补角是向外鼓起的圆角，
			// 弦与圆弧之间那块是沥青路面。转角件必须把这块让出来，否则人行道
			// 会整块盖在路口圆角上（人行道抬高 0.15 m，等于路口处穿入路面）。
			avoid = this._cwPieces || null;
		} else {
			// 采样步数必须与路面补角（addCarriagewayCorner 的 steps=16）一致：
			// 两条折线若用不同步数逼近同一条曲线，中间会错开一个弦高（约 2 cm），
			// 人行道内沿与路面圆角互相咬进一小条，共面判定变成「有面积重叠」，
			// 非凸的圆弧转角件随即被拆成几十个三角形逐块相减（实测 280 块碎片）。
			const steps = 16;
			const innerPts = this.sampleCornerCurve(curve, steps);
			const outerPts = this.offsetCurve(innerPts, sw, P);
			// 外沿两端必须精确落在条带端面的外端点（P + 侧向 * (半宽 + 人行道宽)）：
			// 曲线法线外扩是按「相邻采样点的弦」求法线的，端点法线与真实切向差半个采样步角，
			// 外扩后端点会偏出十几厘米，转角件的臂与条带端面之间就留下一条三角缝隙 / 尖刺。
			outerPts[0] = this.sidePoint(P, A, aOut);
			outerPts[outerPts.length - 1] = this.sidePoint(P, B, bOut);
			// 内边就是路缘圆弧本身，与路面补角只共边、不重叠，无需额外让开。
			poly = [...innerPts, ...outerPts.reverse()];
		}

		this.addSidewalkPolygon(poly, A, B, mat, h, P, avoid);
	}
});