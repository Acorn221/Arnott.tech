import { InstancedBufferAttribute, PlaneGeometry, ShaderMaterial, Vector3 } from "three";

import { type Sticker, STICKERS } from "../cube";
import { arctic } from "./arctic";
import { canyon } from "./canyon";
import { createEmbers } from "./embers";
import { farmland } from "./farmland";
import { ocean } from "./ocean";
import { rainforest } from "./rainforest";
import { createFragment, VERTEX, type World } from "./shader";
import { volcano } from "./volcano";

/** What's behind each colour */
const WORLDS: Record<string, World> = {
  R: volcano,
  O: canyon,
  W: arctic,
  Y: farmland,
  G: rainforest,
  B: ocean,
};
export const WINDOWS_PER_WORLD = 9;
/** How far open they are once the stickers can't be seen */
const COVERED = 0.66;
const OPEN_SECONDS = 1.6;
const CLOSE_SECONDS = 0.85;

/** Their time starts again after this long, as shaders lose precision with bigger numbers */
const LOOP_SECONDS = 60 * 60;

/**
 * Which way is up in the world behind a colour. It's towards another colour, so they
 * always fit together the same way, even if turning the middles has moved them round.
 */
export const getUp = (state: string, color: string) => {
  const above = { W: "B", Y: "G" }[color] ?? "W";
  return new Vector3(...STICKERS[state.indexOf(above)].normal);
};

/** Where part of a face is on it, and which way round, as x, y, cos and sin */
export const getHome = ({ position, normal }: Sticker, up: Vector3, right: Vector3) => {
  const across = up.clone().cross(new Vector3(...normal));
  const center = new Vector3(...position);
  return [center.dot(across), center.dot(up), right.dot(across), right.dot(up)] as const;
};

/** Windows into the worlds inside the cube, which are only there while it's solved */
export const createWorlds = () => {
  // A good moment to stay at, for anyone who's turned animations off
  const time = { value: 21.6 };
  const reveal = { value: 0 };

  const worlds = Object.entries(WORLDS).map(([color, world]) => {
    const geometry = new PlaneGeometry(1.006, 1.006);
    const home = new InstancedBufferAttribute(new Float32Array(WINDOWS_PER_WORLD * 4), 4);
    geometry.setAttribute("home", home);
    const material = new ShaderMaterial({
      uniforms: { time, reveal },
      vertexShader: VERTEX,
      fragmentShader: createFragment(world),
      transparent: true,
    });
    const embers = world.embers && createEmbers(world.embers, time, reveal);
    return {
      color,
      geometry,
      material,
      embers,
      /** Fix a window to the part of the world it's in front of, however its piece moves next */
      place(i: number, sticker: Sticker, up: Vector3, right: Vector3) {
        home.setXYZW(i, ...getHome(sticker, up, right));
        home.needsUpdate = true;
        const normal = new Vector3(...sticker.normal);
        embers?.face(up.clone().cross(normal), up, normal);
      },
    };
  });

  return {
    worlds,
    step(seconds: number, now: number, isOpen: boolean, canAnimate: boolean) {
      const change = isOpen ? seconds / OPEN_SECONDS : -seconds / CLOSE_SECONDS;
      reveal.value = canAnimate
        ? Math.min(Math.max(reveal.value + change, 0), 1)
        : Number(isOpen);
      if (canAnimate) time.value = (now / 1000) % LOOP_SECONDS;
      return {
        isShown: reveal.value > 0,
        isCovered: reveal.value > COVERED,
      };
    },
    dispose() {
      for (const { geometry, material, embers } of worlds) {
        embers?.dispose();
        geometry.dispose();
        material.dispose();
      }
    },
  };
};
