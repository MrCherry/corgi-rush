import { Texture, TextureLoader } from "three";

const images = new Map<string, Promise<Texture>>();
let batch: Promise<void>[] | undefined;

function requestImage(url: string) {
  const cached = images.get(url);
  if (cached) return cached;

  const image = new TextureLoader().loadAsync(url);
  images.set(url, image);
  return image;
}

export class SceneTextures extends TextureLoader {
  override load(
    file: string,
    onLoad?: (texture: Texture) => void,
    _onProgress?: (event: ProgressEvent) => void,
    onError?: (error: unknown) => void,
  ) {
    const url = this.path + file;
    const texture = new Texture();
    texture.name = file;
    const ready = requestImage(url).then(
      (original) => {
        texture.source = original.source;
        texture.needsUpdate = true;
        onLoad?.(texture);
      },
      (error) => {
        images.delete(url);
        if (onError) onError(error);
        else console.warn("Missing texture", url, error);
      },
    );
    batch?.push(ready);
    return texture;
  }
}

export async function loadSceneTextures<T>(build: () => T) {
  const previous = batch;
  const textures: Promise<void>[] = [];
  let scene: T;
  try {
    batch = textures;
    scene = build();
  } finally {
    batch = previous;
  }
  const [ready] = await Promise.all([scene, ...textures] as const);
  return ready;
}
