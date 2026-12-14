const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const sqlModels = require('../kho_sql');

const STORAGE_ROOT = path.join(__dirname, '..', 'storage', 'marketplace');
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

function imageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mime: 'image/jpeg', extension: 'jpg' };
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { mime: 'image/png', extension: 'png' };
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { mime: 'image/webp', extension: 'webp' };
  return null;
}

async function saveStagedImage(userId, bytes, declaredType, id) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > MAX_IMAGE_BYTES) {
    const error = new Error('Ảnh phải có dung lượng từ 1 byte đến 5 MB.');
    error.statusCode = 413;
    throw error;
  }
  const detected = imageType(bytes);
  if (!detected || detected.mime !== String(declaredType || '').toLowerCase()) {
    const error = new Error('Chỉ nhận ảnh JPEG, PNG hoặc WebP hợp lệ.');
    error.statusCode = 415;
    throw error;
  }
  await fs.mkdir(STORAGE_ROOT, { recursive: true });
  const storageKey = `${crypto.randomUUID()}.${detected.extension}`;
  const fullPath = path.join(STORAGE_ROOT, storageKey);
  await fs.writeFile(fullPath, bytes, { flag: 'wx', mode: 0o600 });
  try {
    await sqlModels.createStagedListingImage({
      id,
      ownerId: userId,
      storageKey,
      contentType: detected.mime,
      size: bytes.length,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
  } catch (error) {
    await fs.unlink(fullPath).catch(() => {});
    throw error;
  }
  return { id, url: `/media/listings/${storageKey}`, contentType: detected.mime, size: bytes.length };
}

async function deleteStagedImage(id, userId) {
  const image = await sqlModels.deleteStagedListingImage(id, userId);
  if (!image) return false;
  await fs.unlink(path.join(STORAGE_ROOT, image.storageKey)).catch(() => {});
  return true;
}

async function cleanupExpiredStagedImages() {
  const keys = await sqlModels.cleanupExpiredStagedListingImages();
  await Promise.all(keys.map((key) => fs.unlink(path.join(STORAGE_ROOT, key)).catch(() => {})));
  return keys.length;
}

async function openPublicListingImage(storageKey) {
  if (!/^[0-9a-f-]{36}\.(?:jpg|png|webp)$/i.test(storageKey)) return null;
  const metadata = await sqlModels.findPublicListingImage(storageKey);
  if (!metadata) return null;
  const filePath = path.resolve(STORAGE_ROOT, storageKey);
  if (!filePath.startsWith(`${path.resolve(STORAGE_ROOT)}${path.sep}`)) return null;
  const handle = await fs.open(filePath, 'r').catch(() => null);
  if (!handle) return null;
  await handle.close();
  return { filePath, contentType: metadata.contentType, size: metadata.size };
}

module.exports = { MAX_IMAGE_BYTES, saveStagedImage, deleteStagedImage, cleanupExpiredStagedImages, openPublicListingImage };
