import {
	CustomBlending,
	HalfFloatType,
	InstancedBufferAttribute,
	InstancedBufferGeometry,
	LinearFilter,
	Mesh,
	MaxEquation,
	OneFactor,
	OrthographicCamera,
	PlaneGeometry,
	RedFormat,
	Scene,
	ShaderMaterial,
	Vector2,
	WebGLRenderTarget,
	type WebGLRenderer,
} from 'three';
import { terrainUniforms } from './TerrainMaterial';

/**
 * Board tracks: a 2048² float target covering 128 × 128 m around the player. Moves with
 * the player (snapped to texels; content shifted on recentre), fades out slowly. Stamps are
 * soft oriented rectangles written with MAX blending. The terrain shader reads it.
 */
const RES = 2048;
const SIZE = 128;
const MAX_STAMPS = 256;

export class TrailMap {
	private a: WebGLRenderTarget;
	private b: WebGLRenderTarget;
	private cam = new OrthographicCamera(0, 1, 1, 0, -1, 1);
	private copyScene = new Scene();
	private stampScene = new Scene();
	private copyMat: ShaderMaterial;
	private stampGeo: InstancedBufferGeometry;
	private stampData = new Float32Array(MAX_STAMPS * 4); // u, v, angle, intensity
	private stampSize = new Float32Array(MAX_STAMPS * 2); // half length, half width (uv)
	private count = 0;
	readonly center = new Vector2(); // render space x/z
	private pendingShift = new Vector2();
	fadeTime = 150; // s

	constructor(private renderer: WebGLRenderer) {
		const opts = { type: HalfFloatType, format: RedFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false };
		this.a = new WebGLRenderTarget(RES, RES, opts);
		this.b = new WebGLRenderTarget(RES, RES, opts);
		this.copyMat = new ShaderMaterial({
			uniforms: { uPrev: { value: this.a.texture }, uShift: { value: new Vector2() }, uFade: { value: 1 } },
			vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
			fragmentShader: /* glsl */ `
				uniform sampler2D uPrev; uniform vec2 uShift; uniform float uFade; varying vec2 vUv;
				void main() {
					vec2 uv = vUv + uShift;
					float v = 0.0;
					if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) v = texture2D(uPrev, uv).r * uFade;
					gl_FragColor = vec4(v, 0.0, 0.0, 1.0);
				}`,
			depthTest: false,
			depthWrite: false,
		});
		const quad = new Mesh(new PlaneGeometry(1, 1), this.copyMat);
		quad.frustumCulled = false;
		this.copyScene.add(quad);

		const base = new PlaneGeometry(1, 1);
		this.stampGeo = new InstancedBufferGeometry();
		this.stampGeo.index = base.index;
		this.stampGeo.setAttribute('position', base.getAttribute('position'));
		this.stampGeo.setAttribute('uv', base.getAttribute('uv'));
		this.stampGeo.setAttribute('stamp', new InstancedBufferAttribute(this.stampData, 4));
		this.stampGeo.setAttribute('stampSize', new InstancedBufferAttribute(this.stampSize, 2));
		const stampMat = new ShaderMaterial({
			vertexShader: /* glsl */ `
				attribute vec4 stamp; attribute vec2 stampSize; varying vec2 vUv; varying float vI;
				void main() {
					vUv = uv; vI = stamp.w;
					float c = cos(stamp.z), s = sin(stamp.z);
					vec2 p = position.xy * 2.0 * vec2(stampSize.y, stampSize.x); // x across, y along
					vec2 r = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
					vec2 uv2 = stamp.xy + r;
					gl_Position = vec4(uv2 * 2.0 - 1.0, 0.0, 1.0);
				}`,
			fragmentShader: /* glsl */ `
				varying vec2 vUv; varying float vI;
				void main() {
					vec2 d = abs(vUv - 0.5) * 2.0;
					float a = (1.0 - smoothstep(0.45, 1.0, d.x)) * (1.0 - smoothstep(0.35, 1.0, d.y));
					gl_FragColor = vec4(vI * a, 0.0, 0.0, 1.0);
				}`,
			blending: CustomBlending,
			blendEquation: MaxEquation,
			blendSrc: OneFactor,
			blendDst: OneFactor,
			depthTest: false,
			depthWrite: false,
		});
		const stamps = new Mesh(this.stampGeo, stampMat);
		stamps.frustumCulled = false;
		this.stampScene.add(stamps);
		terrainUniforms.uTrailSize.value = SIZE;
		terrainUniforms.uTrailTexel.value = 1 / RES;
		this.clear();
	}

