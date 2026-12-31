export interface LoopState {
	accumulator: number;
}

/** a long frame (tab in the background) is cut to this, or the simulation spirals */
const MAX_FRAME_TIME = 0.25;

/** fixed time step: how many steps to run this frame, and how far between two steps the picture is */
export function advanceLoop(state: LoopState, frameTime: number, dt: number) {
	state.accumulator += Math.min(Math.max(frameTime, 0), MAX_FRAME_TIME);
	let steps = 0;
	while (state.accumulator >= dt - 1e-9) {
		state.accumulator -= dt;
		steps++;
	}
	state.accumulator = Math.max(0, state.accumulator);
	return { steps, alpha: state.accumulator / dt };
}
