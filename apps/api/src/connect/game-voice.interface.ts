/**
 * Platformfüggetlen interfész a JÁTÉKBELI közelségi hanghoz és rádióhoz – CSAK ELŐKÉSZÍTÉS.
 *
 * Nincs megvalósítva, és nem hivatkozik semmilyen (nem létező) GTA VI API-ra. A cél: ha később lesz hivatalos játékszerver-integráció,
 * a játékszerver a Game Bridge-en keresztül ezeket az eseményeket küldi, a NEMESIS pedig a LiveKit-szobák jogosultságait / hangerőit állítja.
 * Az IC hangazonosító mindig a KARAKTER („c:NB-12345”), soha nem a felhasználói fiók.
 */
export interface GamePosition { x: number; y: number; z?: number; interior?: string | null }
export interface ProximityUpdate { characterId: string; position: GamePosition; at: string }
export interface RadioState { characterId: string; frequency: string; transmitting: boolean; encryptedFor?: string | null }

export interface GameVoiceProvider {
  /** Egy karakter belép a közelségi hangtérbe (pl. bejelentkezés a játékba). */
  joinProximity(characterId: string, region: string): Promise<{ token: string; url: string }>;
  /** Pozíciófrissítés – a szerveroldali logika számolja a hallótávolságot / hangerőt. */
  updatePosition(u: ProximityUpdate): Promise<void>;
  /** Rádiófrekvencia-váltás; frakciócsatorna csak jogosultsággal (pl. rendőrségi titkosított frekvencia). */
  setRadio(s: RadioState): Promise<void>;
  leave(characterId: string): Promise<void>;
}

/** Fenntartott Game Bridge eseménytípusok (a jelenlegi bridge NEM fogadja el őket – nincs megvalósítás). */
export const RESERVED_GAME_VOICE_EVENTS = ['VOICE_PROXIMITY_JOIN', 'VOICE_POSITION', 'RADIO_SET', 'VOICE_LEAVE'] as const;
