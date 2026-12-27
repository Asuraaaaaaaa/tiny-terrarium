export type NatureSpriteKey =
  | 'tree_oak'
  | 'tree_sakura'
  | 'tree_maple'
  | 'tree_pine'
  | 'tree_snow_pine'
  | 'bush_berry';

const SPRITE_PATHS: Record<NatureSpriteKey, string> = {
  tree_oak: './sprites/tree_oak.png',
  tree_sakura: './sprites/tree_sakura.png',
  tree_maple: './sprites/tree_maple.png',
  tree_pine: './sprites/tree_pine.png',
  tree_snow_pine: './sprites/tree_snow_pine.png',
  bush_berry: './sprites/bush_berry.png',
};

class SpriteAtlas {
  private images = new Map<NatureSpriteKey, HTMLImageElement>();
  private loaded = new Set<NatureSpriteKey>();
  private initialized = false;

  public ensureLoaded(): void {
    if (this.initialized || typeof Image === 'undefined') return;
    this.initialized = true;

    (Object.keys(SPRITE_PATHS) as NatureSpriteKey[]).forEach((key) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (img.naturalWidth > 0) {
          this.loaded.add(key);
        }
      };
      img.src = SPRITE_PATHS[key];
      this.images.set(key, img);
    });
  }

  public get(key: NatureSpriteKey): HTMLImageElement | null {
    this.ensureLoaded();
    if (!this.loaded.has(key)) return null;
    return this.images.get(key) ?? null;
  }
}

export const spriteAtlas = new SpriteAtlas();
