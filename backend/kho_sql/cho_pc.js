const { sql, getPool } = require('./ket_noi');

const terminalOfferStates = new Set(['accepted', 'rejected', 'closed']);

function bindId(request, name, value) {
  return request.input(name, sql.NVarChar(64), value);
}

async function listMarketplaceListings(filters = {}) {
  const pool = await getPool();
  const request = pool.request()
    .input('q', sql.NVarChar(160), filters.q || null)
    .input('category', sql.NVarChar(24), filters.category || null)
    .input('condition', sql.NVarChar(12), filters.condition || null)
    .input('trade', sql.NVarChar(12), filters.trade || null)
    .input('areaId', sql.NVarChar(16), filters.areaId || null)
    .input('minPrice', sql.BigInt, filters.minPrice ?? null)
    .input('maxPrice', sql.BigInt, filters.maxPrice ?? null)
    .input('limit', sql.Int, Math.min(50, Math.max(1, Number(filters.limit) || 24)))
    .input('offset', sql.Int, Math.max(0, Number(filters.offset) || 0));
  const result = await request.query(`
    SELECT l.ma_tin_dang AS id, l.ma_nguoi_dung AS ownerId, l.ma_linh_kien AS catalog,
           l.nhom_linh_kien AS category, l.tieu_de AS title, l.model,
           l.tinh_trang_hang AS condition, l.loai_giao_dich AS trade,
           l.gia_chao AS price, l.ma_khu_vuc AS areaId, a.ten_khu_vuc AS area,
           l.mo_ta AS description, l.trang_thai AS status,
           l.trang_thai_truoc_khi_an AS moderationPreviousStatus,
           l.tao_luc AS createdAt, l.cap_nhat_luc AS updatedAt,
           u.ten AS sellerName, u.email AS sellerEmail, u.gioi_thieu AS sellerBio,
           CAST((SELECT TOP (6) i.khoa_luu_tru AS storageKey, i.mime_type AS contentType,
                        i.kich_thuoc AS size
                 FROM dbo.anh_tin_dang i
                 WHERE i.ma_tin_dang = l.ma_tin_dang
                 ORDER BY i.tao_luc, i.ma_anh
                 FOR JSON PATH) AS NVARCHAR(MAX)) AS imagesJson
    FROM dbo.tin_dang l
    JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = l.ma_nguoi_dung
    JOIN dbo.khu_vuc a ON a.ma_khu_vuc = l.ma_khu_vuc
    WHERE l.trang_thai = N'open'
      AND (@q IS NULL OR l.tieu_de LIKE N'%' + @q + N'%' OR l.model LIKE N'%' + @q + N'%' OR l.mo_ta LIKE N'%' + @q + N'%')
      AND (@category IS NULL OR l.nhom_linh_kien = @category)
      AND (@condition IS NULL OR l.tinh_trang_hang = @condition)
      AND (@trade IS NULL OR l.loai_giao_dich = @trade)
      AND (@areaId IS NULL OR l.ma_khu_vuc = @areaId)
      AND (@minPrice IS NULL OR l.gia_chao >= @minPrice)
      AND (@maxPrice IS NULL OR l.gia_chao <= @maxPrice)
    ORDER BY l.tao_luc DESC, l.ma_tin_dang
    OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
  `);
  return result.recordset;
}

async function getMarketplaceListing(id, viewerId = null, includeHidden = false) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar(64), id)
    .input('viewerId', sql.NVarChar(64), viewerId)
    .input('includeHidden', sql.Bit, Boolean(includeHidden))
    .query(`
      SELECT l.ma_tin_dang AS id, l.ma_nguoi_dung AS ownerId, l.ma_linh_kien AS catalog,
             l.nhom_linh_kien AS category, l.tieu_de AS title, l.model,
             l.tinh_trang_hang AS condition, l.loai_giao_dich AS trade,
             l.gia_chao AS price, l.ma_khu_vuc AS areaId, a.ten_khu_vuc AS area,
             l.mo_ta AS description, l.trang_thai AS status,
             l.trang_thai_truoc_khi_an AS moderationPreviousStatus,
             l.tao_luc AS createdAt, l.cap_nhat_luc AS updatedAt,
             u.ten AS sellerName, u.email AS sellerEmail, u.gioi_thieu AS sellerBio,
             CAST((SELECT TOP (6) i.khoa_luu_tru AS storageKey, i.mime_type AS contentType,
                          i.kich_thuoc AS size
                   FROM dbo.anh_tin_dang i
                   WHERE i.ma_tin_dang = l.ma_tin_dang
                   ORDER BY i.tao_luc, i.ma_anh
                   FOR JSON PATH) AS NVARCHAR(MAX)) AS imagesJson
      FROM dbo.tin_dang l
      JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = l.ma_nguoi_dung
      JOIN dbo.khu_vuc a ON a.ma_khu_vuc = l.ma_khu_vuc
      WHERE l.ma_tin_dang = @id
        AND (l.trang_thai <> N'hidden' OR l.ma_nguoi_dung = @viewerId OR @includeHidden = 1);
    `);
  return result.recordset[0] || null;
}

