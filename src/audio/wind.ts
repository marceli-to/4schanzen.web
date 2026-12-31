/** the wind, as filtered noise: how fast it is, heard; and the thud of a body on the snow */
export class Wind {
	private ctx: AudioContext | null = null;
	private noise!: AudioBuffer;
	private gain!: GainNode;
	private filter!: BiquadFilterNode;
	muted = false;

	/** browsers only allow sound after a key or a tap */
	start() {
		if (this.ctx) return;
		const ctx = (this.ctx = new AudioContext());
		const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0, last = 0; i < data.length; i++) data[i] = last = last * 0.97 + (Math.random() * 2 - 1) * 0.12;
		this.noise = buffer;
		const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
		this.filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 300, Q: 0.6 });
		this.gain = new GainNode(ctx, { gain: 0 });
		src.connect(this.filter).connect(this.gain).connect(ctx.destination);
		src.start();
	}

	/** `hard`: 0..1 */
	thud(hard: number) {
		const { ctx } = this;
		if (!ctx || this.muted) return;
		const now = ctx.currentTime;
		/** a sound that dies away in `t` s */
		const fade = (volume: number, t: number) => {
			const gain = new GainNode(ctx, { gain: 0 });
			gain.gain.setValueAtTime(volume, now);
			gain.gain.exponentialRampToValueAtTime(0.001, now + t);
			gain.connect(ctx.destination);
			return gain;
		};
		// the body: a deep note that drops; harder is deeper and longer
		const body = new OscillatorNode(ctx, { frequency: 130 - 30 * hard });
		body.frequency.exponentialRampToValueAtTime(42, now + 0.16);
		body.connect(fade(0.75 * hard, 0.16 + 0.16 * hard));
		body.start(now);
		body.stop(now + 0.4);
		// the snow it throws up: dull noise
		const snow = new AudioBufferSourceNode(ctx, { buffer: this.noise });
		snow.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 500 + 900 * hard })).connect(fade(0.8 * hard, 0.2 + 0.25 * hard));
		snow.start(now, Math.random() * 2, 0.5);
	}

	/** `gust`: 0..1, one is coming or here */
	update(speed: number, air: boolean, gust: number) {
		if (!this.ctx) return;
		const now = this.ctx.currentTime;
		this.gain.gain.setTargetAtTime(this.muted ? 0 : Math.min(1, speed / 28) ** 1.6 * (air ? 0.7 : 0.55) + 0.45 * gust, now, 0.12);
		this.filter.frequency.setTargetAtTime(220 + speed * 26 + (air ? 200 : 0) + gust * 420, now, 0.15);
	}
}
