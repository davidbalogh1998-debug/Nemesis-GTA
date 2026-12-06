/** statikus horgok: a FiveM-adapter (fivem/) a mag szolgáltatásait hívja, a mag nem importál FiveM-kódot */
export const FivemAssetHooks: {
  manifest?: () => Promise<any>; uniformCheck?: (charId: string, item: string) => Promise<any>;
  /** CORE 12.0 – Hungarian World: publikált világ (FiveM-leképezett elemek), élő reklámok, épülethasználat */
  world?: () => Promise<any>; worldAds?: () => Promise<any>; worldUse?: (u: any, characterPublicId: string, building: string, point: string) => Promise<any>;
} = {};
