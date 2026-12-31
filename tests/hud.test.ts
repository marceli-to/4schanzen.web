import { expect, test } from 'vitest';
import { T, type Jump } from '../src/game/Jump';
import { hintFor } from '../src/ui/Hud';

const jump = (over: object) => ({ phase: 'air', landT: -1, popT: -1, tilt: 0, attack: T.best, advice: 0, sideAdvice: 0, landNow: () => false, ...over }) as unknown as Jump;

test('the hint names the key, on touch the gesture', () => {
	expect(hintFor(jump({ phase: 'bar' }), false, true)).toEqual({ key: 'Leertaste', text: 'Los' });
	expect(hintFor(jump({ phase: 'bar' }), true, true)).toEqual({ key: '', text: 'Rechts tippen: los' });
	expect(hintFor(jump({ advice: 1 }), false, true).key).toBe('↑');
	expect(hintFor(jump({ advice: -1 }), false, true).key).toBe('↓');
});

test('the side comes first when it is further off', () => {
	expect(hintFor(jump({ advice: 1, attack: T.best + 8, sideAdvice: -1, tilt: 20 }), false, true).key).toBe('←');
	expect(hintFor(jump({ advice: 1, attack: T.best + 20, sideAdvice: 1, tilt: -8 }), false, true).key).toBe('↑');
});

test('after the first jumps only the landing is said', () => {
	expect(hintFor(jump({ advice: 1 }), false, false).text).toBe('');
	expect(hintFor(jump({ landNow: () => true }), false, false)).toEqual({ key: 'Leertaste', text: 'Landen!' });
	expect(hintFor(jump({ landNow: () => true, landT: 0.1 }), false, true).text).toBe('');
});
