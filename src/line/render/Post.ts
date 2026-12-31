import {
	BlendFunction,
	BloomEffect,
	DepthOfFieldEffect,
	Effect,
	EffectComposer,
	EffectPass,
	GodRaysEffect,
	KernelSize,
	NoiseEffect,
	RenderPass,
	ToneMappingEffect,
	ToneMappingMode,
	VignetteEffect,
} from 'postprocessing';
import {
	Color,
	HalfFloatType,
	Mesh,
	MeshBasicMaterial,
	SphereGeometry,
	Uniform,
	type Camera,
	type Scene,
	type Vector3,
	type WebGLRenderer,
} from 'three';
import type { Palette } from './Grading';
import { render as R } from '../config';

/** the disc the god rays come from: m from the camera towards the sun, inside the far plane, and its radius: ~9° across,
 *  much bigger than the sun itself, so tree edges have a bright sky to cut shafts out of */
export const SUN_DISC = { far: 1500, r: 120 };

/** Lift/gain tint, saturation, contrast, plus faint radial speed streaks. Runs after tone mapping. */
class GradingEffect extends Effect {
	constructor() {
		super(
			'GradingEffect',
			/* glsl */ `
			uniform vec3 uLift;
			uniform vec3 uGain;
			uniform float uSat;
			uniform float uContrast;
			uniform float uToe;
			uniform float uSpeed;
			void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
				vec3 c = inputColor.rgb;
				// speed streaks: sample toward the centre near the edges
				if (uSpeed > 0.001) {
					vec2 d = uv - 0.5;
					float r = length(d);
					float k = smoothstep(0.25, 0.75, r) * uSpeed;
					vec3 acc = c;
					for (int i = 1; i <= 5; i++) {
						acc += texture2D(inputBuffer, uv - d * float(i) * 0.012 * k).rgb;
					}
					c = mix(c, acc / 6.0, min(k * 2.0, 1.0));
				}
				float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
				// shadows lean toward lift, highlights toward gain
				vec3 shadowT = mix(vec3(1.0), uLift * 2.2, (1.0 - smoothstep(0.0, 0.55, l)) * 0.55);
				c *= shadowT;
				c *= mix(vec3(1.0), uGain, smoothstep(0.4, 1.0, l));
				c = mix(vec3(l), c, uSat);
				// contrast about the middle. The straight line takes everything under ~3 % to black (these are linear
				// values: ~20 % on screen), one channel after the other: dark wood in shade goes black, in the sun dark red.
				// uToe 1: below the middle a power curve through black instead, the same slope where they meet
				vec3 line = (c - 0.5) * uContrast + 0.5;
				vec3 curve = 0.5 * pow(max(2.0 * c, vec3(0.0)), vec3(uContrast));
				c = mix(line, mix(line, curve, step(c, vec3(0.5))), uToe);
				outputColor = vec4(max(c, 0.0), inputColor.a);
			}`,
			{
				uniforms: new Map<string, Uniform>([
					['uLift', new Uniform(new Color(0.2, 0.2, 0.3))],
					['uGain', new Uniform(new Color(1, 1, 1))],
					['uSat', new Uniform(1)],
					['uContrast', new Uniform(1)],
					['uToe', new Uniform(0)],
					['uSpeed', new Uniform(0)],
				]),
			},
		);
	}
}

export class Post {
	readonly composer: EffectComposer;
	readonly bloom: BloomEffect;
	readonly grading = new GradingEffect();
	readonly vignette: VignetteEffect;
	readonly noise: NoiseEffect;
	readonly tone: ToneMappingEffect;
	readonly dof: DepthOfFieldEffect;
	/** the scene. After it the composer copies the whole depth buffer, for the passes that read it: only while one is on */
	private scenePass: RenderPass;
	private dofPass: EffectPass;
	/** bloom and tone mapping; at bloom 0 (quality low) the tone-only pass runs instead: the bloom
	 * would still render its luminance pass and blur levels every frame, to add nothing */
	private bloomPass: EffectPass;
	private tonePass: EffectPass;
	/** god rays: a sun disc rendered against the scene's depth, then blurred toward the sun */
	readonly godRays: GodRaysEffect;
	private godPass: EffectPass;
	private sunDisc: Mesh<SphereGeometry, MeshBasicMaterial>;
	/** the god rays run once at nothing, as the page loads: their six shaders compile then, not at the first trees of a
	 *  ride (19 ms, a dropped frame) */
	private godWarm = false;
	enabled = true;

