const crypto = require('node:crypto');
const { readBody, send } = require('../dich_vu/http');
const { requireAuth } = require('../dich_vu/tai_khoan');
const handleSystemRoutes = require('./he_thong');
const handlePublicRoutes = require('./cong_khai');
const handleAccountRoutes = require('./tai_khoan');
const handleBuildRoutes = require('./cau_hinh_pc');
const handleScanRoutes = require('./quet_linh_kien');
const handleAiRoutes = require('./tu_van_ai');
const handleMiscRoutes = require('./canh_bao_ho_tro');

const privateRoutes = [
  handleAccountRoutes,
  handleBuildRoutes,
  handleScanRoutes,
  handleAiRoutes,
  handleMiscRoutes,
];

const id = (prefix) => prefix + '_' + crypto.randomBytes(8).toString('hex');

async function route(req, res) {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const parts = url.pathname.split('/').filter(Boolean);
  const method = req.method;
  const context = { req, res, url, parts, method, id };

  await handleSystemRoutes(context);
  if (res.writableEnded) return;

  let body;
  try {
    if (method !== 'GET' && method !== 'DELETE') body = await readBody(req);
  } catch (error) {
    return send(res, 400, { error: 'BAD_REQUEST', message: error.message });
  }
  context.body = body;

  await handlePublicRoutes(context);
  if (res.writableEnded) return;

  context.user = await requireAuth(req, res);
  if (!context.user) return;

  for (const handleRoute of privateRoutes) {
    await handleRoute(context);
    if (res.writableEnded) return;
  }
  return send(res, 404, { error: 'NOT_FOUND' });
}

module.exports = route;