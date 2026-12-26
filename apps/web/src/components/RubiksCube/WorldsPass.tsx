import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useMemo } from "react";
import {
  type Group,
  HalfFloatType,
  type InstancedMesh,
  type Object3D,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
} from "three";

/** Most pixels to work the worlds out for. Any more and they're stretched to fit, but their edges stay sharp */
const MAX_PIXELS = window.matchMedia("(pointer: coarse)").matches ? 700_000 : 1_700_000;
/** Drawn with fewer pixels still while frames take longer than this */
const SLOW_FRAME_SECONDS = 1 / 45;
const FRAMES_TO_JUDGE = 20;
const MIN_SHARE = 0.15;

const FRAGMENT = `
  uniform sampler2D picture;
  uniform vec2 screenSize;
  uniform vec2 texel;
  uniform float reveal;

  void main() {
    vec2 uv = gl_FragCoord.xy / screenSize;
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

/**
 * Draws everything. The worlds are far more work per pixel than anything else, so
 * they're drawn small first, then shown through the windows in the full size picture.
 */
export const WorldsPass = ({ windows }: { windows: RefObject<Group | null> }) => {
  const invalidate = useThree((state) => state.invalidate);

  const pass = useMemo(
    () => ({
      target: new WebGLRenderTarget(1, 1, { type: HalfFloatType }),
      materials: new Map<InstancedMesh, ShaderMaterial>(),
      screenSize: new Vector2(),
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
    pass.frames++;
    // One long pause says nothing about how fast it draws
    pass.seconds += Math.min(delta, 0.1);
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
        screenSize: { value: pass.screenSize },
        texel: { value: pass.texel },
      },
      vertexShader: original.vertexShader,
      fragmentShader: FRAGMENT,
      transparent: true,
    });
    pass.materials.set(mesh, material);
    return material;
  };

  useFrame(({ gl, scene, camera }, delta) => {
    const group = windows.current;
    if (!group?.visible) {
      gl.render(scene, camera);
      pass.frames = 0;
      pass.seconds = 0;
      return;
    }
    judgePace(delta);

    gl.getDrawingBufferSize(pass.screenSize);
    const { x, y } = pass.screenSize;
    const scale = Math.min(1, Math.sqrt((MAX_PIXELS * pass.share) / (x * y)));
    const [width, height] = [Math.ceil(x * scale), Math.ceil(y * scale)];
    pass.target.setSize(width, height);
    pass.texel.set(1 / width, 1 / height);

    const meshes = group.children.filter(isWindow);
    const kept = new Set<Object3D>(meshes);
    for (let object: Object3D | null = group; object; object = object.parent) kept.add(object);
    const hidden = [...kept]
      .flatMap(({ children }) => children)
      .filter((child) => !kept.has(child) && child.visible);

    for (const object of hidden) object.visible = false;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(pass.target);
    gl.clear();
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.shadowMap.autoUpdate = true;
    for (const object of hidden) object.visible = true;

    const originals = meshes.map((mesh) => mesh.material);
    for (const mesh of meshes) mesh.material = getMaterial(mesh);
    gl.render(scene, camera);
    for (const [i, mesh] of meshes.entries()) mesh.material = originals[i];
  }, 1);

  return null;
};