	clear() {
		const r = this.renderer;
		const prev = r.getRenderTarget();
		for (const t of [this.a, this.b]) {
			r.setRenderTarget(t);
			r.setClearColor(0x000000, 0);
			r.clear(true, false, false);
		}
		r.setRenderTarget(prev);
		terrainUniforms.uTrailMap.value = this.a.texture;
	}

	/** render-space position of the board; heading angle around y (atan2(x, z)); intensity 0..1; lengths in metres */
	stamp(x: number, z: number, angle: number, intensity: number, halfLen = 0.8, halfWid = 0.16) {
		if (this.count >= MAX_STAMPS || intensity <= 0.001) return;
		const u = (x - this.center.x) / SIZE + 0.5;
		const v = (z - this.center.y) / SIZE + 0.5;
		if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) return;
		const i = this.count++;
		// uv space: x → u, z → v; angle measured from +v toward +u
		this.stampData[i * 4] = u;
		this.stampData[i * 4 + 1] = v;
		this.stampData[i * 4 + 2] = -angle;
		this.stampData[i * 4 + 3] = intensity;
		this.stampSize[i * 2] = halfLen / SIZE;
		this.stampSize[i * 2 + 1] = halfWid / SIZE;
	}

	/** floating origin moved by (dx, dz): our render-space centre moves the other way */
	rebase(dx: number, dz: number) {
		this.center.x -= dx;
		this.center.y -= dz;
	}

	update(dt: number, px: number, pz: number) {
		const texel = SIZE / RES;
		const shift = this.pendingShift.set(0, 0);
		if (Math.abs(px - this.center.x) > 16 || Math.abs(pz - this.center.y) > 16) {
			const nx = Math.round(px / texel) * texel;
			const nz = Math.round(pz / texel) * texel;
			shift.set((nx - this.center.x) / SIZE, (nz - this.center.y) / SIZE);
			this.center.set(nx, nz);
			// stamps queued this frame were in the old frame of reference
			for (let i = 0; i < this.count; i++) {
				this.stampData[i * 4]! -= shift.x;
				this.stampData[i * 4 + 1]! -= shift.y;
			}
		}
		const r = this.renderer;
		const prev = r.getRenderTarget();
		const autoClear = r.autoClear;
		r.autoClear = false;
		// copy (shift + fade) a → b
		this.copyMat.uniforms.uPrev!.value = this.a.texture;
		this.copyMat.uniforms.uShift!.value.copy(shift);
		this.copyMat.uniforms.uFade!.value = Math.exp(-dt / this.fadeTime);
		r.setRenderTarget(this.b);
		r.render(this.copyScene, this.cam);
		if (this.count > 0) {
			this.stampGeo.instanceCount = this.count;
			(this.stampGeo.getAttribute('stamp') as InstancedBufferAttribute).needsUpdate = true;
			(this.stampGeo.getAttribute('stampSize') as InstancedBufferAttribute).needsUpdate = true;
			r.render(this.stampScene, this.cam);
			this.count = 0;
		}
		r.setRenderTarget(prev);
		r.autoClear = autoClear;
		const t = this.a;
		this.a = this.b;
		this.b = t;
		terrainUniforms.uTrailMap.value = this.a.texture;
		terrainUniforms.uTrailCenter.value.copy(this.center);
	}
}