async function listMarketplaceListingsByOwner(userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('userId', sql.NVarChar(64), userId)
    .query(`
      SELECT l.ma_tin_dang AS id, l.ma_nguoi_dung AS ownerId, l.ma_linh_kien AS catalog,
             l.nhom_linh_kien AS category, l.tieu_de AS title, l.model,
             l.tinh_trang_hang AS condition, l.loai_giao_dich AS trade,
             l.gia_chao AS price, l.ma_khu_vuc AS areaId, a.ten_khu_vuc AS area,
             l.mo_ta AS description, l.trang_thai AS status,
             l.trang_thai_truoc_khi_an AS moderationPreviousStatus,
             l.tao_luc AS createdAt, l.cap_nhat_luc AS updatedAt,
             u.ten AS sellerName, u.email AS sellerEmail, u.gioi_thieu AS sellerBio,
             CAST((SELECT TOP (6) i.khoa_luu_tru AS storageKey, i.mime_type AS contentType,
                          i.kich_thuoc AS size
                   FROM dbo.anh_tin_dang i
                   WHERE i.ma_tin_dang = l.ma_tin_dang
                   ORDER BY i.tao_luc, i.ma_anh
                   FOR JSON PATH) AS NVARCHAR(MAX)) AS imagesJson
      FROM dbo.tin_dang l
      JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = l.ma_nguoi_dung
      JOIN dbo.khu_vuc a ON a.ma_khu_vuc = l.ma_khu_vuc
      WHERE l.ma_nguoi_dung = @userId
      ORDER BY l.cap_nhat_luc DESC;
    `);
  return result.recordset;
}

async function createMarketplaceListing(listing) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const request = new sql.Request(transaction)
      .input('id', sql.NVarChar(64), listing.id)
      .input('ownerId', sql.NVarChar(64), listing.ownerId)
      .input('catalog', sql.NVarChar(32), listing.catalog || null)
      .input('areaId', sql.NVarChar(16), listing.areaId)
      .input('category', sql.NVarChar(24), listing.category)
      .input('title', sql.NVarChar(160), listing.title)
      .input('model', sql.NVarChar(160), listing.model)
      .input('condition', sql.NVarChar(12), listing.condition)
      .input('trade', sql.NVarChar(12), listing.trade)
      .input('price', sql.BigInt, listing.price)
      .input('description', sql.NVarChar(3000), listing.description)
      .input('dataJson', sql.NVarChar(sql.MAX), JSON.stringify({
        catalog: listing.catalog || null,
        category: listing.category,
        title: listing.title,
        model: listing.model,
        condition: listing.condition,
        trade: listing.trade,
        price: listing.price,
        description: listing.description,
        images: [],
      }));
    await request.query(`
      INSERT INTO dbo.noi_dung
        (ma_noi_dung, ma_tac_gia, loai_noi_dung, ma_khu_vuc, trang_thai, du_lieu_json)
      VALUES
        (@id, @ownerId, N'listing', @areaId, N'open', @dataJson);
    `);

    const imageIds = [...new Set(listing.imageIds || [])];
    if (!imageIds.length || imageIds.length > 6) {
      const error = new Error('Tin đăng cần từ 1 đến 6 ảnh đã tải lên.');
      error.statusCode = 422;
      throw error;
    }
    const imageRequest = new sql.Request(transaction).input('listingId', sql.NVarChar(64), listing.id)
      .input('ownerId', sql.NVarChar(64), listing.ownerId);
    const imageParams = imageIds.map((imageId, index) => {
      const name = `image${index}`;
      imageRequest.input(name, sql.NVarChar(64), imageId);
      return `@${name}`;
    });
    const attached = await imageRequest.query(`
      UPDATE dbo.anh_tin_dang
      SET ma_tin_dang = @listingId, het_han_luc = NULL
      WHERE ma_nguoi_tai = @ownerId AND ma_tin_dang IS NULL
        AND het_han_luc > SYSUTCDATETIME() AND ma_anh IN (${imageParams.join(', ')});
      SELECT @@ROWCOUNT AS attachedCount;
    `);
    if (Number(attached.recordset[0]?.attachedCount) !== imageIds.length) {
      const error = new Error('Một hoặc nhiều ảnh đã hết hạn hoặc không thuộc tài khoản này.');
      error.statusCode = 422;
      throw error;
    }
    await transaction.commit();
  } catch (error) {
    if (transaction._aborted !== true) await transaction.rollback().catch(() => {});
    throw error;
  }
  return getMarketplaceListing(listing.id, listing.ownerId);
}

async function updateMarketplaceListing(id, ownerId, status) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar(64), id)
    .input('ownerId', sql.NVarChar(64), ownerId)
    .input('status', sql.NVarChar(12), status)
    .query(`UPDATE dbo.noi_dung
            SET trang_thai = @status, cap_nhat_luc = SYSUTCDATETIME()
            WHERE ma_noi_dung = @id AND ma_tac_gia = @ownerId AND loai_noi_dung=N'listing'
              AND trang_thai <> N'hidden';
            SELECT @@ROWCOUNT AS changed;`);
  if (Number(result.recordset[0]?.changed) < 1) return null;
  return getMarketplaceListing(id, ownerId);
}

async function createStagedListingImage(image) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar(64), image.id)
    .input('ownerId', sql.NVarChar(64), image.ownerId)
    .input('key', sql.NVarChar(100), image.storageKey)
    .input('mime', sql.NVarChar(32), image.contentType)
    .input('size', sql.Int, image.size)
    .input('expiresAt', sql.DateTime2(3), image.expiresAt)
    .query(`INSERT INTO dbo.anh_tin_dang (ma_anh, ma_nguoi_tai, khoa_luu_tru, mime_type, kich_thuoc, het_han_luc)
            VALUES (@id, @ownerId, @key, @mime, @size, @expiresAt);`);
  return image;
}

