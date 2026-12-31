import {
	BackSide,
	Color,
	DirectionalLight,
	HemisphereLight,
	Mesh,
	ShaderMaterial,
	SphereGeometry,
	Vector3,
	type Scene,
} from 'three';
import { atmo, FAR_HAZE, NOISE_GLSL } from './Atmosphere';
import { timePalette, type Palette } from './Grading';
import { cloudTexture, CUMULUS_GLSL, SEA_GLSL } from './Clouds';
import { render as R } from '../config';

/**
 * Stylised gradient sky dome (zenith/horizon, sun disc + halo, soft cloud bands, stars at
 * night), the sun (directional light with a shadow box that follows the player) and the
 * hemisphere light. Everything is driven by the blended palette.
 */

/** the light on level snow: the sun's (or the moon's) plus the sky's ambient */
function snowLight(p: Readonly<Palette>, out: Color) {
	const el = (p.sunElevation * Math.PI) / 180;
	out.copy(p.sun).multiplyScalar(p.sunIntensity * Math.max(0, Math.sin(el)));
	return out.add(tmpColor.copy(p.skyAmbient).multiplyScalar(p.ambient));
}
const tmpColor = new Color();
const particleLight = new Color();
const lum = (c: Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
/** golden hour's: that and brighter, the particles stay white */
let particleLightRef = 0;
/** never darker than this share (they'd vanish against the night sky) */
const PARTICLE_LIGHT_MIN = 0.3;

/** a ski area's cumulus over the sky, in the sun's colour on its side, the sky's below */
const CLOUDS_FRAG = /* glsl */ `{
						vec3 lit = mix(uSunCol, vec3(1.0), 0.45) * 1.55;
						vec3 shade = mix(uHorizon, vec3(dot(uHorizon, vec3(0.3333))), 0.45) * 0.82;
						vec4 cu = cumulus(d, uCamPos + uOrigin, uSunDir, lit, shade, mix(horizon, vec3(1.0), 0.35));
						col = col * (1.0 - cu.a) + cu.rgb;
					}`;

/** the sea of fog to the horizon, past the last mountains (their haze: AreaBackdrop's shortened distance), and all round
 *  from inside it */
const SEA_FRAG = /* glsl */ `if (uSea > 0.0) {
						float at;
						vec4 sea = seaAt(uCamPos + uOrigin + d * 40000.0, at);
						float L = at * 40000.0;
						float e = min(L, ${FAR_HAZE.from.toFixed(1)}) + max(L - ${FAR_HAZE.from.toFixed(1)}, 0.0) * ${FAR_HAZE.share.toFixed(3)};
						col = mix(col, mix(sea.rgb, fogC, 1.0 - exp(-uFogDensity * e)), sea.a);
					}`;

export class Sky {
	readonly sun = new DirectionalLight(0xffffff, 2.5);
	readonly hemi = new HemisphereLight(0xaabbdd, 0x776688, 1);
	readonly dome: Mesh;
	readonly uniforms = {
		uZenith: { value: new Color() },
		uHorizon: { value: new Color() },
		uSunCol: { value: new Color() },
		uStars: { value: 0 },
		uCloud: { value: 0.35 },
		...atmo,
	};
	readonly sunDir = new Vector3(0, 0.3, -1).normalize();
	weatherFog = 1; // multiplier set by weather

	constructor(scene: Scene) {
		atmo.uCloudTex.value ??= cloudTexture();
		const mat = new ShaderMaterial({
			side: BackSide,
			depthWrite: false,
			fog: false,
			uniforms: this.uniforms,
			vertexShader: /* glsl */ `
				varying vec3 vDir;
				void main() {
					vDir = normalize(position);
					vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
					gl_Position = p.xyww; // on the far plane
				}`,
			fragmentShader: /* glsl */ `
				varying vec3 vDir;
				uniform vec3 uZenith;
				uniform vec3 uHorizon;
				uniform vec3 uSunCol;
				uniform float uStars;
				uniform float uCloud;
				uniform vec3 uSunDir;
				uniform vec3 uFogColor;
				uniform vec3 uSunFogColor;
				uniform float uTime;
				${NOISE_GLSL}
				uniform vec3 uCamPos;
				uniform vec3 uOrigin;
				uniform float uFogDensity;
				${CUMULUS_GLSL}
				${SEA_GLSL}
				void main() {
					vec3 d = normalize(vDir);
					float h = d.y;
					float s = max(dot(d, uSunDir), 0.0);
					// gradient: horizon band widens toward the sun
					float g = pow(clamp(h, 0.0, 1.0), 0.45);
					vec3 horizon = mix(uHorizon, uSunFogColor, pow(s, 3.0) * 0.6);
					vec3 col = mix(horizon, uZenith, g);
					// below the horizon: the fog colour (terrain fades into it)
					vec3 fogC = mix(uFogColor, uSunFogColor, pow(s, 6.0) * 0.85);
					col = mix(col, fogC, smoothstep(0.06, -0.04, h));
					// haze band right at the horizon
					col = mix(col, fogC, exp(-abs(h) * 22.0) * 0.6);
					// soft cloud bands
					if (h > 0.0) {
						vec2 cp = d.xz / (h + 0.12) * 1.6 + vec2(uTime * 0.004, 0.0);
						float cl = smoothstep(0.5, 0.85, fbm2(cp * 0.9)) * smoothstep(0.0, 0.18, h) * (1.0 - smoothstep(0.35, 0.8, h));
						vec3 cloudCol = mix(uHorizon * 1.05, uSunFogColor * 1.1, pow(s, 2.0));
						col = mix(col, cloudCol, cl * uCloud * (1.0 - smoothstep(0.0, 0.1, uCloudCover)));
					}
					${CLOUDS_FRAG}
					// sun disc + halo
					float disc = smoothstep(0.99965, 0.99985, s);
					col += uSunCol * (disc * 6.0 + pow(s, 64.0) * 0.6 + pow(s, 8.0) * 0.18);
					// stars
					if (uStars > 0.0 && h > 0.0) {
						vec2 sp = d.xz / (h + 0.3) * 160.0;
						float st = step(0.996, hash12(floor(sp)));
						float tw = 0.6 + 0.4 * sin(uTime * 3.0 + hash12(floor(sp) + 7.0) * 40.0);
						col += vec3(0.9, 0.95, 1.0) * st * tw * uStars * smoothstep(0.05, 0.4, h);
					}
					${SEA_FRAG}
					gl_FragColor = vec4(col, 1.0);
				}`,
		});
		this.dome = new Mesh(new SphereGeometry(2000, 32, 16), mat);
		this.dome.frustumCulled = false;
		// it costs more than the ground (the cumulus): drawn last, only where it shows (it lies on the far plane)
		this.dome.renderOrder = 100;
		scene.add(this.dome);

		const s = this.sun;
		s.castShadow = R.shadows;
		s.shadow.mapSize.set(R.shadowSize, R.shadowSize);
		const r = R.shadowRange;
		s.shadow.camera.left = -r;
		s.shadow.camera.right = r;
		s.shadow.camera.top = r;
		s.shadow.camera.bottom = -r;
		s.shadow.camera.near = 1;
		s.shadow.camera.far = 600;
		s.shadow.bias = -0.0004;
		s.shadow.normalBias = 0.6;
		scene.add(s);
		scene.add(s.target);
		scene.add(this.hemi);
	}

	apply(p: Palette) {
		const el = (p.sunElevation * Math.PI) / 180;
		const az = (p.sunAzimuth * Math.PI) / 180;
		this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
		this.uniforms.uZenith.value.copy(p.zenith);
		this.uniforms.uHorizon.value.copy(p.horizon);
		this.uniforms.uSunCol.value.copy(p.sun);
		this.uniforms.uStars.value = p.stars;
		atmo.uCloudCover.value = p.clouds;
		atmo.uCloudShade.value = p.cloudShade;
		atmo.uFogColor.value.copy(p.fog);
		atmo.uSunFogColor.value.copy(p.sunGlow);
		atmo.uSunDir.value.copy(this.sunDir);
		atmo.uFogDensity.value = p.fogDensity * this.weatherFog * (R.fogDensity / 0.0018);
		atmo.uHeightFog.value = p.heightFog * this.weatherFog * (R.heightFog / 0.012);
		atmo.uHeightFalloff.value = R.heightFogFalloff;
		// the sea of fog is lit as snow is: level, and turned to the sun a little; its shade has the sky's light and some of the sun's
		const day = p.sunIntensity * Math.max(0, Math.sin(el));
		atmo.uSeaShade.value.copy(p.skyAmbient).multiplyScalar(p.ambient / Math.PI).add(tmpColor.copy(p.sun).multiplyScalar((day * 0.3) / Math.PI));
		atmo.uSeaLit.value.copy(p.skyAmbient).multiplyScalar(p.ambient / Math.PI).add(tmpColor.copy(p.sun).multiplyScalar((day + p.sunIntensity * 0.12) / Math.PI));
		this.sun.color.copy(p.sun);
		this.sun.intensity = p.sunIntensity;
		this.hemi.color.copy(p.skyAmbient);
		this.hemi.groundColor.copy(p.groundAmbient);
		this.hemi.intensity = p.ambient;
		// the particles' light: sun / moon on level snow plus the sky's ambient, as a share of golden
		// hour's (that and brighter: white, as before); below it dimmer, in the light's own tint
		particleLightRef ||= lum(snowLight(timePalette('golden'), particleLight));
		const L = snowLight(p, particleLight);
		const f = Math.min(1, lum(L) / particleLightRef);
		const tint = tmpColor.copy(L).multiplyScalar(1 / Math.max(L.r, L.g, L.b, 1e-6));
		atmo.uParticleLight.value.setRGB(1, 1, 1).lerp(tint, 1 - f).multiplyScalar(Math.max(f, PARTICLE_LIGHT_MIN));
	}

	/** follow the player (render-space position) */
	follow(camPos: Vector3, player: Vector3) {
		this.dome.position.copy(camPos);
		// shadow box centred a bit ahead of the player, snapped to texels to avoid swimming
		const r = R.shadowRange;
		const texel = (2 * r) / R.shadowSize;
		const cx = Math.round(player.x / texel) * texel;
		const cy = Math.round(player.y / texel) * texel;
		const cz = Math.round((player.z - r * 0.25) / texel) * texel;
		this.sun.target.position.set(cx, cy, cz);
		this.sun.position.set(cx + this.sunDir.x * 250, cy + this.sunDir.y * 250, cz + this.sunDir.z * 250);
	}
}
