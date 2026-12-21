import { CylinderGeometry, LatheGeometry, Vector2 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { voxelize } from "./node_modules/threejs-particle-fluids/dist/softbody/index.js";

const LOWER_RIM_Y = 0.55;
const UPPER_RIM_Y = 1.05;
const NOZZLE_Y = 1.13;

const lower = new LatheGeometry([
  new Vector2(0.13, 0.425),
  new Vector2(0.94, 0.548),
  new Vector2(0.94, 0.552),
  new Vector2(0.13, 0.552),
  new Vector2(0.13, 0.425),
], 48);

const upper = new LatheGeometry([
  new Vector2(0.09, 1.0),
  new Vector2(0.44, 1.058),
  new Vector2(0.44, 1.062),
  new Vector2(0.09, 1.062),
  new Vector2(0.09, 1.0),
], 32);

const jet = new CylinderGeometry(0.045, 0.045, 0.3, 16);
jet.translate(0, NOZZLE_Y + 0.15, 0);

const merged = mergeGeometries([lower, upper, jet], false);
console.log("flow tris", merged.index.count / 3);

for (const r of [0.010, 0.011, 0.012, 0.013, 0.014, 0.016]) {
  const t0 = performance.now();
  const shape = voxelize(merged, { particleRadius: r });
  const pool = Math.round(Math.PI * 1.44 * 1.44 * 0.045 / (2 * r) ** 3);
  console.log("r=" + r + " flow=" + shape.count + " pool~" + pool + " total~" + (shape.count + pool) + " -> " + (performance.now() - t0).toFixed(0) + " ms");
}
