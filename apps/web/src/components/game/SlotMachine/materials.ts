import * as THREE from "three";

export const ENAMEL = {
  color: "#c4050c",
  metalness: 0.25,
  roughness: 0.35,
  clearcoat: 1,
  clearcoatRoughness: 0.06,
} satisfies THREE.MeshPhysicalMaterialParameters;

export const CHROME = {
  color: "#e9ebef",
  metalness: 1,
  roughness: 0.16,
} satisfies THREE.MeshPhysicalMaterialParameters;

export const createChrome = () => new THREE.MeshPhysicalMaterial(CHROME);
