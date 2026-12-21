import * as THREE from 'three/webgpu';
import { definePlugin, JUNCTION_TOUCH_EPS } from './common.js';
export const vectorsPlugin = definePlugin('core.vectors', {

	// xz 平面内逆时针旋转 90 度（与 fork.js 一致）
	rotate90(v) {
		return new THREE.Vector3(-v.z, 0, v.x);
	},

	crossXZ(a, b) {
		return a.x * b.z - a.z * b.x;
	},

	// 计算 xz 平面内两条直线的交点（与 fork.js 一致）
	lineIntersect(p1, d1, p2, d2) {
		const denom = this.crossXZ(d1, d2);
		if (Math.abs(denom) < 1e-9) return null;
		const diff = new THREE.Vector3(p2.x - p1.x, 0, p2.z - p1.z);
		const t = this.crossXZ(diff, d2) / denom;
		return { x: p1.x + t * d1.x, z: p1.z + t * d1.z };
	},

	// 直线交点的 Vector3 形式（y = 0），平行时返回 null
	linePoint(p1, d1, p2, d2) {
		const p = this.lineIntersect(p1, d1, p2, d2);
		return p ? new THREE.Vector3(p.x, 0, p.z) : null;
	},

	// 点沿某条参考方向（origin, dir）的投影长度
	alongFrom(origin, dir, pt) {
		return (pt.x - origin.x) * dir.x + (pt.z - origin.z) * dir.z;
	},

	// 点在本路段上的沿路参数（未夹到 [0, length]）
	paramOn(seg, pt) {
		return this.alongFrom(seg.start, seg.dir, pt);
	},

	// 点在本路段上的侧向偏移（相对中心线，右为正）
	lateralOn(seg, pt) {
		return (pt.x - seg.start.x) * seg.perp.x + (pt.z - seg.start.z) * seg.perp.z;
	},

	// 交点在本路段上的收尾状态：-1 起点、1 终点、0 从中间穿过
	endSignAt(seg, t, eps = JUNCTION_TOUCH_EPS) {
		return t < eps ? -1 : (t > seg.length - eps ? 1 : 0);
	},

	// 路段上参数 t、侧向偏移 lateral 的点
	atPoint(seg, t, lateral) {
		return seg.start.clone()
			.add(seg.dir.clone().multiplyScalar(t))
			.add(seg.perp.clone().multiplyScalar(lateral));
	},

	// 铺装边线上的点：与 atPoint 相同，但在曲线链的子段接缝处改用斜接角点。
	// 相邻子段各自是矩形，接缝处两侧边线方向不同，直接用 atPoint 会在外侧
	// 留下楔形缺口、内侧两层重叠。斜接点让前一段的终点边与后一段的起点边重合。
	// 这里对任意侧向偏移都生效（边线、车道分隔线、人行道内外沿都要用）：
	// 偏移量越大，楔形缺口越大（边线在 9.9 m 处约 0.5 m），只斜接人行道是不够的。
	edgePoint(seg, t, lateral) {
		if (!seg.curved) return this.atPoint(seg, t, lateral);
		if (t <= 1e-6 && seg.prev) {
			const m = this.miterPoint(seg.prev, seg, lateral);
			if (m) return m;
		} else if (t >= seg.length - 1e-6 && seg.next) {
			const m = this.miterPoint(seg, seg.next, lateral);
			if (m) return m;
		}
		return this.atPoint(seg, t, lateral);
	},

	// 两条首尾相接的子段（a 的终点 = b 的起点）在侧向偏移 lateral 处的斜接交点：
	// 两条偏移线延长后的交点。转角极小时交点距离约等于 |lateral|，不会外溢；
	// 万一算出异常远的交点（子段方向接近反向）就放弃斜接，退回垂足。
	miterPoint(a, b, lateral) {
		const endA = a.start.clone()
			.add(a.dir.clone().multiplyScalar(a.length))
			.add(a.perp.clone().multiplyScalar(lateral));
		const startB = b.start.clone().add(b.perp.clone().multiplyScalar(lateral));
		const m = this.linePoint(endA, a.dir, startB, b.dir);
		if (!m || m.distanceTo(b.start) > Math.abs(lateral) * 2 + 1) return null;
		return m;
	},

	// 路段（或它所在的曲线链）的首尾端点与端头方向。
	// 曲线链的子段只是样条的离散采样，路口中心可能紧贴子段边界：
	// 转角件的半平面裁剪若按单个子段的范围做，补角件会被子段端面削掉一块，
	// 路口角落就露出背景。裁剪必须按整条链的范围，子段端面不是道路端头。
	chainEnds(seg) {
		if (!seg.curved) {
			return { start: seg.start, startDir: seg.dir, end: seg.end, endDir: seg.dir };
		}
		let first = seg;
		while (first.prev) first = first.prev;
		let last = seg;
		while (last.next) last = last.next;
		return { start: first.start, startDir: first.dir, end: last.end, endDir: last.dir };
	},

	// 路段所在链的总弧长（曲线链按 prev / next 串接，直线段就是自身长度）
	chainTotalLength(seg) {
		if (!seg.curved) return seg.length;
		let last = seg;
		while (last.next) last = last.next;
		return last.chainOffset + last.length;
	},

	// 点在某路段上的「链弧长」位置：曲线链为整条链上的位置，
	// 虚拟路口的参数可能落在子段之外，这里用点直接投影，不受子段范围限制
	chainParamOn(seg, pt) {
		return seg.chainOffset + this.paramOn(seg, pt);
	},

	// 路口是否落在道路真正的端头：-1 起点、1 终点、0 从中间穿过。
	// 曲线链的子段端面不是道路端头，只有链首 / 链尾才算；
	// 子段边界上的路口仍是链中段的穿越，斑马线、铺装都要按「中段」处理。
	chainEndSignAt(seg, pt, eps = JUNCTION_TOUCH_EPS) {
		if (!seg.curved) return this.endSignAt(seg, this.paramOn(seg, pt), eps);
		const u = this.chainParamOn(seg, pt);
		const total = this.chainTotalLength(seg);
		return u < eps ? -1 : (u > total - eps ? 1 : 0);
	},

	// 以 P 为原点、沿 seg 侧向偏移 lateral 的点
	sidePoint(P, seg, lateral) {
		return P.clone().add(seg.perp.clone().multiplyScalar(lateral));
	}
});