async function getStagedListingImage(id, ownerId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar(64), id)
    .input('ownerId', sql.NVarChar(64), ownerId)
    .query(`SELECT ma_anh AS id, khoa_luu_tru AS storageKey
            FROM dbo.anh_tin_dang
            WHERE ma_anh = @id AND ma_nguoi_tai = @ownerId AND ma_tin_dang IS NULL`);
  return result.recordset[0] || null;
}

async function deleteStagedListingImage(id, ownerId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar(64), id)
    .input('ownerId', sql.NVarChar(64), ownerId)
    .query(`DELETE FROM dbo.anh_tin_dang
            OUTPUT deleted.khoa_luu_tru AS storageKey
            WHERE ma_anh = @id AND ma_nguoi_tai = @ownerId AND ma_tin_dang IS NULL;
            `);
  return result.recordset[0] || null;
}

async function cleanupExpiredStagedListingImages() {
  const pool = await getPool();
  const result = await pool.request().query(`DELETE FROM dbo.anh_tin_dang
    OUTPUT deleted.khoa_luu_tru AS storageKey
    WHERE ma_tin_dang IS NULL AND het_han_luc IS NOT NULL AND het_han_luc <= SYSUTCDATETIME()`);
  return result.recordset.map((row) => row.storageKey);
}

async function findPublicListingImage(storageKey) {
  const pool = await getPool();
  const result = await pool.request()
    .input('key', sql.NVarChar(100), storageKey)
    .query(`SELECT i.khoa_luu_tru AS storageKey, i.mime_type AS contentType, i.kich_thuoc AS size
            FROM dbo.anh_tin_dang i
            JOIN dbo.tin_dang l ON l.ma_tin_dang = i.ma_tin_dang
            WHERE i.khoa_luu_tru = @key AND l.trang_thai <> N'hidden'`);
  return result.recordset[0] || null;
}

async function listSavedListingIds(userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('userId', sql.NVarChar(64), userId)
    .query(`SELECT ma_doi_tuong AS id FROM dbo.tuong_tac
            WHERE ma_nguoi_dung = @userId AND loai_doi_tuong = N'listing' AND loai_tuong_tac = N'saved'`);
  return result.recordset.map((row) => row.id);
}

async function listLikedPostIds(userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('userId', sql.NVarChar(64), userId)
    .query("SELECT ma_doi_tuong AS id FROM dbo.tuong_tac WHERE ma_nguoi_dung = @userId AND loai_doi_tuong = N'post' AND loai_tuong_tac = N'like'");
  return result.recordset.map((row) => row.id);
}

async function setSavedListing(userId, listingId, saved, interactionId) {
  const pool = await getPool();
  if (saved) {
    const listing = await pool.request()
      .input('listingId', sql.NVarChar(64), listingId)
      .query("SELECT ma_tin_dang AS id FROM dbo.tin_dang WHERE ma_tin_dang = @listingId AND trang_thai = N'open'");
    if (!listing.recordset[0]) return false;
    await pool.request()
      .input('id', sql.NVarChar(64), interactionId)
      .input('userId', sql.NVarChar(64), userId)
      .input('listingId', sql.NVarChar(64), listingId)
      .query(`IF NOT EXISTS (SELECT 1 FROM dbo.tuong_tac WHERE ma_nguoi_dung = @userId
                             AND loai_doi_tuong = N'listing' AND ma_doi_tuong = @listingId AND loai_tuong_tac = N'saved')
                INSERT INTO dbo.tuong_tac (ma_tuong_tac, ma_nguoi_dung, loai_doi_tuong, ma_doi_tuong, loai_tuong_tac)
                VALUES (@id, @userId, N'listing', @listingId, N'saved');`);
  } else {
    await pool.request()
      .input('userId', sql.NVarChar(64), userId)
      .input('listingId', sql.NVarChar(64), listingId)
      .query("DELETE FROM dbo.tuong_tac WHERE ma_nguoi_dung = @userId AND loai_doi_tuong = N'listing' AND ma_doi_tuong = @listingId AND loai_tuong_tac = N'saved'");
  }
  return true;
}