	constructor(
		private renderer: WebGLRenderer,
		private scene: Scene,
		private camera: Camera,
	) {
		this.composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType, multisampling: 0 });
		this.composer.addPass((this.scenePass = new RenderPass(scene, camera)));
		this.bloom = new BloomEffect({ intensity: R.bloom, luminanceThreshold: 0.85, luminanceSmoothing: 0.2, mipmapBlur: true, radius: 0.7 });
		this.tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
		this.vignette = new VignetteEffect({ darkness: R.vignette, offset: 0.3 });
		this.noise = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.SCREEN });
		this.noise.blendMode.opacity.value = R.grain;
		this.dof = new DepthOfFieldEffect(camera, { focusDistance: 0.02, focalLength: 0.05, bokehScale: 3 });
		this.dofPass = new EffectPass(camera, this.dof);
		this.dofPass.enabled = false;
		this.composer.addPass(this.dofPass);
		this.bloomPass = new EffectPass(camera, this.bloom, this.tone);
		this.tonePass = new EffectPass(camera, new ToneMappingEffect({ mode: ToneMappingMode.AGX }));
		this.composer.addPass(this.bloomPass);
		this.composer.addPass(this.tonePass);
		this.setBloomPass();
		// not in the scene: the effect renders it on its own, occluded by the scene's depth
		this.sunDisc = new Mesh(new SphereGeometry(1, 16, 8), new MeshBasicMaterial({ color: 0xffffff, fog: false }));
		this.sunDisc.frustumCulled = false;
		this.godRays = new GodRaysEffect(camera, this.sunDisc, {
			blendFunction: BlendFunction.SCREEN,
			resolutionScale: 0.5,
			kernelSize: KernelSize.VERY_SMALL,
			samples: 60,
			density: 0.96,
			decay: 0.95,
			weight: 0.45,
			exposure: 0.35,
			clampMax: 1,
		});
		this.godPass = new EffectPass(camera, this.godRays);
		this.godPass.enabled = false;
		this.composer.addPass(this.godPass); // after tone mapping: SCREEN needs 0..1 colours
		this.composer.addPass(new EffectPass(camera, this.grading, this.vignette, this.noise));
	}

	setDof(on: boolean, focusWorldDistance = 8) {
		this.dofPass.enabled = on;
		this.dof.cocMaterial.focusDistance = 0;
		(this.dof as unknown as { target: unknown }).target = null;
		this.dof.cocMaterial.worldFocusDistance = focusWorldDistance;
		// further out (photo mode on a ski area, showing a spot) a deeper sharp zone, not a miniature
		this.dof.cocMaterial.worldFocusRange = Math.max(6, focusWorldDistance * 0.6);
	}

	apply(p: Palette, speedFx: number) {
		const u = this.grading.uniforms;
		(u.get('uLift')!.value as Color).copy(p.lift);
		(u.get('uGain')!.value as Color).copy(p.gain);
		u.get('uSat')!.value = p.saturation;
		u.get('uContrast')!.value = p.contrast;
		u.get('uToe')!.value = p.toe;
		u.get('uSpeed')!.value = speedFx;
		this.bloom.intensity = R.bloom;
		this.setBloomPass();
		this.vignette.darkness = R.vignette;
		this.noise.blendMode.opacity.value = R.grain;
		this.renderer.toneMappingExposure = p.exposure * R.exposure;
	}

	/** exactly one of the two passes: both tone-map with renderer.toneMappingExposure */
	private setBloomPass() {
		this.bloomPass.enabled = R.bloom > 0;
		this.tonePass.enabled = !this.bloomPass.enabled;
	}

	/**
	 * amount 0..1 (0 switches the pass off). camPos: camera (render space); sunDir: unit vector
	 * toward the sun; color: the sun's colour. seen: SUN_DISC reaches into the picture; else there are no rays (they come
	 * from what is seen of it) and the pass would add nothing, for 1.6 ms. allowed: the quality has them at all (else they aren't compiled either).
	 */
	setGodRays(amount: number, camPos: Vector3, sunDir: Vector3, color: Color, seen = true, allowed = true) {
		this.godPass.enabled = (amount > 0.01 && seen) || (allowed && !this.godWarm);
		if (!this.godPass.enabled) return;
		this.sunDisc.position.copy(camPos).addScaledVector(sunDir, SUN_DISC.far);
		this.sunDisc.scale.setScalar(SUN_DISC.r);
		// not in the main scene, and the effect switches matrixAutoUpdate off while it renders it:
		// nothing else updates its matrix
		this.sunDisc.updateMatrixWorld(true);
		this.sunDisc.material.color.copy(color).multiplyScalar(0.55);
		this.godRays.blendMode.opacity.value = amount;
	}

	setSize(w: number, h: number) {
		this.composer.setSize(w, h);
	}

	render(dt: number) {
		if (this.enabled) {
			this.scenePass.needsDepthBlit = this.godPass.enabled || this.dofPass.enabled;
			this.composer.render(dt);
			this.godWarm ||= this.godPass.enabled;
		}
		else this.renderer.render(this.scene, this.camera);
	}
}

