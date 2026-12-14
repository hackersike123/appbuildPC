const crypto = require('node:crypto');
const { send } = require('../dich_vu/http');
const sqlModels = require('../kho_sql');
const { saveStagedImage, deleteStagedImage } = require('../dich_vu/cho_pc_anh');
const { listingDto, postDto } = require('./cho_pc_cong_khai');

const categories = new Set(['gpu', 'cpu', 'ram', 'mainboard', 'ssd', 'psu', 'case', 'gear']);
const reportReasons = new Set(['Thông tin chưa chính xác', 'Nội dung không phù hợp', 'Nghi ngờ lừa đảo', 'Tin trùng lặp / spam', 'Lý do khác']);
const text = (value) => String(value ?? '').trim();
const id = (prefix) => `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
const initials = (name) => String(name || 'PC').trim().split(/\s+/).slice(-2).map((part) => part[0]).join('').toLocaleUpperCase('vi');

function offerDto(row, userId) {
  const buyer = row.buyerId === userId;
  const messages = (row.messages || []).map((message) => ({
    id: message.id,
    text: message.text,
    own: message.senderId === userId,
    time: new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' }).format(new Date(message.createdAt)),
  }));
  return {
    id: row.id,
    listingId: row.listingId,
    person: {
      id: buyer ? row.sellerId : row.buyerId,
      name: buyer ? row.sellerName : row.buyerName,
      initials: initials(buyer ? row.sellerName : row.buyerName),
      color: buyer ? 'mint' : 'blue',
      area: '',
      bio: buyer ? row.sellerBio || '' : row.buyerBio || '',
    },
    amount: row.amount === null ? null : Number(row.amount),
    direction: buyer ? 'sent' : 'received',
    status: row.status,
    messages,
    listingTitle: row.listingTitle,
    listingModel: row.listingModel,
    listingPrice: Number(row.listingPrice),
    offerType: row.offerType,
    tradeDetails: row.tradeDetails,
  };
}

function reportDto(row) {
  return {
    id: row.id,
    targetId: row.targetId,
    targetType: row.targetType,
    title: row.title,
    reason: row.reason,
    detail: row.detail,
    status: row.status === 'pending' ? 'pending' : 'resolved',
    time: new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(row.createdAt)),
    resolution: row.resolution,
    action: row.action,
    history: (row.history || []).map((item) => ({ action: item.action, reason: item.reason, time: new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt)) })),
  };
}

module.exports = async function handleMarketplaceRoutes(context) {
  const { req, res, method, url, parts, body, user, id: requestId } = context;
  const joined = parts.join('/');

  if (method === 'GET' && joined === 'api/v1/marketplace/mine/listings') {
    const rows = await sqlModels.listMarketplaceListingsByOwner(user.id);
    return send(res, 200, rows.map(listingDto));
  }
  if (method === 'POST' && joined === 'api/v1/marketplace/images') {
    const uploaded = await saveStagedImage(user.id, body, req.headers['content-type'], requestId('image'));
    return send(res, 201, uploaded);
  }
  if (method === 'DELETE' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'marketplace' && parts[3] === 'images' && parts[4]) {
    const removed = await deleteStagedImage(parts[4], user.id);
    return removed ? send(res, 204, {}) : send(res, 404, { error: 'IMAGE_NOT_FOUND' });
  }
  if (method === 'POST' && joined === 'api/v1/marketplace/listings') {
    const category = text(body.category);
    const trade = text(body.trade);
    const condition = text(body.condition);
    const title = text(body.title);
    const model = text(body.model);
    const description = text(body.description);
    const areaId = text(body.areaId);
    const area = (await sqlModels.listAreas()).find((item) => item.id === areaId);
    const price = Number(body.price ?? 0);
    const imageIds = Array.isArray(body.imageIds) ? [...new Set(body.imageIds.map(text))] : [];
    if (!categories.has(category) || !['sell', 'trade', 'gift'].includes(trade) || !['used', 'new'].includes(condition) ||
        title.length < 6 || title.length > 160 || model.length < 2 || model.length > 160 || description.length < 20 || description.length > 3000 ||
        !area || !Number.isSafeInteger(price) || price < 0 || (trade === 'sell' && price < 1) || imageIds.length < 1 || imageIds.length > 6 || imageIds.some((imageId) => imageId.length > 64)) {
      return send(res, 422, { error: 'INVALID_LISTING', message: 'Vui lòng kiểm tra danh mục, nội dung, giá, khu vực và 1–6 ảnh đã tải lên.' });
    }
    let catalog = null;
    if (body.catalog) {
      catalog = await sqlModels.getProductById(text(body.catalog), areaId);
      if (!catalog || !String(catalog.type || '').toLowerCase().includes(category)) {
        return send(res, 422, { error: 'INVALID_CATALOG_ITEM', message: 'Linh kiện không khớp danh mục catalog SQL.' });
      }
    }
    const listing = await sqlModels.createMarketplaceListing({
      id: requestId('listing'), ownerId: user.id, catalog: catalog?.id || null, areaId, category, title, model,
      condition, trade, price: trade === 'gift' ? 0 : price, description, imageIds,
    });
    return send(res, 201, listingDto(listing));
  }
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'marketplace' && parts[3] === 'listings' && parts[4]) {
    if (method === 'PATCH' && parts.length === 5) {
      const status = text(body.status);
      if (!['open', 'closed'].includes(status)) return send(res, 422, { error: 'INVALID_LISTING_STATUS' });
      const listing = await sqlModels.updateMarketplaceListing(parts[4], user.id, status);
      return listing ? send(res, 200, listingDto(listing)) : send(res, 404, { error: 'LISTING_NOT_FOUND' });
    }
    if (method === 'PUT' && parts[5] === 'saved') {
      const saved = Boolean(body.saved);
      const changed = await sqlModels.setSavedListing(user.id, parts[4], saved, requestId('interaction'));
      if (!changed) return send(res, 404, { error: 'LISTING_NOT_FOUND' });
      return send(res, 200, { saved });
    }
  }
  if (method === 'GET' && joined === 'api/v1/marketplace/saved') {
    return send(res, 200, await sqlModels.listSavedListingIds(user.id));
  }
  if (method === 'GET' && joined === 'api/v1/marketplace/offers') {
    const rows = await sqlModels.listMarketplaceOffersByUser(user.id);
    return send(res, 200, rows.map((row) => offerDto(row, user.id)));
  }
  if (method === 'POST' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'marketplace' && parts[3] === 'listings' && parts[4] && parts[5] === 'offers') {
    const type = text(body.type || 'buy');
    const amount = body.amount === null || body.amount === undefined || body.amount === '' ? null : Number(body.amount);
    const tradeDetails = text(body.tradeDetails);
    const message = text(body.message);
    if (!['message', 'buy', 'trade'].includes(type) || (amount !== null && (!Number.isSafeInteger(amount) || amount < 1)) ||
        (type === 'buy' && (!amount || amount < 1)) || (type === 'trade' && tradeDetails.length < 5) || message.length > 2000) {
      return send(res, 422, { error: 'INVALID_OFFER', message: 'Thông tin đề nghị chưa hợp lệ.' });
    }
    const offer = await sqlModels.createMarketplaceOffer({
      id: requestId('offer'), messageId: requestId('message'), listingId: parts[4], buyerId: user.id,
      type, amount, tradeDetails: tradeDetails || null, message: message || null,
    });
    return send(res, 201, offerDto(offer, user.id));
  }
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'marketplace' && parts[3] === 'offers' && parts[4]) {
    if (method === 'POST' && parts[5] === 'messages') {
      const message = text(body.text);
      if (message.length < 1 || message.length > 2000) return send(res, 422, { error: 'INVALID_MESSAGE' });
      const offer = await sqlModels.addMarketplaceMessage({ id: requestId('message'), offerId: parts[4], senderId: user.id, text: message });
      return offer ? send(res, 201, offerDto(offer, user.id)) : send(res, 404, { error: 'OFFER_NOT_FOUND' });
    }
    if (method === 'PATCH' && parts[5] === 'status') {
      const status = text(body.status);
      if (!['accepted', 'rejected', 'closed'].includes(status)) return send(res, 422, { error: 'INVALID_OFFER_STATUS' });
      const offer = await sqlModels.updateMarketplaceOfferStatus(parts[4], user.id, status);
      return offer ? send(res, 200, offerDto(offer, user.id)) : send(res, 403, { error: 'OFFER_NOT_AVAILABLE' });
    }
    if (method === 'PATCH' && parts[5] === 'counter-offer') {
      const amount = Number(body.amount);
      if (!Number.isSafeInteger(amount) || amount < 1) return send(res, 422, { error: 'INVALID_OFFER_AMOUNT' });
      const offer = await sqlModels.updateMarketplaceOfferAmount({ id: parts[4], userId: user.id, amount, messageId: requestId('message'), text: `Mình đề nghị mức ${amount.toLocaleString('vi-VN')} ₫ cho linh kiện này.` });
      return offer ? send(res, 200, offerDto(offer, user.id)) : send(res, 404, { error: 'OFFER_NOT_FOUND' });
    }
  }
  if (method === 'GET' && joined === 'api/v1/community/mine/posts') {
    const rows = await sqlModels.listCommunityPostsByAuthor(user.id);
    return send(res, 200, rows.map(postDto));
  }
  if (method === 'POST' && joined === 'api/v1/community/posts') {
    const title = text(body.title);
    const topic = text(body.topic);
    const content = text(body.body);
    if (title.length < 6 || title.length > 180 || !['Góc setup', 'Hỏi đáp', 'Kinh nghiệm', 'Review'].includes(topic) || content.length < 20 || content.length > 5000) {
      return send(res, 422, { error: 'INVALID_POST', message: 'Tiêu đề, chủ đề hoặc nội dung bài viết chưa hợp lệ.' });
    }
    const post = await sqlModels.createCommunityPost({ id: requestId('post'), authorId: user.id, title, topic, body: content });
    return send(res, 201, postDto(post));
  }
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'community' && parts[3] === 'posts' && parts[4]) {
    if (method === 'POST' && parts[5] === 'comments') {
      const commentText = text(body.text);
      if (commentText.length < 3 || commentText.length > 1500) return send(res, 422, { error: 'INVALID_COMMENT' });
      const comment = await sqlModels.addCommunityComment({ id: requestId('comment'), postId: parts[4], authorId: user.id, body: commentText });
      return comment ? send(res, 201, { id: comment.id, author: user.name, initials: initials(user.name), text: comment.text, time: 'Vừa xong' }) : send(res, 404, { error: 'POST_NOT_FOUND' });
    }
    if (method === 'PUT' && parts[5] === 'like') {
      const likes = await sqlModels.setCommunityLike(user.id, parts[4], Boolean(body.liked), requestId('interaction'));
      return likes === null ? send(res, 404, { error: 'POST_NOT_FOUND' }) : send(res, 200, { likes });
    }
  }
  if (method === 'POST' && joined === 'api/v1/content-reports') {
    const targetType = text(body.targetType);
    const targetId = text(body.targetId);
    const reason = text(body.reason);
    const detail = text(body.detail);
    if (!['listing', 'post'].includes(targetType) || targetId.length > 64 || !reportReasons.has(reason) || detail.length > 1500) {
      return send(res, 422, { error: 'INVALID_REPORT', message: 'Thông tin báo cáo chưa hợp lệ.' });
    }
    const target = targetType === 'listing'
      ? await sqlModels.getMarketplaceListing(targetId, user.id, true)
      : await sqlModels.getCommunityPost(targetId, user.id, true);
    if (!target) return send(res, 404, { error: 'REPORT_TARGET_NOT_FOUND' });
    const report = await sqlModels.createContentReport({ id: requestId('report'), reporterId: user.id, targetType, targetId, title: text(body.title).slice(0, 180) || target.title, reason, detail: detail || 'Người báo cáo không bổ sung chi tiết.' });
    return send(res, 201, reportDto({ ...report, status: 'pending', createdAt: new Date() }));
  }
  if (parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'moderation') {
    if (user.role !== 'moderator') return send(res, 403, { error: 'MODERATOR_REQUIRED', message: 'Tài khoản chưa có quyền điều phối nội dung.' });
    if (method === 'GET' && parts.length === 4 && parts[3] === 'reports') {
      const status = ['pending', 'resolved', 'all'].includes(url.searchParams.get('status')) ? url.searchParams.get('status') : 'all';
      return send(res, 200, (await sqlModels.listContentReports(status)).map(reportDto));
    }
    if (method === 'PATCH' && parts[3] === 'reports' && parts[4]) {
      const action = text(body.action);
      const reason = text(body.reason);
      if (!['hide', 'restore', 'dismiss'].includes(action) || reason.length < 5 || reason.length > 1500) return send(res, 422, { error: 'INVALID_MODERATION_ACTION' });
      const report = await sqlModels.resolveContentReport({ id: parts[4], moderatorId: user.id, action, reason, auditId: requestId('audit') });
      return report ? send(res, 200, reportDto(report)) : send(res, 404, { error: 'REPORT_NOT_FOUND' });
    }
  }
  if (method === 'POST' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'builds' && parts[3] && parts[4] === 'share') {
    const confirmed = body.confirmed === true;
    if (!confirmed) return send(res, 422, { error: 'CONFIRM_SNAPSHOT_REQUIRED', message: 'Cần xác nhận đây là snapshot công khai.' });
    const build = await sqlModels.getBuildById(parts[3], user.id);
    if (!build) return send(res, 404, { error: 'BUILD_NOT_FOUND' });
    const token = crypto.randomBytes(32).toString('base64url');
    const buildView = await require('../dich_vu/cau_hinh_pc').buildView(build);
    const snapshot = {
      id: build.id,
      name: build.name,
      budget: Number(build.budget),
      areaId: build.areaId,
      components: buildView.components,
      totalPrice: buildView.totalPrice,
      sharedBy: user.name,
      sharedAt: new Date().toISOString(),
      disclaimer: 'Snapshot do thành viên chia sẻ. Giá tham khảo và tương thích không được bảo đảm tại thời điểm xem.',
    };
    await sqlModels.createBuildShare({ id: requestId('share'), userId: user.id, buildId: build.id, tokenHash: crypto.createHash('sha256').update(token).digest('hex'), snapshot, expiresAt: body.expiresAt ? new Date(body.expiresAt) : null });
    return send(res, 201, { url: `/build/share/${token}`, token });
  }
  if (method === 'DELETE' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'builds' && parts[3] && parts[4] === 'shares') {
    await sqlModels.revokeBuildShares(parts[3], user.id);
    return send(res, 204, {});
  }
};
