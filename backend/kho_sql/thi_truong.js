const { sql, getPool } = require('./ket_noi');

async function marketSummary(areaId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('area', sql.NVarChar, areaId)
    .query('SELECT productId, current_price AS price, previous_price AS previous FROM dbo.market WHERE areaId = @area');
  return result.recordset;
}

async function recordMarketSnapshots(areaId, items) {
  const pool = await getPool();
  for (const item of items) {
    const price = Number(item.price);
    if (!item.productId || !Number.isFinite(price) || price <= 0) continue;
    await pool.request()
      .input('areaId', sql.NVarChar, areaId)
      .input('productId', sql.NVarChar, item.productId)
      .input('price', sql.BigInt, Math.round(price))
      .query(`MERGE dbo.gia_thi_truong WITH (HOLDLOCK) AS target
              USING (SELECT @areaId AS ma_khu_vuc, @productId AS ma_linh_kien,
                            N'lich_su' AS loai_ban_ghi, CAST(SYSUTCDATETIME() AS DATE) AS ngay_chot,
                            @price AS gia) AS source
              ON target.ma_khu_vuc = source.ma_khu_vuc
                 AND target.ma_linh_kien = source.ma_linh_kien
                 AND target.loai_ban_ghi = source.loai_ban_ghi
                 AND target.ngay_chot = source.ngay_chot
              WHEN MATCHED AND target.gia <> source.gia THEN
                UPDATE SET gia = source.gia, cap_nhat_luc = SYSUTCDATETIME()
              WHEN NOT MATCHED THEN
                INSERT (ma_khu_vuc, ma_linh_kien, loai_ban_ghi, ngay_chot, gia)
                VALUES (source.ma_khu_vuc, source.ma_linh_kien, source.loai_ban_ghi, source.ngay_chot, source.gia);`);
  }
}

async function priceHistory(productId, areaId, period = 'day') {
  const pool = await getPool();
  const request = pool.request()
    .input('productId', sql.NVarChar, productId)
    .input('areaId', sql.NVarChar, areaId);
  if (period === 'month') {
    return (await request.query(`SELECT DATEFROMPARTS(YEAR(ngay_chot), MONTH(ngay_chot), 1) AS date,
                                        CAST(AVG(CAST(gia AS DECIMAL(19, 2))) AS BIGINT) AS price
                                 FROM dbo.gia_thi_truong
                                 WHERE ma_linh_kien = @productId AND ma_khu_vuc = @areaId
                                   AND loai_ban_ghi = N'lich_su'
                                   AND ngay_chot >= DATEADD(MONTH, -12, CAST(SYSUTCDATETIME() AS DATE))
                                 GROUP BY YEAR(ngay_chot), MONTH(ngay_chot)
                                 ORDER BY date`)).recordset;
  }
  if (period === 'year') {
    return (await request.query(`SELECT DATEFROMPARTS(YEAR(ngay_chot), 1, 1) AS date,
                                        CAST(AVG(CAST(gia AS DECIMAL(19, 2))) AS BIGINT) AS price
                                 FROM dbo.gia_thi_truong
                                 WHERE ma_linh_kien = @productId AND ma_khu_vuc = @areaId
                                   AND loai_ban_ghi = N'lich_su'
                                   AND ngay_chot >= DATEADD(YEAR, -5, CAST(SYSUTCDATETIME() AS DATE))
                                 GROUP BY YEAR(ngay_chot)
                                 ORDER BY date`)).recordset;
  }
  return (await request.query(`SELECT ngay_chot AS date, gia AS price
                               FROM dbo.gia_thi_truong
                               WHERE ma_linh_kien = @productId AND ma_khu_vuc = @areaId
                                 AND loai_ban_ghi = N'lich_su'
                                 AND ngay_chot >= DATEADD(DAY, -30, CAST(SYSUTCDATETIME() AS DATE))
                               ORDER BY ngay_chot`)).recordset;
}

async function getMarketPrice(productId, areaId) {
  const pool = await getPool();
  const result = await pool.request()
    .input('productId', sql.NVarChar, productId)
    .input('areaId', sql.NVarChar, areaId)
    .query('SELECT current_price AS price, previous_price AS previous FROM dbo.market WHERE productId = @productId AND areaId = @areaId');
  return result.recordset[0];
}

module.exports = { marketSummary, recordMarketSnapshots, priceHistory, getMarketPrice };
