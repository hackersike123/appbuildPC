const { sql, getPool } = require('./ket_noi');

async function createConversation(conv) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar, conv.id)
    .input('userId', sql.NVarChar, conv.userId)
    .query(`INSERT INTO dbo.hoi_thoai_tin_nhan (ma, ma_hoi_thoai, ma_nguoi_dung, loai_dong, vai_tro, noi_dung)
            VALUES (@id, @id, @userId, N'conversation', NULL, NULL);`);
  return conv;
}

async function getConversationById(conversationId, userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar, conversationId)
    .input('userId', sql.NVarChar, userId)
    .query(`SELECT ma AS id, ma_nguoi_dung AS userId FROM dbo.hoi_thoai_tin_nhan
            WHERE ma = @id AND ma_hoi_thoai = @id AND ma_nguoi_dung = @userId
              AND loai_dong = N'conversation'`);
  return result.recordset[0];
}

async function deleteConversation(conversationId, userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar, conversationId)
    .input('userId', sql.NVarChar, userId)
    .query("DELETE FROM dbo.hoi_thoai_tin_nhan WHERE ma_hoi_thoai = @id AND ma_nguoi_dung = @userId AND loai_dong IN (N'conversation', N'message')");
  return (result.rowsAffected?.[0] ?? 0) > 0;
}

async function addMessage(message) {
  const pool = await getPool();
  await pool.request()
    .input('conversationId', sql.NVarChar, message.conversationId)
    .input('role', sql.NVarChar, message.role)
    .input('content', sql.NVarChar, message.content)
    .query(`INSERT INTO dbo.hoi_thoai_tin_nhan (ma_hoi_thoai, ma_nguoi_dung, loai_dong, vai_tro, noi_dung)
            SELECT @conversationId, ma_nguoi_dung, N'message', @role, @content
            FROM dbo.hoi_thoai_tin_nhan
            WHERE ma = @conversationId AND ma_hoi_thoai = @conversationId
              AND loai_dong = N'conversation';`);
}

async function listMessages(conversationId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('cid', sql.NVarChar, conversationId)
    .query(`SELECT vai_tro AS role, noi_dung AS content, tao_luc AS createdAt
            FROM dbo.hoi_thoai_tin_nhan
            WHERE ma_hoi_thoai = @cid AND loai_dong = N'message'
            ORDER BY tao_luc, ma`);
  return result.recordset;
}

async function createScan(scan) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar, scan.id)
    .input('userId', sql.NVarChar, scan.userId)
    .input('status', sql.NVarChar, scan.status)
    .input('detectedProductId', sql.NVarChar, scan.detectedProductId)
    .input('confirmedByUser', sql.Bit, Boolean(scan.confirmedByUser))
    .input('confirmedAt', sql.DateTime2, scan.confirmedAt || null)
    .input('analysis', sql.NVarChar(sql.MAX), scan.analysis || null)
    .input('imageMimeType', sql.NVarChar(32), scan.imageMimeType || null)
    .input('imageData', sql.NVarChar(sql.MAX), scan.imageData || null)
    .input('candidatesJson', sql.NVarChar(sql.MAX), JSON.stringify(scan.candidates || []))
    .query(`INSERT INTO dbo.ket_qua_quet
              (ma_luot_quet, ma_nguoi_dung, trang_thai, ma_linh_kien_nhan_dien, da_xac_nhan,
               xac_nhan_luc, phan_tich_ai, mime_anh, du_lieu_anh, ung_vien_json)
            VALUES
              (@id, @userId, @status, @detectedProductId, @confirmedByUser,
               @confirmedAt, @analysis, @imageMimeType, @imageData, @candidatesJson);`);
  return scan;
}

