import * as THREE from "three";

import {
  type AnimatedGlowBorderMaterial,
  createAnimatedGlowBorder,
} from "./display-border-material";
import {
  createAnimatedDisplayPlate,
  type DynamicDisplayPlate,
} from "./display-plate";
import { createChrome } from "./materials";
import { type ShareButtonMaterial } from "./SlotMachineContext";

// ============================================================================
// Types
// ============================================================================

/** Part names for static (non-spinner) parts */
export type StaticPartName =
  | "display-plate"
  | "display-border"
  | "spinner-housing"
  | "handle-knob"
  | "handle-body"
  | "button-1-mount"
  | "button-2-mount"
  | "slot-indicator-1"
  | "slot-indicator-2"
  | "slot-indicator-3"
  | "slot-indicator-4"
  | "button-1-body"
  | "button-2-body";

export type StaticPartOverrideMap = Record<StaticPartName, THREE.Material>;

export interface StaticPartOverridesResult {
  overrides: StaticPartOverrideMap;
  knobMaterial: AnimatedGlowBorderMaterial;
  displayPlate: DynamicDisplayPlate;
  indicatorMaterials: THREE.MeshPhysicalMaterial[];
  spinButtonMaterial: ShareButtonMaterial;
  shareButtonMaterial: ShareButtonMaterial;
}

// ============================================================================
// Materials
// ============================================================================

/** Creates an emissive indicator material for the slot machine lights */
const createIndicatorMaterial = (): THREE.MeshPhysicalMaterial =>
  new THREE.MeshPhysicalMaterial({
    color: new THREE.Color().setHSL(0.08, 1, 0.5), // Orange initial color
    emissive: new THREE.Color().setHSL(0.08, 1, 0.5),
    emissiveIntensity: 0.5,
    metalness: 0.2,
    roughness: 0.3,
  });

/** Creates a share button material that lights up when active */
const createShareButtonMaterial = (): ShareButtonMaterial => {
  const material = new THREE.MeshPhysicalMaterial({
    color: "#8f0a0d",
    emissive: "#ff2a12",
    emissiveIntensity: 0,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });

  return {
    material,
    setActive: (active: boolean) => {
      material.emissiveIntensity = active ? 1 : 0;
    },
  };
};

/**
 * Creates materials for all static parts (everything except spinners).
 * Spinners get their materials from the dynamic reel texture system.
 */
export const createStaticPartOverrides = (): StaticPartOverridesResult => {
  // Animated materials
  const knobMaterial = createAnimatedGlowBorder({
    color: "#b3060b",
    pulseSpeed: 0.8,
    minIntensity: 0,
    maxIntensity: 0.35,
  });

  const displayPlate = createAnimatedDisplayPlate();

  // Create indicator materials (can be animated later)
  const indicatorMaterials = [
    createIndicatorMaterial(),
    createIndicatorMaterial(),
    createIndicatorMaterial(),
    createIndicatorMaterial(),
  ];

  // Create button materials 
  const spinButtonMaterial = createShareButtonMaterial();
  const shareButtonMaterial = createShareButtonMaterial();

  const overrides: StaticPartOverrideMap = {
    "display-plate": displayPlate.material,
    "display-border": createChrome(),
    "spinner-housing": createChrome(),
    "handle-body": createChrome(),
    "button-1-mount": createChrome(),
    "button-2-mount": createChrome(),
    "handle-knob": knobMaterial.material,
    "slot-indicator-1": indicatorMaterials[0],
    "slot-indicator-2": indicatorMaterials[1],
    "slot-indicator-3": indicatorMaterials[2],
    "slot-indicator-4": indicatorMaterials[3],
    "button-1-body": spinButtonMaterial.material,
    "button-2-body": shareButtonMaterial.material,
  };

  return {
    overrides,
    knobMaterial,
    displayPlate,
    indicatorMaterials,
    spinButtonMaterial,
    shareButtonMaterial,
  };
};
