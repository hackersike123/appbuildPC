const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const sharp = require('sharp');
const { normalizeVisionImage, MAX_SCAN_IMAGE_PIXELS } = require('../dich_vu/anh_vision');

const gpuWebpPath = path.join(__dirname, '..', '..', 'web_cua_hang', 'public', 'images', 'gpu.webp');

test('normalizes a valid WebP GPU image to JPEG for LM Studio', async () => {
  const original = fs.readFileSync(gpuWebpPath);
  const result = await normalizeVisionImage(original.toString('base64'), 'image/webp');
  const converted = Buffer.from(result.imageBase64, 'base64');
  const metadata = await sharp(converted).metadata();

  assert.equal(result.imageMimeType, 'image/jpeg');
  assert.equal(metadata.format, 'jpeg');
  assert.ok(metadata.width * metadata.height <= MAX_SCAN_IMAGE_PIXELS);
  assert.ok(converted.length > 0);
});

test('preserves a supported PNG and rejects MIME/content mismatch', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZL8AAAAASUVORK5CYII=', 'base64');
  const result = await normalizeVisionImage(png.toString('base64'), 'image/png');
  assert.equal(result.imageMimeType, 'image/png');
  assert.equal(result.imageBase64, png.toString('base64'));

  await assert.rejects(
    normalizeVisionImage(png.toString('base64'), 'image/webp'),
    (error) => error.code === 'INVALID_SCAN_IMAGE' && error.statusCode === 422,
  );
});