async function listMarketplaceOffersByUser(userId, offerId = null) {
  const pool = await getPool();
  const offersResult = await pool.request()
    .input('userId', sql.NVarChar(64), userId)
    .input('offerId', sql.NVarChar(64), offerId)
    .query(`SELECT o.ma_de_nghi AS id, o.ma_tin_dang AS listingId, o.ma_nguoi_gui AS buyerId,
                   l.ma_nguoi_dung AS sellerId, l.tieu_de AS listingTitle, l.model AS listingModel,
                   l.gia_chao AS listingPrice, l.loai_giao_dich AS listingTrade,
                   o.loai_de_nghi AS offerType, o.gia_de_nghi AS amount,
                   o.noi_dung_doi AS tradeDetails, o.trang_thai AS status,
                   o.tao_luc AS createdAt, o.cap_nhat_luc AS updatedAt,
                   buyer.ten AS buyerName, buyer.gioi_thieu AS buyerBio,
                   seller.ten AS sellerName, seller.gioi_thieu AS sellerBio
            FROM dbo.de_nghi o
            JOIN dbo.tin_dang l ON l.ma_tin_dang = o.ma_tin_dang
            JOIN dbo.nguoi_dung buyer ON buyer.ma_nguoi_dung = o.ma_nguoi_gui
            JOIN dbo.nguoi_dung seller ON seller.ma_nguoi_dung = l.ma_nguoi_dung
            WHERE (o.ma_nguoi_gui = @userId OR l.ma_nguoi_dung = @userId)
              AND (@offerId IS NULL OR o.ma_de_nghi = @offerId)
            ORDER BY o.cap_nhat_luc DESC`);
  const offers = offersResult.recordset;
  if (!offers.length) return offers;
  const messageRequest = pool.request();
  const params = offers.map((offer, index) => {
    const name = `offer${index}`;
    bindId(messageRequest, name, offer.id);
    return `@${name}`;
  });
  const messages = await messageRequest.query(`SELECT m.ma_tin_nhan AS id, m.ma_de_nghi AS offerId,
                   m.ma_nguoi_gui AS senderId, m.noi_dung AS text, m.tao_luc AS createdAt,
                   u.ten AS senderName
            FROM dbo.de_nghi_tin_nhan m
            JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = m.ma_nguoi_gui
            WHERE m.ma_de_nghi IN (${params.join(', ')})
            ORDER BY m.tao_luc, m.ma_tin_nhan`);
  const grouped = new Map(offers.map((offer) => [offer.id, []]));
  for (const message of messages.recordset) grouped.get(message.offerId)?.push(message);
  return offers.map((offer) => ({ ...offer, messages: grouped.get(offer.id) || [] }));
}

async function getMarketplaceOffer(id, userId) {
  const offers = await listMarketplaceOffersByUser(userId, id);
  return offers.find((offer) => offer.id === id) || null;
}

async function createMarketplaceOffer(offer) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const listingResult = await new sql.Request(transaction)
      .input('listingId', sql.NVarChar(64), offer.listingId)
      .query("SELECT ma_nguoi_dung AS ownerId FROM dbo.tin_dang WITH (UPDLOCK, HOLDLOCK) WHERE ma_tin_dang = @listingId AND trang_thai = N'open'");
    const listing = listingResult.recordset[0];
    if (!listing) {
      const error = new Error('Tin đăng không còn mở.');
      error.statusCode = 409;
      throw error;
    }
    if (listing.ownerId === offer.buyerId) {
      const error = new Error('Không thể gửi đề nghị cho tin đăng của chính bạn.');
      error.statusCode = 403;
      throw error;
    }
    await new sql.Request(transaction)
      .input('id', sql.NVarChar(64), offer.id)
      .input('listingId', sql.NVarChar(64), offer.listingId)
      .input('buyerId', sql.NVarChar(64), offer.buyerId)
      .input('type', sql.NVarChar(12), offer.type)
      .input('amount', sql.BigInt, offer.amount)
      .input('tradeDetails', sql.NVarChar(500), offer.tradeDetails || null)
      .query(`INSERT INTO dbo.de_nghi (ma_de_nghi, ma_tin_dang, ma_nguoi_gui, loai_de_nghi, gia_de_nghi, noi_dung_doi)
              VALUES (@id, @listingId, @buyerId, @type, @amount, @tradeDetails)`);
    if (offer.message) {
      const messageJson = JSON.stringify({
        id: offer.messageId,
        senderId: offer.buyerId,
        text: offer.message,
        createdAt: new Date().toISOString(),
      });
      await new sql.Request(transaction)
        .input('offerId', sql.NVarChar(64), offer.id)
        .input('messageJson', sql.NVarChar(sql.MAX), messageJson)
        .query(`UPDATE dbo.de_nghi
                SET tin_nhan_json = JSON_MODIFY(tin_nhan_json, 'append $', JSON_QUERY(@messageJson))
                WHERE ma_de_nghi = @offerId`);
    }
    await transaction.commit();
  } catch (error) {
    await transaction.rollback().catch(() => {});
    throw error;
  }
  return getMarketplaceOffer(offer.id, offer.buyerId);
}

async function addMarketplaceMessage(message) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const offerResult = await new sql.Request(transaction)
      .input('offerId', sql.NVarChar(64), message.offerId)
      .input('userId', sql.NVarChar(64), message.senderId)
      .query(`SELECT o.trang_thai AS status
              FROM dbo.de_nghi o
              JOIN dbo.tin_dang l ON l.ma_tin_dang = o.ma_tin_dang
              WHERE o.ma_de_nghi = @offerId AND (o.ma_nguoi_gui = @userId OR l.ma_nguoi_dung = @userId)`);
    const offer = offerResult.recordset[0];
    if (!offer) {
      const error = new Error('Không tìm thấy cuộc trao đổi.');
      error.statusCode = 404;
      throw error;
    }
    if (terminalOfferStates.has(offer.status)) {
      const error = new Error('Cuộc trao đổi đã kết thúc.');
      error.statusCode = 409;
      throw error;
    }
    await new sql.Request(transaction)
      .input('id', sql.NVarChar(64), message.offerId)
      .input('messageJson', sql.NVarChar(sql.MAX), JSON.stringify({
        id: message.id,
        senderId: message.senderId,
        text: message.text,
        createdAt: new Date().toISOString(),
      }))
      .query(`UPDATE dbo.de_nghi
              SET tin_nhan_json = JSON_MODIFY(tin_nhan_json, 'append $', JSON_QUERY(@messageJson)),
                  trang_thai = CASE WHEN trang_thai = N'new' THEN N'exchanging' ELSE trang_thai END,
                  cap_nhat_luc = SYSUTCDATETIME()
              WHERE ma_de_nghi = @id`);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback().catch(() => {});
    throw error;
  }
  return getMarketplaceOffer(message.offerId, message.senderId);
}

