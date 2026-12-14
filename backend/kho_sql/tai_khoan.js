const { sql, getPool } = require('./ket_noi');

async function listAreas() {
  const pool = await getPool();
  const result = await pool.request().query('SELECT id, name FROM dbo.areas ORDER BY name');
  return result.recordset;
}

async function findUserByEmail(email) {
  const pool = await getPool();
  const result = await pool.request()
    .input('email', sql.NVarChar, email)
    .query(`SELECT u.*, n.vai_tro AS role, n.gioi_thieu AS bio
            FROM dbo.users u JOIN dbo.nguoi_dung n ON n.ma_nguoi_dung = u.id
            WHERE LOWER(u.email) = LOWER(@email)`);
  return result.recordset[0];
}

async function findUserById(id) {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.NVarChar, id)
    .query(`SELECT u.*, n.vai_tro AS role, n.gioi_thieu AS bio
            FROM dbo.users u JOIN dbo.nguoi_dung n ON n.ma_nguoi_dung = u.id
            WHERE u.id = @id`);
  return result.recordset[0];
}

async function createUser(user) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar, user.id)
    .input('name', sql.NVarChar, user.name)
    .input('email', sql.NVarChar, user.email)
    .input('areaId', sql.NVarChar, user.areaId)
    .input('passwordHash', sql.NVarChar(255), user.passwordHash)
    .input('preferences', sql.NVarChar, JSON.stringify(user.preferences || {}))
    .query(`INSERT INTO dbo.users (id, name, email, areaId, passwordHash, preferences)
            VALUES (@id, @name, @email, @areaId, @passwordHash, @preferences);`);
  return user;
}

async function updateUser(userId, fields) {
  const pool = await getPool();
  const setClauses = [];
  const request = pool.request().input('id', sql.NVarChar, userId);
  if (fields.name !== undefined) {
    setClauses.push('name = @name');
    request.input('name', sql.NVarChar, fields.name);
  }
  if (fields.areaId !== undefined) {
    setClauses.push('areaId = @areaId');
    request.input('areaId', sql.NVarChar, fields.areaId);
  }
  if (fields.preferences !== undefined) {
    setClauses.push('preferences = @preferences');
    request.input('preferences', sql.NVarChar, JSON.stringify(fields.preferences));
  }
  if (fields.passwordHash !== undefined) {
    setClauses.push('passwordHash = @passwordHash');
    request.input('passwordHash', sql.NVarChar, fields.passwordHash);
  }
  if (setClauses.length) await request.query(`UPDATE dbo.users SET ${setClauses.join(', ')} WHERE id = @id`);
  if (fields.bio !== undefined) {
    await pool.request()
      .input('id', sql.NVarChar(64), userId)
      .input('bio', sql.NVarChar(500), fields.bio)
      .query('UPDATE dbo.nguoi_dung SET gioi_thieu = @bio WHERE ma_nguoi_dung = @id');
  }
  return findUserById(userId);
}

async function updateUserPassword(userId, passwordHash) {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.NVarChar, userId)
    .input('passwordHash', sql.NVarChar(255), passwordHash)
    .query('UPDATE dbo.users SET passwordHash = @passwordHash WHERE id = @id');
  return findUserById(userId);
}

async function savePasswordResetToken({ tokenHash, userId, expiresAt }) {
  const pool = await getPool();
  const now = Date.now();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    await new sql.Request(transaction)
      .input('now', sql.BigInt, now)
      .input('userId', sql.NVarChar(64), userId)
      .input('tokenHash', sql.NVarChar(64), tokenHash)
      .input('expiresAt', sql.BigInt, expiresAt)
      .query(`UPDATE dbo.nguoi_dung
              SET token_dat_lai = NULL, token_het_han = NULL, token_da_dung = NULL
              WHERE token_het_han <= @now OR token_da_dung IS NOT NULL;
              UPDATE dbo.nguoi_dung
              SET token_dat_lai = @tokenHash, token_het_han = @expiresAt, token_da_dung = NULL
              WHERE ma_nguoi_dung = @userId;`);
    await transaction.commit();
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function deletePasswordResetToken(tokenHash) {
  const pool = await getPool();
  await pool.request()
    .input('tokenHash', sql.NVarChar(64), tokenHash)
    .query(`UPDATE dbo.nguoi_dung
            SET token_dat_lai = NULL, token_het_han = NULL, token_da_dung = NULL
            WHERE token_dat_lai = @tokenHash`);
}

async function findValidPasswordResetToken(tokenHash, now = Date.now()) {
  const pool = await getPool();
  const result = await pool.request()
    .input('tokenHash', sql.NVarChar(64), tokenHash)
    .input('now', sql.BigInt, now)
    .query(`SELECT token_dat_lai AS tokenHash, ma_nguoi_dung AS userId
            FROM dbo.nguoi_dung
            WHERE token_dat_lai = @tokenHash AND token_het_han > @now AND token_da_dung IS NULL`);
  return result.recordset[0] || null;
}

async function consumePasswordResetToken(tokenHash, passwordHash, now = Date.now()) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  try {
    const token = await new sql.Request(transaction)
      .input('tokenHash', sql.NVarChar(64), tokenHash)
      .input('now', sql.BigInt, now)
      .query(`UPDATE dbo.nguoi_dung
              SET token_da_dung = @now
              OUTPUT inserted.ma_nguoi_dung AS userId
              WHERE token_dat_lai = @tokenHash AND token_het_han > @now AND token_da_dung IS NULL`);
    const userId = token.recordset[0]?.userId;
    if (!userId) {
      await transaction.rollback();
      return false;
    }
    const updated = await new sql.Request(transaction)
      .input('userId', sql.NVarChar(64), userId)
      .input('passwordHash', sql.NVarChar(255), passwordHash)
      .query('UPDATE dbo.users SET passwordHash = @passwordHash WHERE id = @userId');
    if ((updated.rowsAffected?.[0] ?? 0) === 0) {
      await transaction.rollback();
      return false;
    }
    await transaction.commit();
    return true;
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

// PRODUCTS ------------------------------------------------------------

module.exports = {
  listAreas,
  findUserByEmail,
  findUserById,
  createUser,
  updateUser,
  updateUserPassword,
  savePasswordResetToken,
  deletePasswordResetToken,
  findValidPasswordResetToken,
  consumePasswordResetToken,
};
