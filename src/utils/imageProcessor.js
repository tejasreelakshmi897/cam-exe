
function clamp(value) {
  return Math.max(0, Math.min(255, value));
}

function luminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// MAIN IMAGE PROCESSING ENGINE

export function enhanceImage(canvas, options = {}) {
  const {
    noiseReduction = 0.20,
    sharpness = 0.18,
    lighting = 0.10,
  } = options;

  const ctx = canvas.getContext("2d");

  if (!ctx || !canvas.width || !canvas.height) {
    return canvas;
  }

  const width = canvas.width;
  const height = canvas.height;

  const imageData = ctx.getImageData(
    0, 0, width, height
  );

  const pixels = imageData.data;
  const original = new Uint8ClampedArray(pixels);

  // 01 — EDGE-AWARE NOISE REDUCTION

  if (noiseReduction > 0) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = (y * width + x) * 4;

        const center = luminance(
          original[i],
          original[i + 1],
          original[i + 2]
        );

        const neighbors = [
          i - 4,
          i + 4,
          i - width * 4,
          i + width * 4
        ];

        let r = original[i];
        let g = original[i + 1];
        let b = original[i + 2];
        let total = 1;

        for (const n of neighbors) {
          const neighborLight = luminance(
            original[n],
            original[n + 1],
            original[n + 2]
          );

          const difference = Math.abs(
            center - neighborLight
          );

          const weight = Math.exp(
            -(difference * difference) / 450
          );

          r += original[n] * weight;
          g += original[n + 1] * weight;
          b += original[n + 2] * weight;

          total += weight;
        }

        pixels[i] = clamp(
          original[i] * (1 - noiseReduction) +
          (r / total) * noiseReduction
        );

        pixels[i + 1] = clamp(
          original[i + 1] * (1 - noiseReduction) +
          (g / total) * noiseReduction
        );

        pixels[i + 2] = clamp(
          original[i + 2] * (1 - noiseReduction) +
          (b / total) * noiseReduction
        );
      }
    }
  }

  // 02 — ADAPTIVE SHARPENING

  if (sharpness > 0) {
    const clean = new Uint8ClampedArray(pixels);

    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = (y * width + x) * 4;

        const left = i - 4;
        const right = i + 4;
        const top = i - width * 4;
        const bottom = i + width * 4;

        const light = luminance(
          clean[i],
          clean[i + 1],
          clean[i + 2]
        );

        const neighborLight = (
          luminance(
            clean[left],
            clean[left + 1],
            clean[left + 2]
          ) +
          luminance(
            clean[right],
            clean[right + 1],
            clean[right + 2]
          ) +
          luminance(
            clean[top],
            clean[top + 1],
            clean[top + 2]
          ) +
          luminance(
            clean[bottom],
            clean[bottom + 1],
            clean[bottom + 2]
          )
        ) / 4;

        const detail = light - neighborLight;

        // Avoid sharpening tiny noise variations
        if (Math.abs(detail) < 3) continue;

        const strength = Math.min(
          Math.abs(detail) / 25,
          1
        );

        const adjustment = Math.max(
          -10,
          Math.min(
            10,
            detail * sharpness * strength
          )
        );

        for (let c = 0; c < 3; c++) {
          pixels[i + c] = clamp(
            clean[i + c] + adjustment
          );
        }
      }
    }
  }

  // 03 — GENTLE LIGHTING CORRECTION

  if (lighting > 0) {
    for (let i = 0; i < pixels.length; i += 4) {
      const light = luminance(
        pixels[i],
        pixels[i + 1],
        pixels[i + 2]
      );

      const normalized = light / 255;

      const shadowLift =
        lighting *
        255 *
        normalized *
        Math.pow(1 - normalized, 2);

      for (let c = 0; c < 3; c++) {
        pixels[i + c] = clamp(
          pixels[i + c] + shadowLift
        );
      }
    }
  }

  // Preserve original resolution

  ctx.putImageData(imageData, 0, 0);

  return canvas;
}