async function updateMarketplaceOfferAmount({ id, userId, amount, messageId, text }) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const result = await new sql.Request(transaction)
      .input('id', sql.NVarChar(64), id)
      .input('userId', sql.NVarChar(64), userId)
      .query(`SELECT o.trang_thai AS status
              FROM dbo.de_nghi o WITH (UPDLOCK, HOLDLOCK)
              JOIN dbo.tin_dang l ON l.ma_tin_dang = o.ma_tin_dang
              WHERE o.ma_de_nghi = @id AND (o.ma_nguoi_gui = @userId OR l.ma_nguoi_dung = @userId)`);
    const offer = result.recordset[0];
    if (!offer) {
      const error = new Error('Không tìm thấy cuộc trao đổi.');
      error.statusCode = 404;
      throw error;
    }
    if (terminalOfferStates.has(offer.status)) {
      const error = new Error('Cuộc trao đổi đã kết thúc.');
      error.statusCode = 409;
      throw error;
    }
    await new sql.Request(transaction)
      .input('id', sql.NVarChar(64), id)
      .input('amount', sql.BigInt, amount)
      .input('messageId', sql.NVarChar(64), messageId)
      .input('userId', sql.NVarChar(64), userId)
      .input('text', sql.NVarChar(2000), text)
      .query(`UPDATE dbo.de_nghi SET gia_de_nghi = @amount, trang_thai = N'exchanging', cap_nhat_luc = SYSUTCDATETIME()
              WHERE ma_de_nghi = @id;
              UPDATE dbo.de_nghi
              SET tin_nhan_json = JSON_MODIFY(tin_nhan_json, 'append $', JSON_QUERY(
                (SELECT @messageId AS id,@userId AS senderId,@text AS text,SYSUTCDATETIME() AS createdAt
                 FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)))
              WHERE ma_de_nghi = @id;`);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback().catch(() => {});
    throw error;
  }
  return getMarketplaceOffer(id, userId);
}

async function updateMarketplaceOfferStatus(id, userId, status) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar(64), id)
    .input('userId', sql.NVarChar(64), userId)
    .input('status', sql.NVarChar(16), status)
    .query(`UPDATE o
            SET trang_thai = @status, cap_nhat_luc = SYSUTCDATETIME()
            FROM dbo.de_nghi o
            JOIN dbo.tin_dang l ON l.ma_tin_dang = o.ma_tin_dang
            WHERE o.ma_de_nghi = @id
              AND ((@status IN (N'accepted', N'rejected') AND l.ma_nguoi_dung = @userId)
                OR (@status = N'closed' AND (o.ma_nguoi_gui = @userId OR l.ma_nguoi_dung = @userId)))
              AND o.trang_thai NOT IN (N'accepted', N'rejected', N'closed');
            SELECT @@ROWCOUNT AS changed;`);
  if (!Number(result.recordset[0]?.changed)) return null;
  return getMarketplaceOffer(id, userId);
}

async function listCommunityPosts({ query = '', topic = '', limit = 30, offset = 0 } = {}) {
  const pool = await getPool();
  const result = await pool.request()
    .input('q', sql.NVarChar(180), query || null)
    .input('topic', sql.NVarChar(80), topic || null)
    .input('limit', sql.Int, Math.min(50, Math.max(1, Number(limit) || 30)))
    .input('offset', sql.Int, Math.max(0, Number(offset) || 0))
    .query(`SELECT p.ma_noi_dung AS id, p.ma_tac_gia AS authorId, p.chu_de AS topic,
                   p.tieu_de AS title, p.noi_dung AS body, p.an AS hidden,
                   p.tao_luc AS createdAt, u.ten AS authorName, u.gioi_thieu AS authorBio,
                   (SELECT COUNT_BIG(*) FROM dbo.noi_dung_cong_dong c
                    WHERE c.ma_bai_viet = p.ma_noi_dung AND c.loai_noi_dung = N'comment' AND c.an = 0) AS commentCount,
                   (SELECT COUNT_BIG(*) FROM dbo.tuong_tac t
                    WHERE t.loai_doi_tuong = N'post' AND t.ma_doi_tuong = p.ma_noi_dung AND t.loai_tuong_tac = N'like') AS likes
            FROM dbo.noi_dung_cong_dong p
            JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = p.ma_tac_gia
            WHERE p.loai_noi_dung = N'post' AND p.an = 0
              AND (@q IS NULL OR p.tieu_de LIKE N'%' + @q + N'%' OR p.noi_dung LIKE N'%' + @q + N'%')
              AND (@topic IS NULL OR p.chu_de = @topic)
            ORDER BY p.tao_luc DESC, p.ma_noi_dung
            OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`);
  return result.recordset;
}

async function listCommunityPostsByAuthor(userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('userId', sql.NVarChar(64), userId)
    .query(`SELECT p.ma_noi_dung AS id, p.ma_tac_gia AS authorId, p.chu_de AS topic,
                   p.tieu_de AS title, p.noi_dung AS body, p.an AS hidden, p.tao_luc AS createdAt,
                   u.ten AS authorName, u.gioi_thieu AS authorBio,
                   (SELECT COUNT_BIG(*) FROM dbo.noi_dung_cong_dong c
                    WHERE c.ma_bai_viet = p.ma_noi_dung AND c.loai_noi_dung = N'comment' AND c.an = 0) AS commentCount,
                   (SELECT COUNT_BIG(*) FROM dbo.tuong_tac t
                    WHERE t.loai_doi_tuong = N'post' AND t.ma_doi_tuong = p.ma_noi_dung AND t.loai_tuong_tac = N'like') AS likes
            FROM dbo.noi_dung_cong_dong p
            JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = p.ma_tac_gia
            WHERE p.loai_noi_dung = N'post' AND p.ma_tac_gia = @userId
            ORDER BY p.tao_luc DESC`);
  return result.recordset;
}