async function getScanById(scanId, userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar, scanId)
    .input('userId', sql.NVarChar, userId)
    .query(`SELECT ma_luot_quet AS id, ma_nguoi_dung AS userId, trang_thai AS status,
                   ma_linh_kien_nhan_dien AS detectedProductId, da_xac_nhan AS confirmedByUser,
                   tao_luc AS createdAt, xac_nhan_luc AS confirmedAt, phan_tich_ai AS analysis,
                   mime_anh AS imageMimeType, du_lieu_anh AS imageData, ung_vien_json AS candidatesJson
            FROM dbo.ket_qua_quet WHERE ma_luot_quet = @id AND ma_nguoi_dung = @userId`);
  const scan = result.recordset[0];
  if (!scan) return null;
  let candidates = [];
  try { candidates = JSON.parse(scan.candidatesJson || '[]'); } catch { candidates = []; }
  delete scan.candidatesJson;
  return { ...scan, candidates: Array.isArray(candidates) ? candidates : [] };
}

async function deleteScan(scanId, userId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar, scanId)
    .input('userId', sql.NVarChar, userId)
    .query('DELETE FROM dbo.scans WHERE id = @id AND userId = @userId');
  return (result.rowsAffected?.[0] ?? 0) > 0;
}

async function listScansByUser(userId, limit = 50) {
  const pool = await getPool();
  const result = await pool.request()
    .input('userId', sql.NVarChar, userId)
    .input('limit', sql.Int, Math.min(100, Math.max(1, Number(limit) || 50)))
    .query(`SELECT TOP (@limit) s.ma_luot_quet AS id, s.ma_nguoi_dung AS userId,
                   s.trang_thai AS status, s.ma_linh_kien_nhan_dien AS detectedProductId,
                   s.da_xac_nhan AS confirmedByUser, s.tao_luc AS createdAt,
                   s.xac_nhan_luc AS confirmedAt, s.phan_tich_ai AS analysis,
                   CASE WHEN s.du_lieu_anh IS NULL THEN 0 ELSE 1 END AS hasImage,
                   p.ten_linh_kien AS productName, p.nhom AS productType
            FROM dbo.ket_qua_quet s
            LEFT JOIN dbo.linh_kien p ON p.ma_linh_kien = s.ma_linh_kien_nhan_dien
            WHERE s.ma_nguoi_dung = @userId
            ORDER BY s.tao_luc DESC`);
  return result.recordset;
}

async function confirmScan(scanId, userId, productId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('scanId', sql.NVarChar, scanId)
    .input('userId', sql.NVarChar, userId)
    .input('productId', sql.NVarChar, productId)
    .query(`UPDATE dbo.ket_qua_quet
            SET ma_linh_kien_nhan_dien = @productId, da_xac_nhan = 1,
                trang_thai = N'confirmed', xac_nhan_luc = SYSUTCDATETIME()
            WHERE ma_luot_quet = @scanId AND ma_nguoi_dung = @userId`);
  return (result.rowsAffected?.[0] ?? 0) > 0;
}

async function insertSupportRequest(requestData) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar, requestData.id)
    .input('userId', sql.NVarChar, requestData.userId)
    .input('topic', sql.NVarChar(100), requestData.topic)
    .input('contactEmail', sql.NVarChar(255), requestData.contactEmail)
    .input('message', sql.NVarChar(sql.MAX), requestData.message)
    .input('status', sql.NVarChar(32), requestData.status || 'received')
    .query(`INSERT INTO dbo.hoi_thoai_tin_nhan
              (ma, ma_hoi_thoai, ma_nguoi_dung, loai_dong, noi_dung, chu_de, email_lien_he, trang_thai)
            VALUES (@id, @id, @userId, N'support', @message, @topic, @contactEmail, @status);`);
  return requestData;
}

// MARKET ---------------------------------------------------------------

async function listAiPcExamples(limit = 8) {
  const pool = await getPool();
  const result = await pool.request()
    .input('limit', sql.Int, Math.min(12, Math.max(1, Number(limit) || 8)))
    .query(`SELECT TOP (@limit) topic, userPrompt, assistantResponse
            FROM dbo.ai_pc_examples
            WHERE enabled = 1
            ORDER BY topic, id`);
  return result.recordset;
}

module.exports = { createConversation, getConversationById, deleteConversation, addMessage, listMessages, createScan, getScanById, deleteScan, listScansByUser, confirmScan, insertSupportRequest, listAiPcExamples };
