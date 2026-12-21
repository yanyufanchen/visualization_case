import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const srcPath = 'e:/项目/测试/road/road.js';
const base = 'file:///E:/项目/测试/particle/node_modules/three/';
let src = readFileSync(srcPath, 'utf8');
src = src.replace("from 'three/webgpu'", `from '${base}build/three.webgpu.js'`);
src = src.replace("from 'three/tsl'", `from '${base}build/three.tsl.js'`);
const tmp = 'e:/项目/测试/particle/tmp-road-mod.mjs';
writeFileSync(tmp, src);

const { RoadGenerator } = await import(pathToFileURL(tmp).href);

const data = {
	segments: [
		{ id: 1, points: [[-200, 0], [300, 0]], type: 'fourRoad' },
		{ id: 2, points: [[-200, 0], [-200, -200], [200, -70], [200, 70]], type: 'twoRoad' },
		{ id: 3, points: [[100, -300], [100, 300]], type: 'twoRoad' },
		{ id: 4, points: [[-200, 300], [100, 300]], type: 'fourRoad' },
		{ id: 5, points: [[100, -250], [300, -210]], type: 'twoRoad' }
	],
	roadStyles: {
		twoRoad: { laneCount: 2, laneColor: 'red' },
		fourRoad: { laneCount: 4, laneColor: 'red' }
	},
	laneWidth: 20
};

const g = new RoadGenerator({ roadData: data });

const counts = {};
const bad = [];
g.group.children.forEach(c => {
	counts[c.name] = (counts[c.name] || 0) + 1;
	const pos = c.geometry.attributes.position;
	for (let i = 0; i < pos.count; i++) {
		if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
			bad.push(c.name);
			return;
		}
	}
});

console.log('chainJoints =', g.chainJoints.length);
console.log('mesh counts =', counts);
console.log('non-finite meshes =', bad);

g.segments.forEach((seg, i) => {
	console.log(`seg#${i} id=${seg.id} part=${seg.part} len=${seg.length.toFixed(2)} intersections=${seg.intersections.length}`);
});

[1, -1].forEach(sSide => {
	g.segments.forEach((seg, i) => {
		const rs = g.getSidewalkRanges(seg, sSide);
		console.log(`sidewalk seg#${i} side=${sSide} ranges=`, rs.map(r => `${r.t0.toFixed(1)}..${r.t1.toFixed(1)}`).join(' | '));
	});
});