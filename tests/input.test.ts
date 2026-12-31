import { expect, test } from 'vitest';
import { arrows } from '../src/input';

test('each arrow of the pad does what its key does', () => {
	expect(arrows(0, -48)).toEqual({ lean: 1, steer: 0 });
	expect(arrows(0, 48)).toEqual({ lean: -1, steer: 0 });
	expect(arrows(-48, 0)).toEqual({ lean: 0, steer: -1 });
	expect(arrows(48, 0)).toEqual({ lean: 0, steer: 1 });
	expect(arrows(4, -6)).toEqual({ lean: 0, steer: 0 });
});

test('anywhere on an arrow presses only that one, between two presses both', () => {
	// the arrow's edge
	expect(arrows(22, -48)).toEqual({ lean: 1, steer: 0 });
	expect(arrows(-48, 22)).toEqual({ lean: 0, steer: -1 });
	expect(arrows(40, -40)).toEqual({ lean: 1, steer: 1 });
	expect(arrows(-40, 40)).toEqual({ lean: -1, steer: -1 });
});