async function getCommunityPost(id, viewerId = null, includeHidden = false) {
  const pool = await getPool();
  const postResult = await pool.request()
    .input('id', sql.NVarChar(64), id)
    .input('viewerId', sql.NVarChar(64), viewerId)
    .input('includeHidden', sql.Bit, Boolean(includeHidden))
    .query(`SELECT p.ma_noi_dung AS id, p.ma_tac_gia AS authorId, p.chu_de AS topic,
                   p.tieu_de AS title, p.noi_dung AS body, p.an AS hidden, p.tao_luc AS createdAt,
                   u.ten AS authorName, u.gioi_thieu AS authorBio,
                   (SELECT COUNT_BIG(*) FROM dbo.tuong_tac t
                    WHERE t.loai_doi_tuong = N'post' AND t.ma_doi_tuong = p.ma_noi_dung AND t.loai_tuong_tac = N'like') AS likes
            FROM dbo.noi_dung_cong_dong p
            JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = p.ma_tac_gia
            WHERE p.ma_noi_dung = @id AND p.loai_noi_dung = N'post'
              AND (p.an = 0 OR p.ma_tac_gia = @viewerId OR @includeHidden = 1)`);
  const post = postResult.recordset[0];
  if (!post) return null;
  const comments = await pool.request()
    .input('postId', sql.NVarChar(64), id)
    .input('viewerId', sql.NVarChar(64), viewerId)
    .input('includeHidden', sql.Bit, Boolean(includeHidden))
    .query(`SELECT c.ma_noi_dung AS id, c.ma_tac_gia AS authorId, c.noi_dung AS text,
                   c.tao_luc AS createdAt, u.ten AS authorName
            FROM dbo.noi_dung_cong_dong c
            JOIN dbo.nguoi_dung u ON u.ma_nguoi_dung = c.ma_tac_gia
            WHERE c.ma_bai_viet = @postId AND c.loai_noi_dung = N'comment'
              AND (c.an = 0 OR c.ma_tac_gia = @viewerId OR @includeHidden = 1)
            ORDER BY c.tao_luc, c.ma_noi_dung`);
  return { ...post, comments: comments.recordset };
}

async function createCommunityPost(post) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar(64), post.id)
    .input('authorId', sql.NVarChar(64), post.authorId)
    .input('topic', sql.NVarChar(80), post.topic)
    .input('title', sql.NVarChar(180), post.title)
    .input('body', sql.NVarChar(sql.MAX), post.body)
    .input('dataJson', sql.NVarChar(sql.MAX), JSON.stringify({ topic: post.topic, title: post.title, body: post.body }))
    .query(`INSERT INTO dbo.noi_dung (ma_noi_dung, ma_tac_gia, loai_noi_dung, du_lieu_json)
            VALUES (@id, @authorId, N'post', @dataJson)`);
  return getCommunityPost(post.id, post.authorId);
}

async function addCommunityComment(comment) {
  const pool = await getPool();
  const result = await pool.request()
    .input('postId', sql.NVarChar(64), comment.postId)
    .query("SELECT ma_noi_dung AS id FROM dbo.noi_dung_cong_dong WHERE ma_noi_dung = @postId AND loai_noi_dung = N'post' AND an = 0");
  if (!result.recordset[0]) return null;
  await pool.request()
    .input('id', sql.NVarChar(64), comment.id)
    .input('authorId', sql.NVarChar(64), comment.authorId)
    .input('postId', sql.NVarChar(64), comment.postId)
    .input('body', sql.NVarChar(sql.MAX), comment.body)
    .input('dataJson', sql.NVarChar(sql.MAX), JSON.stringify({ body: comment.body }))
    .query(`INSERT INTO dbo.noi_dung (ma_noi_dung, ma_tac_gia, loai_noi_dung, ma_noi_dung_cha, du_lieu_json)
            VALUES (@id, @authorId, N'comment', @postId, @dataJson)`);
  return { id: comment.id, authorId: comment.authorId, text: comment.body, createdAt: new Date() };
}

