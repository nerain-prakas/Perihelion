import { RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';

// Color and scalar relief use separate sampling spaces. https://threejsresources.com/guides/color-management
export function loadSlateMaps(repeat: number) {
  const loader = new TextureLoader();
  const map = loader.load('/veined-slate.webp');
  const bumpMap = loader.load('/slate-relief.webp');
  map.colorSpace = SRGBColorSpace;
  for (const texture of [map, bumpMap]) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(repeat, repeat);
    texture.anisotropy = 4;
  }
  return { map, bumpMap };
}
