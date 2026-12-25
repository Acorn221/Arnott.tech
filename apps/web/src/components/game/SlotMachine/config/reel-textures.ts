import { createLogger } from "@arnott/logger";
import * as THREE from "three";

import {
  ALL_TECHNOLOGIES,
  BACKEND_TECHNOLOGIES,
  DATABASE_TECHNOLOGIES,
  FRONTEND_TECHNOLOGIES,
  type ReelCategory,
  type Technology,
} from "./technologies";

const log = createLogger("ui:reel-textures");

// ============================================================================
// Types
// ============================================================================

export interface FaceMaterial {
  material: THREE.MeshStandardMaterial;
  texture: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  currentTech: Technology;
}

export interface ReelTextureManager {
  faces: FaceMaterial[];
  currentTechs: Technology[];
  allTechs: Technology[];
  loadedImages: Map<string, HTMLImageElement>;
}

export interface ReelState {
  /** Currently displayed technologies (8 faces) */
  displayedTechs: Technology[];
  /** Current rotation angle in radians */
  angle: number;
  /** The final selected technology (after spin stops) */
  selectedTech: Technology | null;
}

// ============================================================================
// Constants
// ============================================================================

const TEXTURE_SIZE = 512;
const FACES_PER_REEL = 8;

// ============================================================================
// Texture Pool (Pre-generated textures for performance)
// ============================================================================

interface PrerenderedTexture {
  texture: THREE.CanvasTexture;
}

const texturePool = new Map<string, PrerenderedTexture>();
let texturePoolInitialized = false;
let texturePoolInitializing = false;

// Shared loaded images for texture generation
let sharedLoadedImages: Map<string, HTMLImageElement> | null = null;

/** Pre-generate all face textures at startup */
export const initializeTexturePool = async (): Promise<void> => {
  if (texturePoolInitialized || texturePoolInitializing) return;
  texturePoolInitializing = true;

  const startTime = performance.now();

  // Load all images first
  sharedLoadedImages = await preloadImages(ALL_TECHNOLOGIES);

  for (const tech of ALL_TECHNOLOGIES) {
    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_SIZE;
    canvas.height = TEXTURE_SIZE;
    drawFaceTexture(canvas.getContext("2d")!, tech, sharedLoadedImages);
    texturePool.set(tech.id, { texture: createFaceTexture(canvas) });
  }

  texturePoolInitialized = true;
  texturePoolInitializing = false;

  const elapsed = performance.now() - startTime;
  log.info("Texture pool initialized", {
    count: ALL_TECHNOLOGIES.length,
    timeMs: elapsed.toFixed(1),
  });
};

/** Get pre-rendered texture for a technology */
const getPrerenderedTexture = (tech: Technology) => texturePool.get(tech.id);

// ============================================================================
// Texture Creation
// ============================================================================

/** Preload all images for a set of technologies */
const preloadImages = async (
  techs: Technology[],
): Promise<Map<string, HTMLImageElement>> => {
  const loadedImages = new Map<string, HTMLImageElement>();

  await Promise.all(
    techs.map(
      (tech) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.src = tech.icon;
          img.onload = () => {
            loadedImages.set(tech.id, img);
            resolve();
          };
          img.onerror = () => {
            log.warn("Failed to load tech icon", { techName: tech.name, icon: tech.icon });
            resolve();
          };
        }),
    ),
  );

  return loadedImages;
};

const ICON_SIZE = 512;

/** Cuts off the empty space around a logo, and darkens white ones so they show on the paper */
const prepareIcon = (img: HTMLImageElement) => {
  const canvas = document.createElement("canvas");
  const [width, height] = [img.naturalWidth || 1, img.naturalHeight || 1];
  const scale = ICON_SIZE / Math.max(width, height);
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let [left, top, right, bottom] = [canvas.width, canvas.height, 0, 0];
  let [light, total] = [0, 0];
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 16) continue;
    const x = (i / 4) % canvas.width;
    const y = Math.floor(i / 4 / canvas.width);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
    light += (Math.min(data[i], data[i + 1], data[i + 2]) * alpha) / 255;
    total += alpha;
  }
  if (!total) return null;

  if (light / total > 0.85) {
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#333333";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return { canvas, left, top, width: right - left, height: bottom - top };
};

/** Size of a face in the model, in hundredths of a millimetre */
const FACE = { width: 762, height: 486 };

/** Draw a single technology on a face canvas */
const drawFaceTexture = (
  ctx: CanvasRenderingContext2D,
  tech: Technology,
  loadedImages: Map<string, HTMLImageElement>,
) => {
  ctx.save();
  ctx.scale(TEXTURE_SIZE / FACE.width, TEXTURE_SIZE / FACE.height);
  ctx.fillStyle = "#fffaf0";
  ctx.fillRect(0, 0, FACE.width, FACE.height);

  const img = loadedImages.get(tech.id);
  const icon = img && prepareIcon(img);
  if (icon) {
    const scale = Math.min(620 / icon.width, 345 / icon.height);
    const [width, height] = [icon.width * scale, icon.height * scale];
    ctx.drawImage(
      icon.canvas,
      icon.left,
      icon.top,
      icon.width,
      icon.height,
      (FACE.width - width) / 2,
      186 - height / 2,
      width,
      height,
    );
  }

  ctx.fillStyle = "#14100d";
  ctx.font = "bold 92px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(tech.shortName, FACE.width / 2, 425, FACE.width - 40);
  ctx.restore();
};

const createFaceTexture = (canvas: HTMLCanvasElement) => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
};

