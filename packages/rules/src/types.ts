export type TerrType = 'land' | 'water' | 'moon';

export interface TerrDef {
  id: string;
  name: string;
  type: TerrType;
  /** Continent, ocean colony or lunar colony id (a key of MapData.groups). */
  group: string;
  cx: number;
  cy: number;
  adj: string[];
  /** Ocean colonies are drawn as circles of this radius. */
  r?: number;
  /** Lunar territories where forces arrive from (and launch to) Earth stations. */
  landing?: boolean;
}

export interface GroupDef { name: string; bonus: number; type: TerrType; members: string[] }

export interface MapData { W: number; H: number; terr: Record<string, TerrDef>; groups: Record<string, GroupDef> }

/** Bot strength: 1 Recruit, 2 Soldier, 3 Commander, 4 Warlord. */
export type BotLevel = 1 | 2 | 3 | 4;

/** The five Commanders. Each opens its own deck of Command cards. */
export type Cmd = 'land' | 'naval' | 'space' | 'nuclear' | 'diplomat';
export const CMDS: readonly Cmd[] = ['land', 'naval', 'space', 'nuclear', 'diplomat'];
export const CMD_NAME: Record<Cmd, string> = { land: 'Vanguard', naval: 'Tidecaller', space: 'Astral', nuclear: 'Warhead', diplomat: 'Envoy' };
export const CMD_ROLE: Record<Cmd, string> = {
  land: 'Rolls a d8 in land battles',
  naval: 'Lets you enter Water; rolls a d8 in water battles',
  space: 'Lets you reach the Moon; rolls a d8 in Moon battles',
  nuclear: 'Rolls a d8 in every battle',
  diplomat: 'Opens the Envoy deck of diplomacy cards',
};

/** When a card may be played. */
export type CardWhen = 'pre' | 'react' | 'end' | 'game';

export interface Card {
  /** Effect key (several cards share an effect, e.g. every "shadow" card adds 3 defenders). */
  k: string;
  name: string;
  cost: number;
  when: CardWhen;
  /** Terrain the card works in, if any. */
  ter: TerrType | null;
  deck: Cmd;
  /** Unique id within a game, so a hand can be addressed safely. */
  uid: number;
}

export const PLAYER_COLORS = ['#ff4d5e', '#3d9bff', '#2fe08a', '#ffc93c', '#b276ff'];