async function setCommunityLike(userId, postId, liked, interactionId) {
  const pool = await getPool();
  const post = await pool.request()
    .input('postId', sql.NVarChar(64), postId)
    .query("SELECT ma_noi_dung AS id FROM dbo.noi_dung_cong_dong WHERE ma_noi_dung = @postId AND loai_noi_dung = N'post' AND an = 0");
  if (!post.recordset[0]) return null;
  if (liked) {
    await pool.request()
      .input('id', sql.NVarChar(64), interactionId)
      .input('userId', sql.NVarChar(64), userId)
      .input('postId', sql.NVarChar(64), postId)
      .query(`IF NOT EXISTS (SELECT 1 FROM dbo.tuong_tac WHERE ma_nguoi_dung = @userId
                             AND loai_doi_tuong = N'post' AND ma_doi_tuong = @postId AND loai_tuong_tac = N'like')
                INSERT INTO dbo.tuong_tac (ma_tuong_tac, ma_nguoi_dung, loai_doi_tuong, ma_doi_tuong, loai_tuong_tac)
                VALUES (@id, @userId, N'post', @postId, N'like');`);
  } else {
    await pool.request()
      .input('userId', sql.NVarChar(64), userId)
      .input('postId', sql.NVarChar(64), postId)
      .query("DELETE FROM dbo.tuong_tac WHERE ma_nguoi_dung = @userId AND loai_doi_tuong = N'post' AND ma_doi_tuong = @postId AND loai_tuong_tac = N'like'");
  }
  const count = await pool.request()
    .input('postId', sql.NVarChar(64), postId)
    .query("SELECT COUNT_BIG(*) AS likes FROM dbo.tuong_tac WHERE loai_doi_tuong = N'post' AND ma_doi_tuong = @postId AND loai_tuong_tac = N'like'");
  return Number(count.recordset[0]?.likes || 0);
}

async function createContentReport(report) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar(64), report.id)
    .input('reporterId', sql.NVarChar(64), report.reporterId)
    .input('targetType', sql.NVarChar(12), report.targetType)
    .input('targetId', sql.NVarChar(64), report.targetId)
    .input('title', sql.NVarChar(180), report.title)
    .input('reason', sql.NVarChar(120), report.reason)
    .input('detail', sql.NVarChar(1500), report.detail)
    .query(`INSERT INTO dbo.bao_cao_noi_dung
              (ma_bao_cao, ma_nguoi_bao_cao, loai_doi_tuong, ma_doi_tuong, tieu_de_chup, ly_do, chi_tiet)
            VALUES (@id, @reporterId, @targetType, @targetId, @title, @reason, @detail)`);
  return report;
}

async function listContentReports(status = 'pending') {
  const pool = await getPool();
  const result = await pool.request()
    .input('status', sql.NVarChar(12), status)
    .query(`SELECT r.ma_bao_cao AS id, r.ma_nguoi_bao_cao AS reporterId,
                   r.loai_doi_tuong AS targetType, r.ma_doi_tuong AS targetId,
                   r.tieu_de_chup AS title, r.ly_do AS reason, r.chi_tiet AS detail,
                   r.trang_thai AS status, r.hanh_dong AS action,
                   r.ly_do_xu_ly AS resolution, r.tao_luc AS createdAt, r.xu_ly_luc AS resolvedAt,
                   r.ma_dieu_phoi_vien AS moderatorId
            FROM dbo.bao_cao_noi_dung r
            WHERE (@status = N'all' OR r.trang_thai = @status)
            ORDER BY CASE WHEN r.trang_thai = N'pending' THEN 0 ELSE 1 END, r.tao_luc DESC`);
  const rows = result.recordset;
  if (!rows.length) return rows;
  const ids = rows.map((row) => row.id);
  const request = pool.request();
  const params = ids.map((id, index) => {
    const name = `report${index}`;
    bindId(request, name, id);
    return `@${name}`;
  });
  const history = await request.query(`SELECT ma_bao_cao AS reportId, hanh_dong AS action,
                                              ly_do AS reason, tao_luc AS createdAt
                                       FROM dbo.nhat_ky_dieu_phoi
                                       WHERE ma_bao_cao IN (${params.join(', ')})
                                       ORDER BY tao_luc, ma_nhat_ky`);
  const grouped = new Map(ids.map((id) => [id, []]));
  for (const item of history.recordset) grouped.get(item.reportId)?.push(item);
  return rows.map((row) => ({ ...row, history: grouped.get(row.id) || [] }));
}

async function resolveContentReport({ id, moderatorId, action, reason, auditId }) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const reportResult = await new sql.Request(transaction)
      .input('id', sql.NVarChar(64), id)
      .query("SELECT ma_doi_tuong AS targetId, loai_doi_tuong AS targetType, trang_thai AS status FROM dbo.bao_cao_noi_dung WITH (UPDLOCK, HOLDLOCK) WHERE ma_bao_cao = @id");
    const report = reportResult.recordset[0];
    if (!report || report.status !== 'pending') {
      const error = new Error('Báo cáo đã được xử lý hoặc không tồn tại.');
      error.statusCode = 409;
      throw error;
    }
    if (action !== 'dismiss') {
      if (report.targetType === 'listing') {
        await new sql.Request(transaction)
          .input('targetId', sql.NVarChar(64), report.targetId)
          .input('action', sql.NVarChar(12), action)
          .query(`UPDATE dbo.noi_dung
                  SET trang_thai = CASE WHEN @action = N'hide' THEN N'hidden'
                                        ELSE COALESCE(JSON_VALUE(du_lieu_json, '$.moderationPreviousStatus'), N'open') END,
                      du_lieu_json = JSON_MODIFY(du_lieu_json, '$.moderationPreviousStatus',
                        CASE WHEN @action = N'hide'
                          THEN CASE WHEN trang_thai = N'closed' THEN N'closed' ELSE N'open' END
                          ELSE NULL END),
                      cap_nhat_luc = SYSUTCDATETIME()
                  WHERE ma_noi_dung = @targetId AND loai_noi_dung=N'listing'`);
      } else {
        await new sql.Request(transaction)
          .input('targetId', sql.NVarChar(64), report.targetId)
          .input('hidden', sql.Bit, action === 'hide')
          .query("UPDATE dbo.noi_dung SET an = @hidden, cap_nhat_luc = SYSUTCDATETIME() WHERE ma_noi_dung = @targetId AND loai_noi_dung = N'post'");
      }
    }
    await new sql.Request(transaction)
      .input('id', sql.NVarChar(64), id)
      .input('moderatorId', sql.NVarChar(64), moderatorId)
      .input('action', sql.NVarChar(12), action)
      .input('reason', sql.NVarChar(1500), reason)
      .input('auditId', sql.NVarChar(64), auditId)
      .query(`UPDATE dbo.bao_cao_noi_dung
              SET trang_thai = N'resolved', hanh_dong = @action,
                  ly_do_xu_ly = @reason, ma_dieu_phoi_vien = @moderatorId,
                  xu_ly_luc = SYSUTCDATETIME(),
                  lich_su_json = JSON_MODIFY(lich_su_json, 'append $', JSON_QUERY(
                    (SELECT @auditId AS id, @moderatorId AS moderatorId, @action AS action,
                            @reason AS reason, SYSUTCDATETIME() AS createdAt
                     FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)))
              WHERE ma_bao_cao = @id AND trang_thai = N'pending'`);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
  const reports = await listContentReports('all');
  return reports.find((report) => report.id === id) || null;
}

