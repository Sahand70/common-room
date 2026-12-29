// Turns any photo into the small square kept as a profile picture. Drawing it again also leaves out
// everything a camera hides in the file, such as where it was taken.
const SIDE = 320;

export async function squarePicture(file) {
  let photo;
  try { photo = await createImageBitmap(file); } catch { throw new Error('That picture couldn\'t be opened. Try a JPEG or PNG.'); }
  const side = Math.min(photo.width, photo.height), canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff'; // behind see-through pictures
  pen.fillRect(0, 0, SIDE, SIDE);
  pen.imageSmoothingQuality = 'high';
  // The middle, but a little high on tall photos, where faces usually are.
  pen.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 4, side, side, 0, 0, SIDE, SIDE);
  photo.close();
  return new Promise((done, failed) => canvas.toBlob(b => b ? done(b) : failed(new Error('That picture couldn\'t be used.')), 'image/jpeg', 0.85));
}

export const toBase64 = async blob => {
  let text = '';
  for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
  return btoa(text);
};
export const fromBase64 = text => new Blob([Uint8Array.from(atob(text), c => c.charCodeAt(0))], { type: 'image/jpeg' });
