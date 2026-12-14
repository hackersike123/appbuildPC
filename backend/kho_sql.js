const connection = require('./kho_sql/ket_noi');
const users = require('./kho_sql/tai_khoan');
const products = require('./kho_sql/linh_kien');
const builds = require('./kho_sql/cau_hinh_pc');
const alerts = require('./kho_sql/canh_bao_gia');
const activity = require('./kho_sql/hoat_dong_nguoi_dung');
const market = require('./kho_sql/thi_truong');
const aiData = require('./kho_sql/ai_du_lieu');
const marketplace = require('./kho_sql/cho_pc');

module.exports = {
  ...users,
  ...products,
  ensureFeatureSchema: connection.ensureFeatureSchema,
  ...builds,
  ...alerts,
  ...activity,
  ...market,
  ...aiData,
  ...marketplace,
};
