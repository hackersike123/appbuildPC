const crypto = require('node:crypto');
const fs = require('node:fs');
const { send } = require('../dich_vu/http');
const sqlModels = require('../kho_sql');
const imageService = require('../dich_vu/cho_pc_anh');

const relativeTime = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'Vừa xong';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} phút trước`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} giờ trước`;
  if (seconds < 86400 * 30) return `${Math.floor(seconds / 86400)} ngày trước`;
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date);
};
const initials = (name) => String(name || 'PC').trim().split(/\s+/).slice(-2).map((part) => part[0]).join('').toLocaleUpperCase('vi');

function listingDto(row) {
  let storedImages = [];
  try { storedImages = JSON.parse(row.imagesJson || '[]'); } catch { storedImages = []; }
  const images = storedImages.map((image) => `/media/listings/${image.storageKey}`);
  return {
    id: row.id,
    title: row.title,
    model: row.model,
    category: row.category,
    condition: row.condition,
    trade: row.trade,
    price: Number(row.price),
    area: row.area,
    image: images[0] || '',
    images,
    description: row.description,
    seller: { id: row.ownerId, name: row.sellerName, initials: initials(row.sellerName), color: 'mint', area: row.area, bio: row.sellerBio || '' },
    time: relativeTime(row.createdAt),
    status: row.status,
    ...(row.catalog ? { catalog: row.catalog } : {}),
    ...(row.moderationPreviousStatus ? { moderationPreviousStatus: row.moderationPreviousStatus } : {}),
  };
}

function commentDto(row) {
  return { id: row.id, author: row.authorName, initials: initials(row.authorName), text: row.text, time: relativeTime(row.createdAt) };
}
function postDto(row) {
  return {
    id: row.id,
    title: row.title,
    topic: row.topic,
    author: { id: row.authorId, name: row.authorName, initials: initials(row.authorName), color: 'blue', area: '', bio: row.authorBio || '' },
    time: relativeTime(row.createdAt),
    body: row.body,
    comments: (row.comments || []).map(commentDto),
    likes: Number(row.likes || 0),
    commentCount: Number(row.commentCount ?? row.comments?.length ?? 0),
    hidden: Boolean(row.hidden),
  };
}

module.exports = async function handleMarketplacePublicRoutes(context) {
  const { req, res, method, url, parts } = context;
  const joined = parts.join('/');
  if (method === 'GET' && joined === 'api/v1/marketplace/listings') {
    const filters = {
      q: (url.searchParams.get('q') || '').trim(),
      category: url.searchParams.get('category') || null,
      condition: url.searchParams.get('condition') || null,
      trade: url.searchParams.get('trade') || null,
      areaId: url.searchParams.get('areaId') || null,
      minPrice: url.searchParams.has('minPrice') ? Number(url.searchParams.get('minPrice')) : null,
      maxPrice: url.searchParams.has('maxPrice') ? Number(url.searchParams.get('maxPrice')) : null,
      limit: Number(url.searchParams.get('limit') || 24),
      offset: Number(url.searchParams.get('offset') || 0),
    };
    if ((filters.minPrice !== null && (!Number.isFinite(filters.minPrice) || filters.minPrice < 0)) ||
        (filters.maxPrice !== null && (!Number.isFinite(filters.maxPrice) || filters.maxPrice < 0))) {
      return send(res, 422, { error: 'INVALID_PRICE_FILTER', message: 'Khoảng giá không hợp lệ.' });
    }
    const rows = await sqlModels.listMarketplaceListings(filters);
    return send(res, 200, rows.map(listingDto));
  }
  if (method === 'GET' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'marketplace' && parts[3] === 'listings' && parts[4]) {
    const listing = await sqlModels.getMarketplaceListing(parts[4]);
    return listing ? send(res, 200, listingDto(listing)) : send(res, 404, { error: 'LISTING_NOT_FOUND' });
  }
  if (method === 'GET' && joined === 'api/v1/community/posts') {
    const rows = await sqlModels.listCommunityPosts({
      query: (url.searchParams.get('q') || '').trim(),
      topic: url.searchParams.get('topic') || '',
      limit: Number(url.searchParams.get('limit') || 30),
      offset: Number(url.searchParams.get('offset') || 0),
    });
    return send(res, 200, rows.map(postDto));
  }
  if (method === 'GET' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'community' && parts[3] === 'posts' && parts[4]) {
    const post = await sqlModels.getCommunityPost(parts[4]);
    return post ? send(res, 200, postDto(post)) : send(res, 404, { error: 'POST_NOT_FOUND' });
  }
  if (method === 'GET' && parts[0] === 'media' && parts[1] === 'listings' && parts[2]) {
    const image = await imageService.openPublicListingImage(parts[2]);
    if (!image) return send(res, 404, { error: 'IMAGE_NOT_FOUND' });
    res.writeHead(200, {
      'content-type': image.contentType,
      'content-length': image.size,
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
      'access-control-allow-origin': '*',
    });
    return fs.createReadStream(image.filePath).pipe(res);
  }
  if (method === 'GET' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'shared-builds' && parts[3]) {
    const token = parts[3];
    if (!/^[A-Za-z0-9_-]{40,80}$/.test(token)) return send(res, 404, { error: 'SHARED_BUILD_NOT_FOUND' });
    const snapshot = await sqlModels.getSharedBuild(crypto.createHash('sha256').update(token).digest('hex'));
    return snapshot ? send(res, 200, snapshot) : send(res, 404, { error: 'SHARED_BUILD_NOT_FOUND' });
  }
};

module.exports.listingDto = listingDto;
module.exports.postDto = postDto;