export const polygonPlugin = definePlugin('core.polygon', {

	// 半平面裁剪（Sutherland-Hodgman）：保留多边形中满足 dot(p - origin, dir) >= 0 的部分。
	// 用于斜交转角件收口，把越过道路端头的楔形裁掉。
	clipHalfPlane(poly, origin, dir) {
		if (!poly || poly.length < 3) return poly || [];
		const out = [];
		for (let i = 0; i < poly.length; i++) {
			const cur = poly[i];
			const nxt = poly[(i + 1) % poly.length];
			const sc = this.alongFrom(origin, dir, cur);
			const sn = this.alongFrom(origin, dir, nxt);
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
	},

	// 有符号面积（鞋带公式，逆时针为正）
	signedArea(poly) {
		let area = 0;
		for (let k = 0; k < poly.length; k++) {
			const q1 = poly[k];
			const q2 = poly[(k + 1) % poly.length];
			area += q1.x * q2.z - q2.x * q1.z;
		}
		return area / 2;
	},

	// 面积加权的多边形重心。凸块的重心必然落在自身内部，用于兜底判定「整块落在
	// 对方内部」的重叠：这种细长碎块（被切出来的十几厘米宽的斜条）顶点全压在对方
	// 边界附近，格点采样会整格跳过，只能靠重心识别。
	polyCentroid(poly) {
		let a = 0;
		let cx = 0;
		let cz = 0;
		for (let k = 0; k < poly.length; k++) {
			const q1 = poly[k];
			const q2 = poly[(k + 1) % poly.length];
			const cross = q1.x * q2.z - q2.x * q1.z;
			a += cross;
			cx += (q1.x + q2.x) * cross;
			cz += (q1.z + q2.z) * cross;
		}
		if (Math.abs(a) < 1e-12) return null;
		return { x: cx / (3 * a), z: cz / (3 * a) };
	},

	// 统一多边形绕序，保证挤出后正面朝上
	ensureCCW(poly) {
		if (this.signedArea(poly) < 0) poly.reverse();
		return poly;
	},

	polygonArea(poly) {
		return Math.abs(this.signedArea(poly));
	},

	// 去掉重复顶点（含首尾重复）。零长度边会让半平面裁剪的方向向量退化成零向量，
	// 此时「内侧」和「外侧」都会被判成全在界内，同一块多边形会被输出两遍。
	cleanPoly(poly, eps = 1e-4) {
		if (!poly || poly.length < 3) return [];
		const out = [];
		for (const p of poly) {
			const last = out[out.length - 1];
			if (last && Math.hypot(p.x - last.x, p.z - last.z) < eps) continue;
			out.push(p);
		}
		while (out.length >= 3) {
			const a = out[0];
			const b = out[out.length - 1];
			if (Math.hypot(a.x - b.x, a.z - b.z) < eps) out.pop();
			else break;
		}
		return out;
	},

	// 半平面裁剪（可分裂版）：返回若干个互不重叠的环。
	// 单环版对非凸多边形不成立：一刀把多边形切成两块时，它会把两块沿裁剪线串成一个环，
	// 该环自相重叠（面积算出来偏大），铺到地上就是共面闪面。这里按「入界链」分别闭合，
	// 每条链的两个端点都落在裁剪线上，闭合边贴着裁剪线，块与块天然不重叠。
	clipHalfPlaneSplit(poly, origin, dir) {
		const src = this.cleanPoly(poly);
		if (src.length < 3) return [];
		if (dir.lengthSq() < 1e-18) return [];
		const n = src.length;
		const s = src.map(p => this.alongFrom(origin, dir, p));
		// 全部在界内：整块保留
		if (s.every(v => v >= -1e-6)) return [src.map(p => p.clone())];
		// 从第一个界外顶点起遍历，保证链不会跨越数组首尾
		const start = s.findIndex(v => v < -1e-6);
		const rings = [];
		let chain = null;
		for (let k = 0; k <= n; k++) {
			const i = (start + k) % n;
			const j = (i + 1) % n;
			const cur = src[i];
			const nxt = src[j];
			const inCur = s[i] >= -1e-6;
			const inNxt = s[j] >= -1e-6;
			if (inCur) {
				if (!chain) chain = [];
				chain.push(cur.clone());
			}
			if (inCur !== inNxt) {
				const denom = s[i] - s[j];
				if (Math.abs(denom) > 1e-9) {
					const pt = cur.clone().lerp(nxt, s[i] / denom);
					if (inCur) {
						chain.push(pt);
						rings.push(chain);
						chain = null;
					} else {
						chain = [pt];
					}
				}
			}
		}
		if (chain && chain.length >= 3) rings.push(chain);
		return rings.filter(r => r.length >= 3 && this.polygonArea(r) > 1e-6);
	},

	// 多边形减去一个凸多边形：沿裁剪多边形的每条边依次切出「外侧」块（保留）与「内侧」块（继续裁），
	// 剩下的内侧残余就是交集，丢弃。返回可能由多块组成的数组。
	// 被裁的块允许是非凸的：每一刀用可分裂裁剪，内侧残余可能被切成多块，
	// 因此残余以数组形式继续参与后面的边，外侧块彼此不重叠。
	subtractConvex(poly, cutter) {
		const c = this.cleanPoly(this.ensureCCW(cutter.slice()));
		const pieces = [];
		if (c.length < 3) return [this.ensureCCW(poly.slice())];
		let remainings = [this.cleanPoly(this.ensureCCW(poly.slice()))];
		for (let i = 0; i < c.length && remainings.length; i++) {
			const a = c[i];
			const b = c[(i + 1) % c.length];
			const edge = b.clone().sub(a);
			if (edge.lengthSq() < 1e-12) continue;
			const inward = new THREE.Vector3(-edge.z, 0, edge.x);
			const next = [];
			remainings.forEach(rem => {
				this.clipHalfPlaneSplit(rem, a, inward.clone().negate()).forEach(o => pieces.push(o));
				this.clipHalfPlaneSplit(rem, a, inward).forEach(r => next.push(r));
			});
			remainings = next;
		}
		return pieces.filter(p => p.length >= 3 && this.polygonArea(p) > 1e-4);
	},

	// 从一组块里减掉一个裁剪体（裁剪体允许非凸）。
	// 块与裁剪体都按需拆成凸块，凸减法才成立；包围盒不重叠、或只共边相接的直接跳过。
	// 非凸裁剪体（带圆弧的转角件）若几乎盖满某块，直接丢掉整块，避免拆块数爆炸。
	subtractFromPieces(pieces, cutter) {
		const cb = this.polyBBox(cutter);
		const convex = this.isConvexPoly(cutter);
		const parts = (convex ? [cutter] : this.convexParts(cutter))
			.map(poly => ({ poly, box: this.polyBBox(poly) }));
		return pieces.reduce((acc, p) => {
			if (!this.bboxOverlap(this.polyBBox(p), cb) || !this.hasAreaOverlap(p, cutter)) return acc.concat([p]);
			if (!convex && this.coveredFraction(p, cutter) > 0.97) return acc;
			// 凸减法只对凸块成立：被真正切到的非凸块（带圆弧的转角件）先拆成凸块，
			// 否则减出来会自相重叠、出现细长碎边，挤出后就是闪面。
			// 没被切到的非凸块保持整块，避免三角形数量成倍增长。
			const self = this.isConvexPoly(p) ? [p] : this.convexParts(p);
			return acc.concat(self.flatMap(q => {
				const qb = this.polyBBox(q);
				return parts.reduce((a, { poly, box }) =>
					this.bboxOverlap(qb, box) && this.hasAreaOverlap(q, poly)
						? a.concat(this.subtractConvex(q, poly))
						: a.concat([q]), []);
			}));
		}, []);
	},

	// 判断多边形是否为凸多边形（subtractConvex 只对凸裁剪体成立）
	isConvexPoly(poly) {
		let sign = 0;
		for (let i = 0; i < poly.length; i++) {
			const a = poly[i];
			const b = poly[(i + 1) % poly.length];
			const c = poly[(i + 2) % poly.length];
			const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
			if (Math.abs(cross) < 1e-9) continue;
			const s = cross > 0 ? 1 : -1;
			if (sign === 0) sign = s;
			else if (sign !== s) return false;
		}
		return true;
	},

	// 把可能非凸的多边形拆成一组凸块（非凸时用耳切法拆成三角形）。
	// 非凸多边形直接参与半平面裁剪时，Sutherland-Hodgman 在一刀切成两块的情况下
	// 会沿裁剪线连出一条多余边，得到互相重叠的块；这些块铺在同一高度就会共面闪面。
	// 先拆成三角形再裁，块与块之间天然不重叠。
	triangulate(poly) {
		const p = this.ensureCCW(poly.slice());
		const idx = p.map((_, i) => i);
		const tris = [];
		let guard = idx.length * idx.length + 16;
		while (idx.length > 3 && guard-- > 0) {
			let cut = false;
			for (let i = 0; i < idx.length; i++) {
				const i0 = idx[(i + idx.length - 1) % idx.length];
				const i1 = idx[i];
				const i2 = idx[(i + 1) % idx.length];
				const a = p[i0], b = p[i1], c = p[i2];
				const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
				if (cross <= 1e-9) continue;
				let ear = true;
				for (let k = 0; k < idx.length; k++) {
					const ik = idx[k];
					if (ik === i0 || ik === i1 || ik === i2) continue;
					const q = p[ik];
					if (this.pointInPoly(q.x, q.z, [a, b, c])) { ear = false; break; }
				}
				if (!ear) continue;
				tris.push([a.clone(), b.clone(), c.clone()]);
				idx.splice(i, 1);
				cut = true;
				break;
			}
			if (!cut) break;
		}
		if (idx.length === 3) tris.push([p[idx[0]].clone(), p[idx[1]].clone(), p[idx[2]].clone()]);
		return tris.filter(t => this.polygonArea(t) > 1e-4);
	},

	// 多边形包围盒，用于快速排除不可能相交的裁剪体（避免逐块裁剪时数量爆炸）
	polyBBox(poly) {
		let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
		poly.forEach(p => {
			x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
			z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
		});
		return { x0, x1, z0, z1 };
	},

	bboxOverlap(a, b, pad = 0.01) {
		return a.x0 <= b.x1 + pad && a.x1 >= b.x0 - pad && a.z0 <= b.z1 + pad && a.z1 >= b.z0 - pad;
	},

	// 射线法判断点是否落在多边形内（多边形可能非凸）
	pointInPoly(x, z, poly) {
		let inside = false;
		for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
			const a = poly[i];
			const b = poly[j];
			if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) inside = !inside;
		}
		return inside;
	},

	// 多边形的凸块分解（凸多边形直接返回自身，非凸的用耳切法拆成三角形）。
	// 结果按多边形数组缓存：同一块会被反复当作裁剪体使用，重复三角化没有意义。
	convexParts(poly) {
		if (this.isConvexPoly(poly)) return [poly];
		this._convexCache = this._convexCache || new WeakMap();
		let parts = this._convexCache.get(poly);
		if (!parts) {
			parts = this.triangulate(poly);
			this._convexCache.set(poly, parts);
		}
		return parts;
	},

	// 采样估算 poly 落在 cutter 内的比例。非凸裁剪体（带圆弧的转角件）没法直接做凸减法，
	// 先用它判掉「几乎整块重合」的重复件，避免几十个三角形逐块相减。
	coveredFraction(poly, cutter) {
		const bb = this.polyBBox(poly);
		const n = 9;
		let total = 0;
		let inside = 0;
		for (let i = 1; i <= n; i++) {
			for (let j = 1; j <= n; j++) {
				const x = bb.x0 + (bb.x1 - bb.x0) * i / (n + 1);
				const z = bb.z0 + (bb.z1 - bb.z0) * j / (n + 1);
				if (!this.pointInPoly(x, z, poly)) continue;
				total++;
				if (this.pointInPoly(x, z, cutter)) inside++;
			}
		}
		return total ? inside / total : 0;
	},

	// 两条线段是否在内部真正相交（只碰端点 / 共线贴边不算）。
	segCross(a, b, c, d, eps) {
		const o = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
		const o1 = o(a, b, c);
		const o2 = o(a, b, d);
		const o3 = o(c, d, a);
		const o4 = o(c, d, b);
		if (Math.abs(o1) < eps || Math.abs(o2) < eps || Math.abs(o3) < eps || Math.abs(o4) < eps) return false;
		return ((o1 > 0) !== (o2 > 0)) && ((o3 > 0) !== (o4 > 0));
	},

	// 点是否严格落在多边形内部（离每条边都至少 eps，落在边上的点算外部）。
	// 射线法对「正好压在边上的点」判定不稳定，转角件的端点恰好压在条带端面上，
	// 会被误判成重叠。
	insideStrict(pt, poly, eps) {
		if (!this.pointInPoly(pt.x, pt.z, poly)) return false;
		for (let i = 0; i < poly.length; i++) {
			const a = poly[i];
			const b = poly[(i + 1) % poly.length];
			const ex = b.x - a.x;
			const ez = b.z - a.z;
			const len2 = ex * ex + ez * ez;
			let t = len2 > 0 ? ((pt.x - a.x) * ex + (pt.z - a.z) * ez) / len2 : 0;
			t = Math.max(0, Math.min(1, t));
			const dx = pt.x - (a.x + ex * t);
			const dz = pt.z - (a.z + ez * t);
			if (dx * dx + dz * dz < eps * eps) return false;
		}
		return true;
	},

	// 两块多边形是否存在「有面积的」重叠。共边相接（转角件的臂与条带端面、转角件内沿与
	// 路缘圆弧）在 bbox 上是相交的，但实际重叠面积为 0；若按 bbox 判定就进凸减法分支，
	// 非凸的圆弧转角件会被拆成几十个三角形再逐块相减，明明没切掉任何面积，
	// 却留下几十道内部竖壁，路口外圈出现一圈发暗的接缝。
	// 判定依据：顶点严格落入对方内部（含包含关系），或两边存在真正的边相交。
	hasAreaOverlap(p, q) {
		const eps = 1e-6;
		const touch = 1e-4;
		for (let i = 0; i < p.length; i++) if (this.insideStrict(p[i], q, touch)) return true;
		for (let i = 0; i < q.length; i++) if (this.insideStrict(q[i], p, touch)) return true;
		for (let i = 0; i < p.length; i++) {
			const a = p[i];
			const b = p[(i + 1) % p.length];
			for (let j = 0; j < q.length; j++) {
				if (this.segCross(a, b, q[j], q[(j + 1) % q.length], eps)) return true;
			}
		}
		// 细长碎块的顶点可能全部贴在自己 / 对方的边界附近（顶点判定与边相交判定都不触发），
		// 格点采样又会因为碎块太窄而整格跳过。重心在凸块内部，重心同时落在两块内部
		// 就说明确实有面积重叠，用它兜底。
		for (const [self, other] of [[p, q], [q, p]]) {
			const c = this.polyCentroid(self);
			if (c && this.insideStrict(c, self, touch) && this.insideStrict(c, other, touch)) return true;
		}
		// 顶点全落在对方边上的情形（转角件的臂正好压着条带端面、转角件内沿贴着路缘圆弧）
		// 只能靠内部采样区分：交集 bbox 退化成一条线说明是共边相接，
		// 交集 bbox 有厚度且采样点同时落在两块内部，才是真正的重叠。
		const bp = this.polyBBox(p);
		const bq = this.polyBBox(q);
		const x0 = Math.max(bp.x0, bq.x0);
		const x1 = Math.min(bp.x1, bq.x1);
		const z0 = Math.max(bp.z0, bq.z0);
		const z1 = Math.min(bp.z1, bq.z1);
		if (x1 - x0 <= touch || z1 - z0 <= touch) return false;
		const n = 7;
		for (let i = 1; i <= n; i++) {
			for (let j = 1; j <= n; j++) {
				const x = x0 + (x1 - x0) * i / (n + 1);
				const z = z0 + (z1 - z0) * j / (n + 1);
				const pt = { x, z };
				if (this.insideStrict(pt, p, touch) && this.insideStrict(pt, q, touch)) return true;
			}
		}
		return false;
	},

	// 把待铺的块逐个减掉「已经铺过的块」，只保留真正空出来的部分。
	// 两层同高度共面网格会互相抢深度，表现为闪面，所以任意两块占地都不允许重叠。
	dedupePieces(pieces, existing) {
		let list = pieces.map(p => this.cleanPoly(p)).filter(p => p.length >= 3 && this.polygonArea(p) > 1e-3);
		existing.forEach(cutter => {
			if (list.length) list = this.subtractFromPieces(list, cutter);
		});
		return list.map(p => this.cleanPoly(p)).filter(p => p.length >= 3 && this.polygonArea(p) > 1e-3);
	}
});