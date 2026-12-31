import * as THREE from 'three'

export function makeGlow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,255,255,0.97)');
  glow.addColorStop(.11, 'rgba(255,255,255,0.85)');
  glow.addColorStop(.34, 'rgba(255,255,255,0.27)');
  glow.addColorStop(.64, 'rgba(255,255,255,0.07)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function makeDust() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  const image = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const u = (x - 63.5) / 63.5;
      const v = (y - 63.5) / 63.5;
      const waves = .09 * Math.sin(13 * u + 9 * v) +
        .054 * Math.sin(25 * v - 17 * u) + .032 * Math.sin(47 * u + 45 * v);
      const radius = Math.sqrt(u * u + v * v) + waves;
      const edge = Math.max(0, 1 - radius * radius) ** 1.7;
      const d = 4 * (x + 128 * y);
      const light = Math.max(0, Math.min(1, .87 + 1.3 * waves - v * .1));
      image.data[d] = image.data[d + 1] = image.data[d + 2] = light * 255;
      image.data[d + 3] = edge * 212;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
