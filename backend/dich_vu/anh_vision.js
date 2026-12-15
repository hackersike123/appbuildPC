const sharp = require('sharp');

const MAX_SCAN_IMAGE_PIXELS = 16_000_000;
const MIME_BY_FORMAT = Object.freeze({
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
});

async function normalizeVisionImage(imageBase64, declaredMimeType) {
  const input = Buffer.from(String(imageBase64 || ''), 'base64');
  if (!input.length) throw invalidScanImage();

  let format;
  try {
    const metadata = await sharp(input, {
      failOn: 'warning',
      limitInputPixels: MAX_SCAN_IMAGE_PIXELS,
    }).metadata();
    format = metadata.format;
    const pixelCount = Number(metadata.width) * Number(metadata.height);
    if (!Number.isSafeInteger(pixelCount) || pixelCount > MAX_SCAN_IMAGE_PIXELS) throw invalidScanImage();
  } catch (error) {
    if (error.code === 'INVALID_SCAN_IMAGE') throw error;
    throw invalidScanImage();
  }

  const actualMimeType = MIME_BY_FORMAT[format];
  if (!actualMimeType || actualMimeType !== declaredMimeType) throw invalidScanImage();
  if (actualMimeType !== 'image/webp') {
    return { imageBase64: String(imageBase64), imageMimeType: actualMimeType };
  }

  try {
    const jpeg = await sharp(input, {
      failOn: 'warning',
      limitInputPixels: MAX_SCAN_IMAGE_PIXELS,
    }).rotate().jpeg({ quality: 92 }).toBuffer();
    return { imageBase64: jpeg.toString('base64'), imageMimeType: 'image/jpeg' };
  } catch {
    throw invalidScanImage();
  }
}

function invalidScanImage() {
  const error = new Error('Ảnh không hợp lệ, vượt giới hạn kích thước hoặc MIME không khớp nội dung.');
  error.statusCode = 422;
  error.code = 'INVALID_SCAN_IMAGE';
  return error;
}

module.exports = { normalizeVisionImage, MAX_SCAN_IMAGE_PIXELS };
