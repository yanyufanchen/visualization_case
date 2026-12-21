import * as THREE from 'three/webgpu';
import { color as tslColor, float, vec3, mix, smoothstep, fract, fwidth, mx_noise_float, mx_fractal_noise_float, positionWorld, normalWorld, uv } from 'three/tsl';
import { CONCRETE_JOINT_PERIOD, CROSSWALK_STRIPE_PERIOD, CROSSWALK_STRIPE_HALF, CROSSWALK_COLOR, gridLine, lineAA, definePlugin } from './common.js';
export const meshPlugin = definePlugin('core.mesh', {

	// 铺一块平躺在 xz 平面上的挤出网格：挤出沿局部 +z，绕 x 轴转 90° 立起来
	addFlatMesh(geo, mat, name, y) {
		const mesh = new THREE.Mesh(geo, mat);
		mesh.name = name;
		mesh.rotation.x = Math.PI / 2;
		mesh.position.y = y;
		this.group.add(mesh);
	},

	// 铺一块平躺的涂料面片：抬高到车道线高度，并按 renderOrder 压在其他涂料之上
	addPaintMesh(geo, mat, name, order) {
		const mesh = new THREE.Mesh(geo, mat);
		mesh.name = name;
		mesh.position.y = this.laneLineHeight / 2 + 0.01;
		mesh.renderOrder = order;
		this.group.add(mesh);
	},

	// 沿路方向长度 along、横向半宽 half 的矩形四角（顺序与 UV 约定一致）
	bandCorners(seg, center, along, half) {
		const d = seg.dir.clone().multiplyScalar(along / 2);
		const p = seg.perp.clone().multiplyScalar(half);
		return [
			center.clone().sub(d).sub(p),
			center.clone().add(d).sub(p),
			center.clone().add(d).add(p),
			center.clone().sub(d).add(p)
		];
	},

	// 四边形面片：四角 + 米制 UV（u 沿行车方向、v 沿路宽）
	createQuadGeometry(corners, uv) {
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(
			corners.flatMap(c => [c.x, 0, c.z])
		), 3));
		geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
		geo.setIndex([0, 1, 2, 0, 2, 3]);
		geo.computeVertexNormals();
		return geo;
	},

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
});

export const materialsPlugin = definePlugin('core.materials', {

	// 车道线 / 斑马线涂料材质：几何只提供「沿路 u / 沿路宽 v」的米制 UV，
	// 线宽、双线、虚线断口、边缘抗锯齿、磨损噪点全部在 TSL 节点里生成，
	// 不再用逐段 BoxGeometry 拼接（与 city.html 的 createRoadMaterial 同一范式）。
	createPaintMaterial(color, style, width, dashLength, gapLength) {
		const key = `paint_${color}_${style}_${width}_${dashLength}_${gapLength}`;
		if (this.materialCache[key]) return this.materialCache[key];

		const mat = new THREE.MeshStandardNodeMaterial({
			metalness: 0,
			roughness: 0.62,
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide
		});

		const coords = uv();
		const across = coords.y;

		// 横向线宽：单线一条带；双线在带内并排两条细线，间距与直线段保持一致
		let mask;
		if (style === 'double') {
			const singleW = width * 0.4;
			const off = width * 0.7;
			mask = lineAA(across.sub(off), singleW / 2).max(lineAA(across.add(off), singleW / 2));
		} else {
			mask = lineAA(across, width / 2);
		}

		// 纵向虚线：按「实线段 + 间隙」周期切分，断口同样做像素级抗锯齿
		if (style === 'dashed') {
			const period = Math.max(dashLength + gapLength, 1e-3);
			const phase = fract(coords.x.div(period)).mul(period);
			const aa = fwidth(coords.x).max(1e-4);
			mask = mask.mul(smoothstep(float(dashLength).add(aa), float(dashLength).sub(aa), phase));
		}

		// 涂料磨损：世界空间噪点，磨损处略微变薄、半透明，避免纯色塑料感
		const world = positionWorld;
		const wear = mx_noise_float(world.mul(6)).mul(0.5).add(0.5);
		const grain = mx_noise_float(world.mul(30)).mul(0.5).add(0.5);
		mat.colorNode = tslColor(color).mul(wear.mul(0.12).add(grain.mul(0.05)).add(0.86));
		mat.opacityNode = mask.mul(smoothstep(0.22, 0.6, wear).mul(0.25).add(0.75));

		this.materialCache[key] = mat;
		return mat;
	},

	// 斑马线材质：u 沿行车方向、v 沿路宽（与 drawPaintLine 的 UV 约定一致），
	// 条纹沿 v 均匀重复、长轴沿 u 铺满斑马线深度，即参考图1 的排列：
	// 白条与行车方向平行、横向等宽等距，路宽方向左右对称。
	// 条带几何本身就贴合车行道宽度，抗锯齿由 gridLine 的 fwidth 自适应完成。
	createCrosswalkMaterial() {
		if (this.materialCache.crosswalk) return this.materialCache.crosswalk;

		const mat = new THREE.MeshStandardNodeMaterial({
			metalness: 0,
			roughness: 0.62,
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide
		});

		const coords = uv();
		// 条纹中心落在 0 / ±1.2 / ±2.4 … 处（v 以车行道中心为 0），
		// 两侧天然对称，最外一条白条距路缘半个周期，不会出现被裁掉一半的残条
		const stripes = gridLine(coords.y, CROSSWALK_STRIPE_PERIOD, CROSSWALK_STRIPE_HALF);

		const world = positionWorld;
		const wear = mx_noise_float(world.mul(5)).mul(0.5).add(0.5);
		const grain = mx_noise_float(world.mul(30)).mul(0.5).add(0.5);
		mat.colorNode = tslColor(CROSSWALK_COLOR).mul(grain.mul(0.05).add(wear.mul(0.03)).add(0.93));
		mat.opacityNode = stripes;

		this.materialCache.crosswalk = mat;
		return mat;
	},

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
	},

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
		// 铺装色按参考图压深一档：中深灰的混凝土板，板缝处再压暗，方格清晰可见
		const concrete = tslColor('#96948e')
			.mul(speckle.mul(0.14).add(grain.mul(0.06)).add(0.82))
			.mul(joints.mul(-0.32).add(1));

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
});
