import { HEGGENAASEN, type HillSpec, OBERSTDORF, SCHATTENBERG, type Site, VIKERSUND } from './Hill';

/** `id`: in the address (?hill=) and with every result on the server (public/api.php has the same list) */
export type HillId = 'oberstdorf' | 'vikersund';

/** the hills to choose from; the first one unless another was chosen */
export const HILLS: { id: HillId; spec: HillSpec; site: Site }[] = [
	{ id: 'oberstdorf', spec: OBERSTDORF, site: SCHATTENBERG },
	{ id: 'vikersund', spec: VIKERSUND, site: HEGGENAASEN },
];

/** the first of these names that is a hill */
export const pick = (...ids: (string | null)[]) => ids.map((id) => HILLS.find((h) => h.id === id)).find(Boolean) ?? HILLS[0]!;