/** Create a single face material */
const createFaceMaterial = (
  tech: Technology,
  loadedImages: Map<string, HTMLImageElement>,
): FaceMaterial => {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const context = canvas.getContext("2d")!;

  // Draw the tech icon
  drawFaceTexture(context, tech, loadedImages);

  // Create texture
  const texture = createFaceTexture(canvas);

  // Use pre-rendered texture if available
  const prerendered = getPrerenderedTexture(tech);

  // Create material
  const material = new THREE.MeshStandardMaterial({
    map: prerendered?.texture ?? texture,
    roughness: 1,
    envMapIntensity: 0.25,
  });

  return {
    material,
    texture,
    canvas,
    context,
    currentTech: tech,
  };
};

/**
 * Pick technologies ensuring unique icons.
 */
const pickUniqueIconTechs = (
  techs: Technology[],
  count: number,
): Technology[] => {
  const byIcon = new Map<string, Technology[]>();
  for (const tech of techs) {
    const existing = byIcon.get(tech.icon) || [];
    existing.push(tech);
    byIcon.set(tech.icon, existing);
  }

  const candidates: Technology[] = [];
  for (const group of byIcon.values()) {
    if (group.length === 1) {
      candidates.push(group[0]);
    } else {
      const tsVariant = group.find((t) => t.id.endsWith("-ts"));
      const jsVariant = group.find((t) => t.id.endsWith("-js"));

      if (tsVariant && jsVariant) {
        candidates.push(Math.random() < 0.7 ? tsVariant : jsVariant);
      } else {
        candidates.push(group[Math.floor(Math.random() * group.length)]);
      }
    }
  }

  const shuffled = [...candidates].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
};

/** Create a reel texture manager for a category */
export const createReelTextureManager = async (
  category: ReelCategory,
): Promise<ReelTextureManager> => {
  let allTechs: Technology[];
  switch (category) {
    case "backend":
      allTechs = [...BACKEND_TECHNOLOGIES];
      break;
    case "frontend":
      allTechs = [...FRONTEND_TECHNOLOGIES];
      break;
    case "database":
      allTechs = [...DATABASE_TECHNOLOGIES];
      break;
    default:
      throw new Error(`Unknown category: ${category as string}`);
  }

  const currentTechs = pickUniqueIconTechs(allTechs, FACES_PER_REEL);
  const loadedImages = await preloadImages(allTechs);

  const faces = currentTechs.map((tech) => createFaceMaterial(tech, loadedImages));

  return {
    faces,
    currentTechs,
    allTechs,
    loadedImages,
  };
};

/** Update a single face on the reel */
export const updateReelFace = (
  manager: ReelTextureManager,
  faceIndex: number,
  tech: Technology,
) => {
  const face = manager.faces[faceIndex];
  if (!face) return;

  // Use pre-rendered texture if available (swap reference - no canvas ops)
  const prerendered = getPrerenderedTexture(tech);
  if (prerendered) {
    face.material.map = prerendered.texture;
    face.material.needsUpdate = true;
    face.currentTech = tech;
    manager.currentTechs[faceIndex] = tech;
  } else {
    // Fallback: draw texture (happens before pool is initialized)
    drawFaceTexture(face.context, tech, manager.loadedImages);
    face.currentTech = tech;
    face.texture.needsUpdate = true;
    manager.currentTechs[faceIndex] = tech;
  }
};

/** Get a random tech that's not currently displayed and has a unique icon */
export const getRandomUnusedTech = (
  manager: ReelTextureManager,
): Technology => {
  const usedIds = new Set(manager.currentTechs.map((t) => t.id));
  const usedIcons = new Set(manager.currentTechs.map((t) => t.icon));

  const unused = manager.allTechs.filter(
    (t) => !usedIds.has(t.id) && !usedIcons.has(t.icon),
  );

  if (unused.length === 0) {
    const fallback = manager.allTechs.filter((t) => !usedIds.has(t.id));
    if (fallback.length > 0) {
      return fallback[Math.floor(Math.random() * fallback.length)];
    }
    return manager.allTechs[
      Math.floor(Math.random() * manager.allTechs.length)
    ];
  }

  return unused[Math.floor(Math.random() * unused.length)];
};

/** Shuffle all faces with new random techs (unique icons) */
export const shuffleReel = (manager: ReelTextureManager) => {
  const newTechs = pickUniqueIconTechs(manager.allTechs, FACES_PER_REEL);

  newTechs.forEach((tech, i) => {
    updateReelFace(manager, i, tech);
  });
};

/**
 * Detect which face is at front by checking world Z positions.
 */
export const detectFrontFaceByPosition = (
  faceObjects: Map<number, THREE.Object3D>,
): number => {
  let maxZ = -Infinity;
  let frontFaceIndex = 0;

  faceObjects.forEach((obj, faceIndex) => {
    obj.updateMatrixWorld(true);

    const bbox = new THREE.Box3().setFromObject(obj);
    const center = new THREE.Vector3();
    bbox.getCenter(center);

    if (center.z > maxZ) {
      maxZ = center.z;
      frontFaceIndex = faceIndex;
    }
  });

  return frontFaceIndex;
};

/**
 * Calculate which face is currently at the front based on rotation angle.
 */
const getFrontFaceIndex = (angle: number): number => {
  const radiansPerFace = (Math.PI * 2) / FACES_PER_REEL;
  const normalizedAngle =
    ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const rawIndex = Math.round(normalizedAngle / radiansPerFace);
  const calculatedIndex = (FACES_PER_REEL - rawIndex) % FACES_PER_REEL;
  return calculatedIndex;
};

/** Get the faces that are hidden (safe to swap) based on current angle */
export const getHiddenFaces = (angle: number): number[] => {
  const frontFace = getFrontFaceIndex(angle);
  const hidden: number[] = [];

  for (let offset = 3; offset <= 5; offset++) {
    hidden.push((frontFace + offset) % FACES_PER_REEL);
  }

  return hidden;
};
