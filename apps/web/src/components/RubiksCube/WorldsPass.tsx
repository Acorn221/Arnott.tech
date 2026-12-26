import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo } from "react";
import {
  type Group,
  HalfFloatType,
  type InstancedMesh,
  MathUtils,
  type Object3D,
  type PerspectiveCamera,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
} from "three";

import type { PiecePose } from "./piece-pose";

const isTouch = window.matchMedia("(pointer: coarse)").matches;
/** Drawn this many times larger than shown, as it's the only thing smoothing what's inside them */
const DETAIL = isTouch ? Math.min(window.devicePixelRatio, 2.5) : Math.max(window.devicePixelRatio, 2);
/** Most pixels of the cube to work out each frame, on anything that can keep up */
const MAX_PIXELS = isTouch ? 700_000 : 1_600_000;
/** How much of the page the cube covers, and how far it reaches, in pieces */
const COVERS = 14.5;
const REACHES = 2.9;
/** Drawn with fewer pixels while frames take longer than this */
const SLOW_FRAME_SECONDS = 1 / 45;
const FRAMES_TO_JUDGE = 30;
const MIN_SHARE = 0.2;

const FRAGMENT = `
  uniform sampler2D picture;
  /** Which part of the screen it's of: its corner, then its size */
  uniform vec4 area;
  uniform vec2 texel;
  uniform float reveal;

  void main() {
    vec2 uv = (gl_FragCoord.xy - area.xy) / area.zw;
    vec4 color = texture2D(picture, uv);
    // The picture's own edges are rougher than the window's, so fill in from beside them
    if (color.a < 0.6 && reveal > 0.7) {
      color += texture2D(picture, uv + vec2(texel.x, 0.0)) + texture2D(picture, uv - vec2(texel.x, 0.0))
        + texture2D(picture, uv + vec2(0.0, texel.y)) + texture2D(picture, uv - vec2(0.0, texel.y));
    }
    if (color.a < 0.004) discard;
    gl_FragColor = vec4(color.rgb / color.a, reveal > 0.7 ? 1.0 : color.a);
    #include <colorspace_fragment>
  }`;

const isWindow = (object: Object3D): object is InstancedMesh =>
  "isInstancedMesh" in object;

interface WorldsPassProps {
  windows: RefObject<Group | null>;
  pose: PiecePose;
}

/**
 * Draws everything. The worlds are far more work per pixel than anything else, so
 * they're drawn first at whatever detail this can manage, then shown through the windows.
 */
export const WorldsPass = ({ windows, pose }: WorldsPassProps) => {
  const invalidate = useThree((state) => state.invalidate);

  const pass = useMemo(
    () => ({
      target: new WebGLRenderTarget(1, 1, { type: HalfFloatType }),
      materials: new Map<InstancedMesh, ShaderMaterial>(),
      area: new Vector4(),
      texel: new Vector2(),
      share: 1,
      frames: 0,
      seconds: 0,
    }),
    [],
  );

  useEffect(() => {
    invalidate();
    return () => {
      pass.target.dispose();
      for (const material of pass.materials.values()) material.dispose();
      pass.materials.clear();
    };
  }, [pass, invalidate]);

  const judgePace = (delta: number) => {
    // One long pause says nothing about how fast it draws
    if (delta > 0.1) return;
    pass.frames++;
    pass.seconds += delta;
    if (pass.frames < FRAMES_TO_JUDGE) return;
    if (pass.seconds / pass.frames > SLOW_FRAME_SECONDS) {
      pass.share = Math.max(pass.share * 0.65, MIN_SHARE);
    }
    pass.frames = 0;
    pass.seconds = 0;
  };

  const getMaterial = (mesh: InstancedMesh) => {
    const existing = pass.materials.get(mesh);
    if (existing) return existing;
    const original = mesh.material as ShaderMaterial;
    const material = new ShaderMaterial({
      uniforms: {
        ...original.uniforms,
        picture: { value: pass.target.texture },
        area: { value: pass.area },
        texel: { value: pass.texel },
      },
      vertexShader: original.vertexShader,
      fragmentShader: FRAGMENT,
      transparent: true,
    });
    pass.materials.set(mesh, material);
    return material;
  };

  useFrame(({ gl, scene, camera: anyCamera, size: page }, delta) => {
    const camera = anyCamera as PerspectiveCamera;
    const group = windows.current;
    if (!group?.visible) {
      gl.render(scene, camera);
      // Another chance, as it might have been busy with something else
      pass.share = 1;
      pass.frames = 0;
      pass.seconds = 0;
      return;
    }
    judgePace(delta);

    // Only the part of the page the cube's on
    const { x, y, size } = pose.spot;
    const fit = (at: number, end: number) => MathUtils.clamp(Math.round(at), 0, end);
    const left = fit(x - size * REACHES, page.width - 1);
    const top = fit(y - size * REACHES, page.height - 1);
    const width = Math.max(fit(x + size * REACHES, page.width) - left, 1);
    const height = Math.max(fit(y + size * REACHES, page.height) - top, 1);
    const affordable = Math.sqrt(MAX_PIXELS / (COVERS * size ** 2));
    const detail = Math.min(DETAIL, affordable) * Math.sqrt(pass.share);
    pass.target.setSize(Math.ceil(width * detail), Math.ceil(height * detail));
    pass.texel.set(1 / pass.target.width, 1 / pass.target.height);
    const ratio = gl.getPixelRatio();
    pass.area.set(left, page.height - top - height, width, height).multiplyScalar(ratio);
    const view = { offsetX: camera.view?.offsetX ?? 0, offsetY: camera.view?.offsetY ?? 0 };

    const meshes = group.children.filter(isWindow);
    const kept = new Set<Object3D>(meshes);
    for (let object: Object3D | null = group; object; object = object.parent) kept.add(object);
    const hidden = [...kept]
      .flatMap(({ children }) => children)
      .filter((child) => !kept.has(child) && child.visible);

    for (const object of hidden) object.visible = false;
    gl.shadowMap.autoUpdate = false;
    camera.setViewOffset(page.width, page.height, view.offsetX + left, view.offsetY + top, width, height);
    gl.setRenderTarget(pass.target);
    gl.clear();
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    camera.setViewOffset(page.width, page.height, view.offsetX, view.offsetY, page.width, page.height);
    gl.shadowMap.autoUpdate = true;
    for (const object of hidden) object.visible = true;

    const originals = meshes.map((mesh) => mesh.material);
    for (const mesh of meshes) mesh.material = getMaterial(mesh);
    gl.render(scene, camera);
    for (const [i, mesh] of meshes.entries()) mesh.material = originals[i];
  }, 1);

  return null;
};
