/** statikus horgok: a FiveM-adapter (fivem/) a mag szolgáltatásait hívja, a mag nem importál FiveM-kódot */
export const FivemAssetHooks: { manifest?: () => Promise<any>; uniformCheck?: (charId: string, item: string) => Promise<any> } = {};
