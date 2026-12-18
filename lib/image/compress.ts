export interface CompressionResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  format: "jpeg" | "webp";
}

export interface CompressOptions {
  maxDimension?: number;
  quality?: number;
}

/**
 * Resizes and exports an image file as high-quality JPEG on the client canvas.
 * Defaults to 2048px max dimension and 0.85 quality for print-friendly clarity and Drive mirroring.
 */
export async function compressImage(
  inputFile: File | Blob,
  options: CompressOptions = {}
): Promise<CompressionResult> {
  const maxDimension = options.maxDimension ?? 2048;
  const quality = options.quality ?? 0.85;
  const originalSize = inputFile.size;

  const objectUrl = URL.createObjectURL(inputFile);

  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let targetWidth = img.naturalWidth || img.width;
      let targetHeight = img.naturalHeight || img.height;

      if (targetWidth > maxDimension || targetHeight > maxDimension) {
        if (targetWidth > targetHeight) {
          targetHeight = Math.round((targetHeight * maxDimension) / targetWidth);
          targetWidth = maxDimension;
        } else {
          targetWidth = Math.round((targetWidth * maxDimension) / targetHeight);
          targetHeight = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");

      if (!ctx) {
        reject(new Error("Unable to obtain 2D canvas context"));
        return;
      }

      // Fill white background before JPEG export so transparent PNGs never turn black
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      canvas.toBlob(
        (jpegBlob) => {
          if (!jpegBlob) {
            reject(new Error("Failed to export compressed JPEG image"));
            return;
          }
          const compressedFile = new File(
            [jpegBlob],
            `photo_${Date.now()}.jpg`,
            { type: "image/jpeg" }
          );
          resolve({
            file: compressedFile,
            originalSize,
            compressedSize: compressedFile.size,
            width: targetWidth,
            height: targetHeight,
            format: "jpeg",
          });
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to load image for compression"));
    };

    img.src = objectUrl;
  });
}
