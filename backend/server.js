require('dotenv').config();

const http = require('node:http');
const sqlModels = require('./kho_sql');
const route = require('./duong_dan_api/dieu_phoi');
const { send } = require('./dich_vu/http');
const { assertJwtSecretConfigured } = require('./dich_vu/tai_khoan');
const aiService = require('./dich_vu/ai');
const buildService = require('./dich_vu/cau_hinh_pc');
const imageService = require('./dich_vu/cho_pc_anh');

async function ensureSqlSchema() {
  await sqlModels.ensureFeatureSchema();
}

const PORT = Number(process.env.PORT || 3000);
const server = http.createServer((req, res) => route(req, res).catch((error) => {
  if (res.headersSent) { res.destroy(); return; }
  const status = Number(error.statusCode) || 500;
  if (status >= 500) console.error('API request failed:', error.code || error.name || 'Error');
  return send(res, status, {
    error: status === 413 ? 'PAYLOAD_TOO_LARGE' : status === 400 ? 'INVALID_JSON' : status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    message: status >= 500 ? 'Đã xảy ra lỗi máy chủ.' : error.message,
  });
}));
if (require.main === module) {
  try {
    assertJwtSecretConfigured();
    ensureSqlSchema()
      .then(() => imageService.cleanupExpiredStagedImages())
      .then(() => server.listen(PORT, '0.0.0.0', () => console.log('PCBuild API đang nghe cổng ' + PORT)))
      .catch((error) => {
        console.error('API không khởi động được vì SQL chưa sẵn sàng: ' + error.message);
        process.exitCode = 1;
        server.close();
      });
  } catch (error) {
    console.error('API startup failed: ' + error.message);
    process.exitCode = 1;
  }
}
module.exports = {
  server,
  route,
  compatibility: buildService.compatibility,
  powerAssessment: buildService.powerAssessment,
  pcChatNeedsExpertReview: aiService.pcChatNeedsExpertReview,
  scanCompletionMatchesCatalog: aiService.scanCompletionMatchesCatalog,
  hasVisibleSkuEvidence: aiService.hasVisibleSkuEvidence,
  hasUsableProductPrice: buildService.hasUsableProductPrice,
  normalizeBuildName: buildService.normalizeBuildName,
  catalogPromptSelection: buildService.catalogPromptSelection,
  formatCatalogQuestionAnswer: buildService.formatCatalogQuestionAnswer,
  catalogForVisionCandidate: aiService.catalogForVisionCandidate,
  selectSqlBuild: buildService.selectSqlBuild,
};
