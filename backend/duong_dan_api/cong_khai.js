const sqlModels = require('../kho_sql');
const crypto = require('node:crypto');
const { send } = require('../dich_vu/http');
const accountAuth = require('../dich_vu/tai_khoan');
const { hasMarketProductPrice } = require('../dich_vu/cau_hinh_pc');

module.exports = async function handlePublicRoutes(context) {
  const { req, res, method, url, parts, body, user, id } = context;
  if (method === 'POST' && parts.join('/') === 'api/v1/auth/register') {
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim();
    const password = String(body.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 255 || name.length < 2 || name.length > 100 || password.length < 8 || password.length > 128) {
      return send(res, 422, { error: 'INVALID_ACCOUNT', message: 'Vui lòng nhập họ tên từ 2 đến 100 ký tự, email hợp lệ và mật khẩu từ 8 đến 128 ký tự.' });
    }
    const areaId = String(body.areaId || 'hcm');
    const areas = await sqlModels.listAreas();
    if (!areas.some((area) => area.id === areaId)) return send(res, 422, { error: 'INVALID_AREA', message: 'Khu vực không hợp lệ.' });
    // Check for existing email
    const existing = await sqlModels.findUserByEmail(email);
    if (existing) {
      return send(res, 409, { error: 'EMAIL_EXISTS', message: 'Email này đã được đăng ký.' });
    }
    const user = {
      id: id('user'),
      name,
      email,
      areaId,
      preferences: { pricePreference: true, priceNotifications: true },
      role: 'member',
      bio: '',
      passwordHash: await accountAuth.hashPassword(password)
    };
    await sqlModels.createUser(user);
    // Welcome notification
    await sqlModels.createAlert({
      id: id('alert'),
      userId: user.id,
      productId: '', // none
      targetPrice: 0,
      areaId: user.areaId
    }).catch(()=>{}); // ignore if not needed
    const accessToken = accountAuth.createAccessToken(user);
    res.setHeader('set-cookie', accountAuth.sessionCookie(accessToken, req));
    return send(res, 201, { accessToken, tokenType: 'Bearer', expiresIn: accountAuth.JWT_EXPIRES_IN, user: accountAuth.publicUser(user) });


  }
  if (method === 'POST' && parts.join('/') === 'api/v1/auth/login') {
    const email = String(body.email || '').trim().toLowerCase();
    const user = await sqlModels.findUserByEmail(email);
    const verification = await accountAuth.verifyPassword(body.password || '', user?.passwordHash);
    if (!user || !verification.valid) return send(res, 401, { error: 'INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng. Nếu chưa có tài khoản, hãy đăng ký trước.' });
    if (verification.needsRehash) {
      user.passwordHash = await accountAuth.hashPassword(body.password || '');
      await sqlModels.updateUserPassword(user.id, user.passwordHash);
    }
    const accessToken = accountAuth.createAccessToken(user);
    res.setHeader('set-cookie', accountAuth.sessionCookie(accessToken, req));
    return send(res, 200, { accessToken, tokenType: 'Bearer', expiresIn: accountAuth.JWT_EXPIRES_IN, user: accountAuth.publicUser(user) });
  }
  if (method === 'POST' && parts.join('/') === 'api/v1/auth/logout') {
    res.setHeader('set-cookie', accountAuth.sessionCookie('', req, true));
    return send(res, 200, { ok: true });
  }
  if (method === 'POST' && parts.join('/') === 'api/v1/auth/forgot-password') {
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return send(res, 422, { error: 'INVALID_EMAIL', message: 'Email không hợp lệ.' });
    const accepted = {
      accepted: true,
      message: 'Nếu tài khoản tồn tại, hướng dẫn khôi phục sẽ được gửi đến email.'
    };
    const user = await sqlModels.findUserByEmail(email);
    if (!user) return send(res, 202, accepted);
    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = accountAuth.resetTokenHash(token);
    await sqlModels.savePasswordResetToken({
      tokenHash,
      userId: user.id,
      expiresAt: Date.now() + accountAuth.RESET_TOKEN_TTL_MS
    });
    try {
      await accountAuth.sendPasswordResetEmail(user, token);
    } catch (error) {
      await sqlModels.deletePasswordResetToken(tokenHash).catch(() => {});
      console.error('Password reset email delivery failed:', error.code || error.name);
    }
    return send(res, 202, accepted);
  }

  if (method === 'POST' && parts.join('/') === 'api/v1/auth/reset-password') {
    const token = String(body.token || '').trim();
    const password = String(body.password || '');
    if (!token || password.length < 8) {
      return send(res, 422, {
        error: 'INVALID_RESET_REQUEST',
        message: 'Token và mật khẩu mới tối thiểu 8 ký tự là bắt buộc.'
      });
    }
    const tokenHash = accountAuth.resetTokenHash(token);
    const validToken = await sqlModels.findValidPasswordResetToken(tokenHash);
    if (!validToken) {
      return send(res, 400, {
        error: 'INVALID_RESET_TOKEN',
        message: 'Liên kết khôi phục không hợp lệ, đã hết hạn hoặc đã được sử dụng.'
      });
    }
    const passwordHash = await accountAuth.hashPassword(password);
    const changed = await sqlModels.consumePasswordResetToken(tokenHash, passwordHash);
    if (!changed) {
      return send(res, 400, {
        error: 'INVALID_RESET_TOKEN',
        message: 'Liên kết khôi phục không hợp lệ, đã hết hạn hoặc đã được sử dụng.'
      });
    }
    return send(res, 200, { ok: true, message: 'Đã đổi mật khẩu thành công.' });
  }
  if (method === 'GET' && parts.join('/') === 'api/v1/areas') { const areas = await sqlModels.listAreas(); return send(res, 200, areas); }
  if (method === 'POST' && parts.join('/') === 'api/v1/location/resolve') {
    const coordinates = {
      lat: Number(body.lat),
      lng: Number(body.lng)
    };
    const knownAreas = [
      { id: 'hcm', lat: 10.8231, lng: 106.6297 },
      { id: 'hanoi', lat: 21.0278, lng: 105.8342 },
      { id: 'danang', lat: 16.0544, lng: 108.2022 }
    ];
    const hasCoordinates = Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng);
    const nearest = hasCoordinates
      ? knownAreas.reduce((best, candidate) => {
          const distance = Math.hypot(
            candidate.lat - coordinates.lat,
            candidate.lng - coordinates.lng
          );
          return distance < best.distance ? { candidate, distance } : best;
        }, { candidate: knownAreas[0], distance: Number.POSITIVE_INFINITY }).candidate
      : null;
    const areas = await sqlModels.listAreas();
          const area = areas.find((item) => item.id === body.areaId)
            || areas.find((item) => item.id === nearest?.id)
            || areas[0];
    return send(res, 200, {
      area,
      source: hasCoordinates ? 'gps' : body.areaId ? 'manual' : 'unresolved',
      coordinates: hasCoordinates ? coordinates : null
    });
  }
  if (method === 'GET' && parts.join('/') === 'api/v1/market/summary') {
    const areaId = url.searchParams.get('areaId') || 'hcm';
        const area = (await sqlModels.listAreas()).find(a => a.id === areaId) || (await sqlModels.listAreas())[0];
        const marketRows = await sqlModels.marketSummary(area.id);
        const productsAll = await sqlModels.listProducts({ areaId: area.id });
        const marketProducts = productsAll.filter(hasMarketProductPrice);
        const items = marketProducts.map(item => {
          const priceInfo = marketRows.find(m => m.productId === item.id) || { price: item.price, previous: item.price };
          const previousPrice = Number(priceInfo.previous) || Number(item.price) || 1;
          const trend = Number((((Number(priceInfo.price) - previousPrice) / previousPrice) * 100).toFixed(2));
          return { productId: item.id, name: item.name, price: priceInfo.price, previousPrice: priceInfo.previous, trend };
        });
        await sqlModels.recordMarketSnapshots(area.id, items);
        const viewer = await accountAuth.auth(req);
        if (viewer) {
          await sqlModels.notifyPriceMovements(viewer.id, area.id, items);
          await sqlModels.triggerPriceAlerts(viewer.id, area.id, items);
        }
        return send(res, 200, { area, updatedAt: new Date().toISOString(), source: 'backend-market-catalog', items });
  }
  if (method === 'GET' && parts.join('/') === 'api/v1/products') { const type = url.searchParams.get('type'); const q = (url.searchParams.get('q') || '').trim().toLowerCase(); const maxPrice = Number(url.searchParams.get('maxPrice') || 0); const areaId = url.searchParams.get('areaId') || 'hcm'; const filters = { type, q, maxPrice, areaId }; const products = await sqlModels.listProducts(filters); return send(res, 200, products); }
  if (method === 'GET' && parts.join('/') === 'api/v1/compare') {
    const ids = [...new Set((url.searchParams.get('productIds') || '').split(',').map((value) => value.trim()).filter(Boolean))];
    if (ids.length < 2 || ids.length > 3) return send(res, 422, { error: 'INVALID_COMPARE_COUNT', message: 'Cần so sánh từ 2 đến 3 sản phẩm.' });
    const areaId = url.searchParams.get('areaId') || 'hcm';
    const products = (await Promise.all(ids.map(id => sqlModels.getProductById(id, areaId)))).filter(Boolean);
    if (products.length !== ids.length) return send(res, 404, { error: 'PRODUCT_NOT_FOUND' });
    return send(res, 200, {
      products,
      fields: ['name', 'type', 'price', 'priceSource', 'retailReferencePrice', 'retailReferenceUrl', 'retailReferenceCheckedOn', 'retailReferenceAvailability', 'retailReferenceMatch', 'power', 'socket', 'ram', 'form', 'length', 'watts'],
      updatedAt: new Date().toISOString(),
      source: 'backend-market-catalog'
    });
  }
  if (method === 'GET' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'products' && parts[3]) { const item = await sqlModels.getProductById(parts[3]); return item ? send(res, 200, item) : send(res, 404, { error: 'PRODUCT_NOT_FOUND' }); }
  if (method === 'GET' && parts[0] === 'api' && parts[1] === 'v1' && parts[2] === 'prices') {
    const productId = url.searchParams.get('productId');
    const areaId = url.searchParams.get('areaId') || 'hcm';
    const period = ['day', 'month', 'year'].includes(url.searchParams.get('period')) ? url.searchParams.get('period') : 'day';
    const item = await sqlModels.getProductById(productId, areaId);
    if (!item) return send(res, 404, { error: 'PRODUCT_NOT_FOUND' });
    const marketRows = await sqlModels.marketSummary(areaId);
    const priceInfo = marketRows.find((row) => row.productId === item.id) || { price: item.price, previous: item.price };
    const changePercent = Number((((priceInfo.price - priceInfo.previous) / priceInfo.previous) * 100).toFixed(2));
    const hasMarketPrice = hasMarketProductPrice(item);
    if (hasMarketPrice) await sqlModels.recordMarketSnapshots(areaId, [{ productId, price: priceInfo.price }]);
    const history = hasMarketPrice ? await sqlModels.priceHistory(productId, areaId, period) : [];
    return send(res, 200, {
      productId,
      areaId,
      period,
      price: priceInfo.price,
      previousPrice: hasMarketPrice ? priceInfo.previous : null,
      changePercent: hasMarketPrice ? changePercent : null,
      priceSource: item.priceSource,
      updatedAt: new Date().toISOString(),
      history
    });
  }

  // Debug endpoint to inspect authenticated user
  if (method === 'GET' && parts.join('/') === 'api/v1/debug/me') {
    const dbgUser = await accountAuth.requireAuth(req, res);
    if (!dbgUser) return;
    return send(res, 200, accountAuth.publicUser(dbgUser));
  }
};
