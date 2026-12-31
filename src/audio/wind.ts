/** the wind, as filtered noise: how fast it is, heard */
export class Wind {
	private ctx: AudioContext | null = null;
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
		const src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
		this.filter = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 300, Q: 0.6 });
		this.gain = new GainNode(ctx, { gain: 0 });
		src.connect(this.filter).connect(this.gain).connect(ctx.destination);
		src.start();
	}

	update(speed: number, air: boolean) {
		if (!this.ctx) return;
		const now = this.ctx.currentTime;
		this.gain.gain.setTargetAtTime(this.muted ? 0 : Math.min(1, speed / 28) ** 1.6 * (air ? 0.9 : 0.55), now, 0.12);
		this.filter.frequency.setTargetAtTime(220 + speed * 26 + (air ? 250 : 0), now, 0.15);
	}
}
