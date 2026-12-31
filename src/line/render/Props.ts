import { world as W } from '../config';

/** a tree's load of snow, as in Line's Props.ts; `low` (the valley's) is snowier here */
export const TREE_SNOW = {
	color: [0.83, 0.87, 0.94],
	low: [0.35, 0.95],
	top: [0.5, 1],
	else: [0.3, 0.9],
	high: [1200, 2000],
};
const g2 = (v: number[]) => `vec2(${v.map((n) => n.toFixed(3)).join(', ')})`;
export const treeLoad = (y: string) => /* glsl */ `
	float own = fract(sin(dot(floor(mod(instanceMatrix[3].xz, ${W.chunkSize.toFixed(3)}) * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
	float up = smoothstep(${TREE_SNOW.high[0]!.toFixed(3)}, ${TREE_SNOW.high[1]!.toFixed(3)}, ${y});
	vec2 range = mix(${g2(TREE_SNOW.else)}, mix(${g2(TREE_SNOW.low)}, ${g2(TREE_SNOW.top)}, up), uArea);
	vLoad = mix(range.x, range.y, own);`;