async function createBuildShare(share) {
  const pool = await getPool();
  const shareJson = JSON.stringify({
    id: share.id,
    tokenHash: share.tokenHash,
    snapshot: share.snapshot,
    createdAt: new Date().toISOString(),
    expiresAt: share.expiresAt ? new Date(share.expiresAt).toISOString() : null,
    revokedAt: null,
  });
  const result = await pool.request()
    .input('userId', sql.NVarChar(64), share.userId)
    .input('buildId', sql.NVarChar(64), share.buildId)
    .input('shareJson', sql.NVarChar(sql.MAX), shareJson)
    .query(`UPDATE dbo.cau_hinh
            SET chia_se_json = JSON_MODIFY(chia_se_json, 'append $', JSON_QUERY(@shareJson))
            WHERE ma_cau_hinh = @buildId AND ma_nguoi_dung = @userId;
            SELECT @@ROWCOUNT AS changed;`);
  if (!Number(result.recordset[0]?.changed)) {
    const error = new Error('Không tìm thấy cấu hình thuộc tài khoản để chia sẻ.');
    error.statusCode = 404;
    throw error;
  }
  return share;
}

async function getSharedBuild(tokenHash) {
  const pool = await getPool();
  const result = await pool.request()
    .input('tokenHash', sql.Char(64), tokenHash)
    .query(`SELECT ban_chup_json AS snapshotJson, tao_luc AS createdAt
            FROM dbo.chia_se_cau_hinh
            WHERE ma_bam_token = @tokenHash AND thu_hoi_luc IS NULL
              AND (het_han_luc IS NULL OR het_han_luc > SYSUTCDATETIME())`);
  const record = result.recordset[0];
  if (!record) return null;
  try { return { ...JSON.parse(record.snapshotJson), createdAt: record.createdAt }; }
  catch { return null; }
}

async function revokeBuildShares(buildId, userId) {
  const pool = await getPool();
  await pool.request()
    .input('buildId', sql.NVarChar(64), buildId)
    .input('userId', sql.NVarChar(64), userId)
    .query(`DECLARE @shareIndex INT, @sharePath NVARCHAR(100);
            DECLARE share_cursor CURSOR LOCAL FAST_FORWARD FOR
              SELECT TRY_CONVERT(INT,s.[key])
              FROM dbo.cau_hinh b CROSS APPLY OPENJSON(b.chia_se_json) s
              WHERE b.ma_cau_hinh=@buildId AND b.ma_nguoi_dung=@userId
                AND JSON_VALUE(s.value,'$.revokedAt') IS NULL;
            OPEN share_cursor;
            FETCH NEXT FROM share_cursor INTO @shareIndex;
            WHILE @@FETCH_STATUS=0
            BEGIN
              SET @sharePath=CONCAT(N'$[',@shareIndex,N'].revokedAt');
              UPDATE dbo.cau_hinh
              SET chia_se_json=JSON_MODIFY(chia_se_json,@sharePath,CONVERT(NVARCHAR(33),SYSUTCDATETIME(),127))
              WHERE ma_cau_hinh=@buildId AND ma_nguoi_dung=@userId;
              FETCH NEXT FROM share_cursor INTO @shareIndex;
            END;
            CLOSE share_cursor;
            DEALLOCATE share_cursor;`);
}

module.exports = {
  listMarketplaceListings,
  getMarketplaceListing,
  listMarketplaceListingsByOwner,
  createMarketplaceListing,
  updateMarketplaceListing,
  createStagedListingImage,
  getStagedListingImage,
  deleteStagedListingImage,
  cleanupExpiredStagedListingImages,
  findPublicListingImage,
  listSavedListingIds,
  listLikedPostIds,
  setSavedListing,
  listMarketplaceOffersByUser,
  getMarketplaceOffer,
  createMarketplaceOffer,
  addMarketplaceMessage,
  updateMarketplaceOfferAmount,
  updateMarketplaceOfferStatus,
  listCommunityPosts,
  listCommunityPostsByAuthor,
  getCommunityPost,
  createCommunityPost,
  addCommunityComment,
  setCommunityLike,
  createContentReport,
  listContentReports,
  resolveContentReport,
  createBuildShare,
  getSharedBuild,
  revokeBuildShares,
};
