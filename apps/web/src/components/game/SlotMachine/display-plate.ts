import * as THREE from "three";

/** Format number with k/M suffix */
const formatNumber = (n: number): string => {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}k`;
  return n.toString();
};

export interface DisplayPlateConfig {
  text: string;
  subText?: string;
  fontSize?: number;
  fontFamily?: string;
  textColor?: string;
  subTextColor?: string;
  backgroundColor?: string;
  emoji?: string;
}

const AMBER = "#ffab2e";

const defaultConfig: Required<DisplayPlateConfig> = {
  text: "SPIN TO WIN!",
  subText: "",
  fontSize: 58,
  fontFamily: '"IBM Plex Mono", monospace',
  textColor: AMBER,
  subTextColor: "#888888",
  backgroundColor: "#000000",
  emoji: "",
};

// Dynamic display plate for runtime text updates
export class DynamicDisplayPlate {
  private canvas: HTMLCanvasElement;

  private context: CanvasRenderingContext2D | null;

  private texture: THREE.CanvasTexture;

  public material: THREE.MeshPhysicalMaterial;

  private config: Required<DisplayPlateConfig>;

  private isScoreMode = false;

  private scoreValue = 0;

  private scoreLabel = "";

  private spinsWon: number | null = null;

  constructor(config: Partial<DisplayPlateConfig> = {}) {
    this.config = { ...defaultConfig, ...config };

    this.canvas = document.createElement("canvas");
    this.canvas.width = 512;
    this.canvas.height = 128;
    this.context = this.canvas.getContext("2d");

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.anisotropy = 16;

    this.texture.colorSpace = THREE.SRGBColorSpace;

    this.material = new THREE.MeshPhysicalMaterial({
      color: "#050404",
      emissive: "#ffffff",
      emissiveMap: this.texture,
      emissiveIntensity: 2.2,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });

    this.render();
  }

  setText(text: string, subText?: string): void {
    this.isScoreMode = false;
    this.config.text = text;
    if (subText !== undefined) {
      this.config.subText = subText;
    }
    this.render();
  }

  setConfig(config: Partial<DisplayPlateConfig>): void {
    this.config = { ...this.config, ...config };
    this.render();
  }

  /** Show a score result with styling - score+emoji on left, label/spins on right */
  showScore(score: number, label: string, color: string, emoji: string, spinsWon?: number): void {
    this.isScoreMode = true;
    this.scoreValue = score;
    this.scoreLabel = label;
    this.spinsWon = spinsWon ?? null;
    this.config.textColor = color;
    this.config.emoji = emoji;

    this.render();
  }

  /** Reset to default spin message */
  reset(gamblingEnabled = false, spinCost = 10): void {
    this.isScoreMode = false;
    this.spinsWon = null;
    this.config.text = gamblingEnabled ? `COST: ${formatNumber(spinCost)} SPINS` : "SPIN TO WIN!";
    this.config.subText = "";
    this.config.textColor = AMBER;
    this.config.subTextColor = "#888888";
    this.config.fontSize = gamblingEnabled ? 48 : 58;
    this.config.emoji = "";
    this.render();
  }

  /** Show spinning state */
  showSpinning(): void {
    this.isScoreMode = false;
    this.config.text = "SPINNING...";
    this.config.subText = "";
    this.config.textColor = AMBER;
    this.config.fontSize = 54;
    this.render();
  }

  /** Show insufficient funds warning */
  showInsufficientFunds(): void {
    this.isScoreMode = false;
    this.config.text = "NOT ENOUGH SPINS!";
    this.config.subText = "";
    this.config.textColor = "#FF4444";
    this.config.fontSize = 44;
    this.render();
  }

  private render(): void {
    if (!this.context) return;

    const ctx = this.context;
    const { width, height } = this.canvas;
    const { backgroundColor, textColor, fontFamily } = this.config;

    // Clear canvas with dark background
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, width, height);

    if (this.isScoreMode) {
      if (this.spinsWon !== null) {
        // Gambling mode: show spins won centered and large
        ctx.save();
        ctx.font = `bold 64px ${fontFamily}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 3;
        ctx.fillStyle = this.spinsWon > 0 ? "#00FF88" : "#FF4444";
        const text = this.spinsWon > 0 ? `+${formatNumber(this.spinsWon)}` : "0 SPINS";
        ctx.fillText(text, width / 2, height / 2);
        ctx.restore();
      } else {
        // Normal mode: emoji + score on left, label on right
        const { emoji } = this.config;
        const scoreText = `${this.scoreValue}`;

        // Left side: emoji + score
        ctx.save();
        ctx.font = `bold 52px ${fontFamily}`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = textColor;
        ctx.fillText(`${emoji} ${scoreText}`, 16, height / 2);
        ctx.strokeStyle = textColor;
        ctx.lineWidth = 2;
        ctx.strokeText(scoreText, 16 + ctx.measureText(`${emoji} `).width, height / 2);
        ctx.restore();

        // Right side: label
        ctx.save();
        ctx.font = `bold 34px ${fontFamily}`;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.shadowColor = "rgba(0,0,0,0.3)";
        ctx.shadowBlur = 2;
        ctx.fillStyle = textColor;
        ctx.fillText(this.scoreLabel, width - 16, height / 2);
        ctx.strokeStyle = textColor;
        ctx.strokeText(this.scoreLabel, width - 16, height / 2);
        ctx.restore();
      }
    } else {
      // Normal mode: centered text
      const { text, fontSize } = this.config;

      ctx.save();
      ctx.font = `bold ${fontSize}px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = textColor;
      ctx.strokeStyle = textColor;
      ctx.lineWidth = 2.5;
      ctx.fillText(text, width / 2, height / 2);
      ctx.strokeText(text, width / 2, height / 2);
      ctx.restore();
    }

    // The gaps between the lights
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    for (let x = 0; x < width; x += 5) ctx.fillRect(x, 0, 1.5, height);
    for (let y = 0; y < height; y += 5) ctx.fillRect(0, y, width, 1.5);

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
  }
}

// Factory function
export const createAnimatedDisplayPlate = (
  config: Partial<DisplayPlateConfig> = {},
): DynamicDisplayPlate => new DynamicDisplayPlate(config);
