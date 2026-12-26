import { createSurface } from "./surface";

const surface = createSurface();
self.postMessage(surface, { transfer: [surface.buffer] });
