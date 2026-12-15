require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const sql = require('mssql');

const baseUrl = String(process.env.PCBUILD_TEST_API_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const poolConfig = {
  server: process.env.MSSQL_SERVER,
  port: Number(process.env.MSSQL_PORT),
  user: process.env.MSSQL_USER,
  password: process.env.MSSQL_PASSWORD,
  database: process.env.MSSQL_DATABASE,
  options: {
    encrypt: String(process.env.MSSQL_ENCRYPT).toLowerCase() === 'true',
    trustServerCertificate: String(process.env.MSSQL_TRUST_SERVER_CERTIFICATE).toLowerCase() === 'true',
  },
  connectionTimeout: Number(process.env.MSSQL_CONNECTION_TIMEOUT || 10000),
  requestTimeout: Number(process.env.MSSQL_REQUEST_TIMEOUT || 30000),
};

async function main() {
  const pool = await new sql.ConnectionPool(poolConfig).connect();
  const users = [];
  const listingIds = [];
  const imageKeys = [];
  const offerIds = [];
  const postIds = [];
  const reportIds = [];
  const buildIds = [];
  let passed = false;
  try {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200, 'Backend phải trả health 200');
    const areas = await call('/api/v1/areas');
    assert.ok(areas.data.length > 0, 'SQL phải có ít nhất một khu vực');
    const areaId = areas.data[0].id;

    async function register(roleName) {
      const email = `${roleName}-${crypto.randomUUID()}@pcbuild.invalid`;
      const response = await call('/api/v1/auth/register', {
        method: 'POST',
        body: { name: `Test ${roleName}`, email, password: `PCBuild-Test-${crypto.randomBytes(12).toString('hex')}`, areaId },
      });
      assert.equal(response.status, 201, `Tạo tài khoản kiểm thử ${roleName}: ${response.data?.message || ''}`);
      const user = response.data.user;
      users.push(user.id);
      return { user, cookie: response.cookie };
    }

    const seller = await register('seller');
    const buyer = await register('buyer');
    const moderator = await register('moderator');
    await pool.request().input('id', sql.NVarChar(64), moderator.user.id)
      .query("UPDATE dbo.nguoi_dung SET vai_tro = N'moderator' WHERE ma_nguoi_dung = @id");
    const moderatorProfile = await call('/api/v1/auth/me', { cookie: moderator.cookie });
    assert.equal(moderatorProfile.data.role, 'moderator', 'Vai trò moderator phải đọc từ SQL');

    if (process.env.PCBUILD_TEST_LM_STUDIO === 'true') {
      const aiResponse = await call('/api/v1/ai/chat', {
        method: 'POST', cookie: seller.cookie,
        body: { messages: [{ role: 'user', content: 'Xin chào, hãy giới thiệu ngắn gọn PCBuild bằng tiếng Việt.' }] },
      });
      const answer = aiResponse.data?.choices?.[0]?.message?.content;
      assert.equal(aiResponse.status, 200, 'Backend phải kết nối LM Studio qua API chat');
      assert.ok(typeof answer === 'string' && answer.trim().length > 0, 'LM Studio phải trả câu trả lời');
      console.log('✓ Chat thật qua backend tới LM Studio hoạt động.');

      const scanImage = await fs.readFile(path.join(__dirname, '..', '..', 'web_cua_hang', 'public', 'images', 'gpu.webp'));
      const scanStartedAt = Date.now();
      const scanResponse = await call('/api/v1/ai/scan', {
        method: 'POST', cookie: seller.cookie,
        body: {
          imageBase64: scanImage.toString('base64'),
          imageMimeType: 'image/webp',
        },
      });
      assert.equal(scanResponse.status, 201, scanResponse.data?.message || 'LM Studio phải xử lý ảnh qua API scan');
      assert.ok(typeof scanResponse.data?.analysis === 'string' && scanResponse.data.analysis.trim().length > 0, 'Backend phải lưu kết quả nhận diện ảnh');
      assert.ok(['recognized', 'awaiting_confirmation', 'unrecognized'].includes(scanResponse.data?.status), 'Kết quả scan phải dùng trạng thái hợp lệ');
      console.log(`✓ LM Studio phân tích ảnh GPU mẫu qua backend trong ${((Date.now() - scanStartedAt) / 1000).toFixed(1)} giây.`);

      const buildResponse = await call('/api/v1/ai/generate-build', {
        method: 'POST', cookie: seller.cookie,
        body: { budget: 30_000_000, purpose: 'máy chơi game và làm việc', areaId },
      });
      assert.equal(buildResponse.status, 200, buildResponse.data?.message || 'Backend phải tạo cấu hình từ catalog SQL');
      assert.equal(Object.keys(buildResponse.data?.components || {}).length, 8, 'Cấu hình phải có đủ tám nhóm linh kiện');
      console.log('✓ Tạo cấu hình qua backend và catalog SQL hoạt động.');

      const fallbackResponse = await call('/api/v1/ai/generate-build', {
        method: 'POST', cookie: seller.cookie,
        body: { budget: 1, purpose: 'cấu hình PC gaming', areaId },
      });
      assert.equal(fallbackResponse.status, 422, 'Ngân sách bất khả thi phải bị từ chối');
      assert.equal(fallbackResponse.data?.error, 'NO_VALID_BUILD', 'LM Studio fallback phải từ chối khi không thể đủ tám linh kiện trong ngân sách');
      console.log('✓ AI Build fallback từ chối ngân sách không thể đáp ứng.');
    }

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZL8AAAAASUVORK5CYII=', 'base64');
    const uploadResponse = await fetch(`${baseUrl}/api/v1/marketplace/images`, {
      method: 'POST', body: png,
      headers: { cookie: seller.cookie, origin: baseUrl, 'content-type': 'image/png' },
    });
    const uploaded = await uploadResponse.json();
    assert.equal(uploadResponse.status, 201, uploaded.message || 'Tải ảnh lên SQL staging');
    imageKeys.push(uploaded.url.split('/').pop());

    const listingResponse = await call('/api/v1/marketplace/listings', {
      method: 'POST', cookie: seller.cookie,
      body: {
        title: 'Tin kiểm thử linh kiện PC', model: 'GPU Integration Test', category: 'gpu',
        condition: 'used', trade: 'sell', price: 1234567, areaId,
        description: 'Mô tả thử nghiệm để xác nhận tin đăng được lưu vào SQL Server.', imageIds: [uploaded.id],
      },
    });
    assert.equal(listingResponse.status, 201, listingResponse.data?.message || 'Tạo listing');
    const listingId = listingResponse.data.id;
    listingIds.push(listingId);
    assert.equal((await call(`/api/v1/marketplace/listings/${listingId}`)).status, 200, 'Tin đăng phải đọc công khai');
    const imageResponse = await fetch(`${baseUrl}${uploaded.url}`);
    assert.equal(imageResponse.status, 200, 'Ảnh tin đăng phải được phục vụ công khai sau khi tin mở');
    assert.equal(imageResponse.headers.get('content-type'), 'image/png');

    const saved = await call(`/api/v1/marketplace/listings/${listingId}/saved`, { method: 'PUT', cookie: buyer.cookie, body: { saved: true } });
    assert.equal(saved.status, 200, 'Lưu tin phải thành công');
    assert.ok((await call('/api/v1/marketplace/saved', { cookie: buyer.cookie })).data.includes(listingId));

    const offerResponse = await call(`/api/v1/marketplace/listings/${listingId}/offers`, {
      method: 'POST', cookie: buyer.cookie,
      body: { type: 'buy', amount: 1000000, message: 'Tôi muốn trao đổi về linh kiện này.' },
    });
    assert.equal(offerResponse.status, 201, offerResponse.data?.message || 'Tạo đề nghị');
    const offerId = offerResponse.data.id;
    offerIds.push(offerId);
    assert.equal(offerResponse.data.messages.length, 1, 'Lời nhắn mở đầu phải được lưu');
    assert.equal((await call('/api/v1/marketplace/offers', { cookie: seller.cookie })).data[0].id, offerId, 'Hộp thư người bán phải thấy đề nghị');
    assert.equal((await call('/api/v1/marketplace/offers', { cookie: moderator.cookie })).data.length, 0, 'Người thứ ba không được đọc hội thoại');
    assert.equal((await call(`/api/v1/marketplace/offers/${offerId}/messages`, { method: 'POST', cookie: seller.cookie, body: { text: 'Cảm ơn, mình còn giữ hóa đơn.' } })).status, 201);
    assert.equal((await call(`/api/v1/marketplace/offers/${offerId}/counter-offer`, { method: 'PATCH', cookie: seller.cookie, body: { amount: 1100000 } })).status, 200);
    assert.equal((await call(`/api/v1/marketplace/offers/${offerId}/status`, { method: 'PATCH', cookie: seller.cookie, body: { status: 'accepted' } })).status, 200);
    assert.equal((await call(`/api/v1/marketplace/offers/${offerId}/messages`, { method: 'POST', cookie: buyer.cookie, body: { text: 'Tin nhắn sau khi chấp nhận.' } })).status, 409, 'Cuộc trao đổi đã kết thúc phải khóa tin nhắn');

    const postResponse = await call('/api/v1/community/posts', {
      method: 'POST', cookie: seller.cookie,
      body: { title: 'Bài kiểm thử cộng đồng PCBuild', topic: 'Kinh nghiệm', body: 'Nội dung thử nghiệm kiểm tra bài viết được lưu trong SQL và hiển thị cho cộng đồng.' },
    });
    assert.equal(postResponse.status, 201, postResponse.data?.message || 'Tạo bài viết');
    const postId = postResponse.data.id;
    postIds.push(postId);
    assert.equal((await call(`/api/v1/community/posts/${postId}/comments`, { method: 'POST', cookie: buyer.cookie, body: { text: 'Bình luận kiểm thử hợp lệ.' } })).status, 201);
    assert.equal((await call(`/api/v1/community/posts/${postId}/like`, { method: 'PUT', cookie: buyer.cookie, body: { liked: true } })).status, 200);
    assert.ok((await call(`/api/v1/community/posts/${postId}`)).data.comments.length === 1, 'Bình luận phải hiển thị ở bài viết');

    const reportResponse = await call('/api/v1/content-reports', {
      method: 'POST', cookie: buyer.cookie,
      body: { targetId: listingId, targetType: 'listing', title: listingResponse.data.title, reason: 'Thông tin chưa chính xác', detail: 'Báo cáo tích hợp để xác minh điều phối.' },
    });
    assert.equal(reportResponse.status, 201, reportResponse.data?.message || 'Tạo báo cáo');
    const reportId = reportResponse.data.id;
    reportIds.push(reportId);
    assert.equal((await call('/api/v1/moderation/reports?status=pending', { cookie: moderator.cookie })).data[0].id, reportId);
    const hidden = await call(`/api/v1/moderation/reports/${reportId}`, { method: 'PATCH', cookie: moderator.cookie, body: { action: 'hide', reason: 'Ẩn trong kiểm thử tích hợp.' } });
    assert.equal(hidden.status, 200, hidden.data?.message || 'Ẩn tin được báo cáo');
    assert.equal((await call(`/api/v1/marketplace/listings/${listingId}`)).status, 404, 'Tin ẩn không được hiển thị công khai');
    const restoreReport = await call('/api/v1/content-reports', {
      method: 'POST', cookie: buyer.cookie,
      body: { targetId: listingId, targetType: 'listing', title: listingResponse.data.title, reason: 'Thông tin chưa chính xác', detail: 'Báo cáo thứ hai để xác nhận khôi phục.' },
    });
    assert.equal(restoreReport.status, 201);
    reportIds.push(restoreReport.data.id);
    const restored = await call(`/api/v1/moderation/reports/${restoreReport.data.id}`, { method: 'PATCH', cookie: moderator.cookie, body: { action: 'restore', reason: 'Khôi phục sau kiểm thử.' } });
    assert.equal(restored.status, 200, restored.data?.message || 'Khôi phục được nội dung');
    assert.equal((await call(`/api/v1/marketplace/listings/${listingId}`)).status, 200, 'Tin phải còn sau khi ẩn');

    const buildResponse = await call('/api/v1/builds', { method: 'POST', cookie: seller.cookie, body: { name: 'Build kiểm thử chia sẻ', budget: 15000000, areaId } });
    assert.equal(buildResponse.status, 201, buildResponse.data?.message || 'Tạo cấu hình');
    const buildId = buildResponse.data.id;
    buildIds.push(buildId);
    const shareResponse = await call(`/api/v1/builds/${buildId}/share`, { method: 'POST', cookie: seller.cookie, body: { confirmed: true } });
    assert.equal(shareResponse.status, 201, shareResponse.data?.message || 'Tạo snapshot chia sẻ');
    const token = shareResponse.data.token;
    assert.equal((await call(`/api/v1/shared-builds/${token}`)).status, 200, 'Liên kết snapshot phải công khai');
    assert.equal((await call(`/api/v1/builds/${buildId}/shares`, { method: 'DELETE', cookie: seller.cookie })).status, 204, 'Chủ sở hữu có thể thu hồi link');
    assert.equal((await call(`/api/v1/shared-builds/${token}`)).status, 404, 'Liên kết thu hồi không còn truy cập được');

    const forbiddenWrite = await call(`/api/v1/marketplace/listings/${listingId}/saved`, { method: 'PUT', cookie: buyer.cookie, origin: 'https://attacker.invalid', body: { saved: false } });
    assert.equal(forbiddenWrite.status, 401, 'Cookie phải từ chối Origin khác');
    passed = true;
    console.log('Marketplace SQL integration passed: auth, image upload, listings, saves, private offers/messages, community, moderation, build snapshots, CSRF.');
  } finally {
    try {
      for (const [i, userId] of users.entries()) {
        const rows = await pool.request().input('id', sql.NVarChar(64), userId)
          .query('SELECT khoa_luu_tru AS storageKey FROM dbo.anh_tin_dang WHERE ma_nguoi_tai = @id');
        for (const row of rows.recordset) imageKeys.push(row.storageKey);
      }
    } catch { /* Báo lỗi gốc, việc dọn file best-effort. */ }
    try {
      for (const imageKey of new Set(imageKeys)) await fs.unlink(path.join(__dirname, '..', 'storage', 'marketplace', imageKey)).catch(() => {});
      for (const buildId of buildIds) {
        await pool.request().input('id', sql.NVarChar(64), buildId).query('DELETE FROM dbo.cau_hinh WHERE ma_cau_hinh = @id');
      }
      for (const offerId of offerIds) {
        await pool.request().input('id', sql.NVarChar(64), offerId).query('DELETE FROM dbo.de_nghi WHERE ma_de_nghi = @id');
      }
      for (const postId of postIds) {
        await pool.request().input('id', sql.NVarChar(64), postId).query("DELETE FROM dbo.noi_dung WHERE ma_noi_dung_cha = @id AND loai_noi_dung = N'comment'; DELETE FROM dbo.noi_dung WHERE ma_noi_dung = @id");
      }
      for (const reportId of reportIds) {
        await pool.request().input('id', sql.NVarChar(64), reportId).query('DELETE FROM dbo.bao_cao_noi_dung WHERE ma_bao_cao = @id');
      }
      for (const listingId of listingIds) {
        await pool.request().input('id', sql.NVarChar(64), listingId).query("DELETE FROM dbo.tuong_tac WHERE ma_doi_tuong = @id; DELETE FROM dbo.anh_tin_dang WHERE ma_tin_dang = @id; DELETE FROM dbo.noi_dung WHERE ma_noi_dung = @id AND loai_noi_dung=N'listing'");
      }
      for (const userId of users) {
        await pool.request().input('id', sql.NVarChar(64), userId).query("DELETE FROM dbo.tuong_tac WHERE ma_nguoi_dung = @id; DELETE FROM dbo.anh_tin_dang WHERE ma_nguoi_tai = @id; DELETE FROM dbo.bao_cao_noi_dung WHERE ma_nguoi_bao_cao = @id OR ma_dieu_phoi_vien = @id; DELETE FROM dbo.nguoi_dung WHERE ma_nguoi_dung = @id");
      }
    } catch (error) {
      if (passed) throw error;
      console.error('Synthetic-data cleanup failed:', error.code || error.name || 'Error');
      process.exitCode = 1;
    }
    await pool.close();
  }
}

async function call(route, options = {}) {
  const method = options.method || 'GET';
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(method !== 'GET' ? { origin: options.origin || baseUrl } : {}),
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  const cookie = response.headers.get('set-cookie')?.split(';')[0];
  return { status: response.status, data, cookie };
}

main().catch((error) => {
  if (process.env.PCBUILD_TEST_VERBOSE === 'true') {
    console.error(error.stack || error.message);
  } else {
    console.error('Marketplace SQL integration failed:', error.code || error.name || 'Error');
  }
  process.exitCode = 1;
});
