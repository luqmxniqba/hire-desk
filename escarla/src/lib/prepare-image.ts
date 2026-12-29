const longestSide = 2000;

/**
 * Shrinks a picture in the browser before it is sent, which is quicker on a phone and drops the
 * camera's hidden details before they leave the device. The server does the same again: this is a
 * kindness, not a control. Pictures the browser cannot open are sent as they are, for the server
 * to accept or refuse with a proper explanation.
 */
export async function prepareImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return file;
  context.fillStyle = "#f7f3ed";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  return blob ?? file;
}

export const acceptedImages = "image/jpeg,image/png,image/webp";
