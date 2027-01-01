import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { patchAtmosphere } from '../line/render/Atmosphere';
import type { Hill } from '../world/Hill';
import { halfWidth } from '../world/Land';
import { Builder } from './build';
import { buildInrun } from './Inrun';
import { range } from './Land';
import { surface } from './surfaces';

/** the hill itself: inrun, take-off, distance lines. Forward is −z: world z = −x of the profile */

function label(text: string, color: string) {
	const cv = document.createElement('canvas');
	cv.width = 256;
	cv.height = 128;
	const c = cv.getContext('2d')!;
	c.fillStyle = color;
	c.fillRect(0, 0, 256, 128);
	c.fillStyle = '#fff';
	c.font = '700 92px system-ui, sans-serif';
	c.textAlign = 'center';
	c.textBaseline = 'middle';
	c.fillText(text, 128, 70);
	const map = new CanvasTexture(cv);
	map.colorSpace = SRGBColorSpace;
	// two, back to back: from below it isn't mirrored
	const m = patchAtmosphere(new MeshStandardMaterial({ map }), undefined, 'plain');
	const group = new Group();
	for (const turn of [0, Math.PI]) {
		const face = new Mesh(new PlaneGeometry(4, 2), m);
		face.rotation.y = turn;
		group.add(face);
	}
	// on two posts
	const post = new CylinderGeometry(0.06, 0.06, 2.6, 6).translate(0, -2, 0);
	for (const e of [-1.5, 1.5]) {
		const leg = new Mesh(post, surface('plain', 0x6d7780, 0.5));
		leg.position.x = e;
		group.add(leg);
	}
	return group;
}

export function buildHill(hill: Hill) {
	const group = new Group();
	const b = new Builder();
	buildInrun(b, hill);
	group.add(b.build());

	// distance lines
	const l = new Builder();
	const mark = surface('plain', 0xd8342a);
	const blue = surface('plain', 0x3b6fae);
	const faint = surface('plain', 0x7f93ad);
	const { k, hs } = hill.spec;
	const lines = [...range(k / 2, Math.floor((hs + 13) / 5) * 5, 5).filter((d) => d !== k && d !== hs), k, hs];
	for (const dist of lines) {
		const x = hill.xAt(dist);
		const main = dist === k || dist === hs;
		l.box(main ? mark : dist % 10 ? faint : blue, [halfWidth(hill, x) * 2, 0.05, main ? 0.45 : 0.18], [0, hill.height(x) + 0.02, x], hill.slope(x));
		if (!main && (dist % 10 || Math.abs(dist - hs) < 4)) continue;
		for (const e of [-1, 1]) {
			const sign = label(String(dist), main ? '#d8342a' : '#3b6fae');
			sign.position.set(e * (halfWidth(hill, x) + 2.4), hill.height(x) + 2.4, -x);
			group.add(sign);
		}
	}
	group.add(l.build(false));
	return group;
}
