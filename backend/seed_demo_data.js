// Nạp dữ liệu demo có thể lặp lại an toàn vào database PCBuildLocal.
// Chỉ dùng tài khoản/ nội dung tổng hợp; không đọc hoặc sửa tài khoản thật.
require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const sql = require('mssql');
const accountAuth = require('./dich_vu/tai_khoan');

const TARGET_DATABASE = 'PCBuildLocal';
const targetArg = process.argv.find((arg) => arg.startsWith('--target='))?.slice('--target='.length);
const applyRequested = process.argv.includes('--apply');
const projectRoot = path.resolve(__dirname, '..');
const localDemoDir = path.join(projectRoot, 'build', 'pcbuild-demo');
const credentialsPath = path.join(localDemoDir, 'demo-accounts.credentials');
const imageDir = path.join(__dirname, 'storage', 'marketplace');
const ids = {
  seller: 'pcbuild-demo-seller',
  buyer: 'pcbuild-demo-buyer',
  moderator: 'pcbuild-demo-moderator',
  build: 'pcbuild-demo-build',
  alert: 'pcbuild-demo-alert',
  conversation: 'pcbuild-demo-conversation',
  scan: 'pcbuild-demo-scan',
  notification: 'pcbuild-demo-notification',
  support: 'pcbuild-demo-support',
  listings: ['pcbuild-demo-listing-gpu', 'pcbuild-demo-listing-cpu', 'pcbuild-demo-listing-ram', 'pcbuild-demo-listing-ssd'],
  images: ['pcbuild-demo-image-gpu', 'pcbuild-demo-image-cpu', 'pcbuild-demo-image-ram', 'pcbuild-demo-image-ssd'],
  offer: 'pcbuild-demo-offer',
  posts: ['pcbuild-demo-post-build', 'pcbuild-demo-post-ram', 'pcbuild-demo-post-setup'],
  comments: ['pcbuild-demo-comment-build', 'pcbuild-demo-comment-ram'],
  reports: ['pcbuild-demo-report-pending', 'pcbuild-demo-report-resolved'],
  moderationLog: 'pcbuild-demo-moderation-log',
  share: 'pcbuild-demo-share',
};

const accountDefinitions = [
  { role: 'seller', id: ids.seller, email: 'pcbuild-demo-seller@pcbuild.invalid', name: 'PCBuild Demo Người bán', areaId: 'hcm', accountRole: 'member', bio: 'Tài khoản tổng hợp dành riêng cho dữ liệu demo PCBuild.' },
  { role: 'buyer', id: ids.buyer, email: 'pcbuild-demo-buyer@pcbuild.invalid', name: 'PCBuild Demo Người mua', areaId: 'hcm', accountRole: 'member', bio: 'Tài khoản tổng hợp dành riêng cho dữ liệu demo PCBuild.' },
  { role: 'moderator', id: ids.moderator, email: 'pcbuild-demo-moderator@pcbuild.invalid', name: 'PCBuild Demo Điều phối', areaId: 'hcm', accountRole: 'moderator', bio: 'Tài khoản điều phối tổng hợp dành riêng cho dữ liệu demo PCBuild.' },
];

function loadLocalCredentials() {
  try {
    const parsed = JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));
    if (parsed.seedVersion === 1 && parsed.accounts && parsed.sharedBuildToken) return parsed;
  } catch { /* Tạo lại tệp cục bộ nếu chưa có hoặc nội dung không đọc được. */ }
  return { seedVersion: 1, accounts: {}, sharedBuildToken: '' };
}

function parameter(request, name, value) {
  if (value instanceof Date) return request.input(name, sql.DateTime2(3), value);
  if (typeof value === 'boolean') return request.input(name, sql.Bit, value);
  if (typeof value === 'number') return request.input(name, sql.BigInt, value);
  if (value === null || value === undefined) return request.input(name, sql.NVarChar(64), null);
  const text = String(value);
  return request.input(name, text.length > 4000 ? sql.NVarChar(sql.MAX) : sql.NVarChar(Math.max(1, text.length)), text);
}

async function upsert(transaction, table, keyColumn, row) {
  const columns = Object.keys(row);
  if (!/^[a-z_]+$/.test(table) || !columns.includes(keyColumn) || columns.some((column) => !/^[a-z_]+$/.test(column))) {
    throw new Error(`Seed row schema rejected for ${table}.`);
  }
  const request = new sql.Request(transaction);
  for (const [column, value] of Object.entries(row)) parameter(request, column, value);
  const updates = columns.filter((column) => column !== keyColumn)
    .map((column) => `${column} = @${column}`).join(', ');
  const names = columns.join(', ');
  const values = columns.map((column) => `@${column}`).join(', ');
  await request.query(`
    IF EXISTS (SELECT 1 FROM dbo.${table} WHERE ${keyColumn} = @${keyColumn})
      UPDATE dbo.${table} SET ${updates} WHERE ${keyColumn} = @${keyColumn};
    ELSE
      INSERT INTO dbo.${table} (${names}) VALUES (${values});
  `);
}

function imageDefinition(kind) {
  const filename = `${kind}.webp`;
  const storageKeys = {
    gpu: 'a0000000-0000-4000-8000-000000000001.webp',
    cpu: 'a0000000-0000-4000-8000-000000000002.webp',
    ram: 'a0000000-0000-4000-8000-000000000003.webp',
    ssd: 'a0000000-0000-4000-8000-000000000004.webp',
  };
  return {
    key: storageKeys[kind],
    source: path.join(projectRoot, 'web_cua_hang', 'public', 'images', filename),
    mime: 'image/webp',
  };
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Từ chối nạp dữ liệu demo trong NODE_ENV=production.');
  if (targetArg !== TARGET_DATABASE || process.env.MSSQL_DATABASE !== TARGET_DATABASE || !applyRequested) {
    throw new Error('Chỉ chạy với --target=PCBuildLocal --apply khi backend/.env cũng trỏ đúng PCBuildLocal.');
  }
  const pool = await new sql.ConnectionPool({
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
  }).connect();

  const createdFiles = [];
  let transaction;
  let committed = false;
  try {
    const identity = await pool.request().query('SELECT DB_NAME() AS databaseName');
    if (identity.recordset[0]?.databaseName !== TARGET_DATABASE) throw new Error('Database kết nối không khớp target đã xác nhận.');
    const tableCount = await pool.request().query("SELECT COUNT_BIG(*) AS n FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo')");
    if (Number(tableCount.recordset[0]?.n) !== 13) throw new Error('Database chưa dùng schema PCBuild compact 13 bảng; hãy chạy migration có kiểm soát trước.');

    const catalogResult = await pool.request().query(`
      SELECT p.id,p.type,p.name,p.price,p.power,p.socket,p.ram,p.form,p.length,p.gpuLength,p.watts,
             p.recommendedPsuW,p.recommendedPsuSource,m.current_price AS marketPrice
      FROM dbo.products p
      LEFT JOIN dbo.market m ON m.productId=p.id AND m.areaId=N'hcm'
    `);
    const catalog = new Map(catalogResult.recordset.map((item) => [item.id, item]));
    const requiredProductIds = ['cpu-7600','mb-b650m','gpu-4060','ram-32-ddr5','ssd-nv2','psu-650','case-air-100','cooler-ak400'];
    if (requiredProductIds.some((id) => !catalog.has(id))) throw new Error('Catalog chưa có đủ linh kiện fixture tương thích; không ghi dữ liệu.');
    const currentPrices = await pool.request().query(`
      SELECT g.ma_linh_kien AS productId,g.gia AS price
      FROM dbo.gia_thi_truong g
      WHERE g.ma_khu_vuc=N'danang' AND g.loai_ban_ghi=N'hien_tai'
    `);
    if (currentPrices.recordset.length !== catalog.size) throw new Error('Giá hiện tại Đà Nẵng chưa phủ đủ catalog; không tạo lịch sử giả thiếu căn cứ.');
    const areas = await pool.request().query("SELECT ma_khu_vuc FROM dbo.khu_vuc WHERE ma_khu_vuc IN (N'hcm',N'danang')");
    if (areas.recordset.length !== 2) throw new Error('Thiếu khu vực HCM/Đà Nẵng trong SQL.');

    const localCredentials = loadLocalCredentials();
    for (const account of accountDefinitions) {
      localCredentials.accounts[account.role] = {
        id: account.id,
        email: account.email,
        password: localCredentials.accounts[account.role]?.password || crypto.randomBytes(24).toString('base64url'),
      };
    }
    localCredentials.sharedBuildToken ||= crypto.randomBytes(32).toString('base64url');
    fs.mkdirSync(localDemoDir,{recursive:true});
    fs.writeFileSync(credentialsPath,JSON.stringify(localCredentials,null,2)+'\n',{encoding:'utf8',mode:0o600});

    fs.mkdirSync(imageDir, { recursive: true });
    const images = ['gpu','cpu','ram','ssd'].map(imageDefinition);
    for (const image of images) {
      if (!fs.existsSync(image.source)) throw new Error(`Thiếu ảnh fixture ${path.basename(image.source)}.`);
      const destination = path.join(imageDir, image.key);
      if (!fs.existsSync(destination)) {
        fs.copyFileSync(image.source, destination);
        createdFiles.push(destination);
      }
      image.size = fs.statSync(destination).size;
      if (image.size < 1 || image.size > 5 * 1024 * 1024) throw new Error('Kích thước ảnh fixture vượt giới hạn schema.');
    }

    const selectedIds = {
      CPU: 'cpu-7600', MAINBOARD: 'mb-b650m', GPU: 'gpu-4060', RAM: 'ram-32-ddr5',
      SSD: 'ssd-nv2', PSU: 'psu-650', CASE: 'case-air-100', 'TẢN NHIỆT': 'cooler-ak400',
    };
    const selectedProducts = Object.fromEntries(Object.entries(selectedIds).map(([type,id]) => [type,catalog.get(id)]));
    const buildComponents = Object.fromEntries(Object.entries(selectedIds).map(([type,id]) => [type,id]));
    const componentSnapshot = Object.fromEntries(Object.entries(selectedProducts).map(([type,item]) => [type, {
      id:item.id,type:item.type,name:item.name,price:Number(item.marketPrice || item.price),
      priceSource:item.marketPrice ? 'market' : 'catalog_estimate',power:item.power,socket:item.socket,
      ram:item.ram,form:item.form,length:item.length,gpuLength:item.gpuLength,watts:item.watts,
      recommendedPsuW:item.recommendedPsuW,recommendedPsuSource:item.recommendedPsuSource,
    }]));
    const totalPrice = Object.values(componentSnapshot).reduce((sum,item) => sum + Number(item.price || 0), 0);
    const now = new Date();

    transaction = new sql.Transaction(pool);
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const accountEmailCheck = await new sql.Request(transaction)
      .input('email1',sql.NVarChar(255),accountDefinitions[0].email)
      .input('email2',sql.NVarChar(255),accountDefinitions[1].email)
      .input('email3',sql.NVarChar(255),accountDefinitions[2].email)
      .input('id1',sql.NVarChar(64),accountDefinitions[0].id)
      .input('id2',sql.NVarChar(64),accountDefinitions[1].id)
      .input('id3',sql.NVarChar(64),accountDefinitions[2].id)
      .query(`SELECT COUNT_BIG(*) AS n FROM dbo.nguoi_dung
              WHERE email IN (@email1,@email2,@email3)
                AND ma_nguoi_dung NOT IN (@id1,@id2,@id3);`);
    if (Number(accountEmailCheck.recordset[0]?.n) !== 0) throw new Error('Email .invalid của fixture đã được dùng bởi một ID khác; dừng để tránh sửa tài khoản lạ.');
    const accountIdCheck = await new sql.Request(transaction)
      .input('id1',sql.NVarChar(64),accountDefinitions[0].id).input('email1',sql.NVarChar(255),accountDefinitions[0].email)
      .input('id2',sql.NVarChar(64),accountDefinitions[1].id).input('email2',sql.NVarChar(255),accountDefinitions[1].email)
      .input('id3',sql.NVarChar(64),accountDefinitions[2].id).input('email3',sql.NVarChar(255),accountDefinitions[2].email)
      .query(`SELECT COUNT_BIG(*) AS n FROM dbo.nguoi_dung
              WHERE (ma_nguoi_dung=@id1 AND email<>@email1)
                 OR (ma_nguoi_dung=@id2 AND email<>@email2)
                 OR (ma_nguoi_dung=@id3 AND email<>@email3);`);
    if (Number(accountIdCheck.recordset[0]?.n) !== 0) throw new Error('ID fixture đã thuộc tài khoản khác; dừng để không sửa tài khoản lạ.');

    for (const account of accountDefinitions) {
      const passwordHash = await accountAuth.hashPassword(localCredentials.accounts[account.role].password);
      await upsert(transaction,'nguoi_dung','ma_nguoi_dung',{
        ma_nguoi_dung:account.id,ten:account.name,email:account.email,ma_khu_vuc:account.areaId,
        mat_khau_bam:passwordHash,tuy_chon_json:JSON.stringify({pricePreference:true,priceNotifications:true}),
        vai_tro:account.accountRole,gioi_thieu:account.bio,
      });
    }

    const historyRows = [];
    const historicalDates = [new Date('2026-11-28T00:00:00.000Z'),new Date('2026-12-07T00:00:00.000Z')];
    for (const [index,row] of currentPrices.recordset.entries()) {
      const current = Number(row.price);
      const firstPrice = Math.round(current * (0.94 + (index % 5) * 0.01));
      const secondPrice = Math.round(current * (0.98 + (index % 4) * 0.01));
      historyRows.push({productId:row.productId,date:historicalDates[0],price:firstPrice,previousPrice:Math.round(firstPrice * 1.01)});
      historyRows.push({productId:row.productId,date:historicalDates[1],price:secondPrice,previousPrice:firstPrice});
    }
    for (const row of historyRows) {
      const request = new sql.Request(transaction)
        .input('areaId',sql.NVarChar(16),'danang').input('productId',sql.NVarChar(32),row.productId)
        .input('kind',sql.NVarChar(16),'lich_su').input('date',sql.Date,row.date)
        .input('price',sql.BigInt,row.price).input('previous',sql.BigInt,row.previousPrice);
      await request.query(`
        IF EXISTS (SELECT 1 FROM dbo.gia_thi_truong WHERE ma_khu_vuc=@areaId AND ma_linh_kien=@productId AND loai_ban_ghi=@kind AND ngay_chot=@date)
          UPDATE dbo.gia_thi_truong SET gia=@price,gia_truoc=@previous,cap_nhat_luc=SYSUTCDATETIME()
          WHERE ma_khu_vuc=@areaId AND ma_linh_kien=@productId AND loai_ban_ghi=@kind AND ngay_chot=@date;
        ELSE
          INSERT INTO dbo.gia_thi_truong(ma_khu_vuc,ma_linh_kien,loai_ban_ghi,ngay_chot,gia,gia_truoc)
          VALUES(@areaId,@productId,@kind,@date,@price,@previous);
      `);
    }

    await upsert(transaction,'cau_hinh','ma_cau_hinh',{
      ma_cau_hinh:ids.build,ma_nguoi_dung:ids.seller,ten_cau_hinh:'DEMO: PC AM5 chơi game',ngan_sach:35000000,
      ma_khu_vuc:'hcm',linh_kien_json:JSON.stringify(buildComponents),chia_se_json:'[]',phien_ban:1,trang_thai:'draft',cap_nhat_luc:now,
    });
    await upsert(transaction,'su_kien_nguoi_dung','ma_su_kien',{
      ma_su_kien:ids.alert,ma_nguoi_dung:ids.buyer,loai_su_kien:'alert',ma_linh_kien:'gpu-4060',
      gia_muc_tieu:6500000,ma_khu_vuc:'hcm',tieu_de:null,noi_dung:null,da_doc:false,tao_luc:now,khoa_nguon:null,
    });
    await upsert(transaction,'hoi_thoai_tin_nhan','ma',{
      ma:ids.conversation,ma_hoi_thoai:ids.conversation,ma_nguoi_dung:ids.seller,loai_dong:'conversation',
      vai_tro:null,noi_dung:null,chu_de:null,email_lien_he:null,trang_thai:null,tao_luc:now,
    });
    for (const [index,message] of [
      {role:'user',content:'[DEMO] Tôi cần cấu hình PC chơi game trong tầm 35 triệu.'},
      {role:'assistant',content:'[DEMO] Cấu hình AM5 trong tài khoản này minh họa cách kiểm tra linh kiện và ngân sách.'},
    ].entries()) {
      await upsert(transaction,'hoi_thoai_tin_nhan','ma',{
        ma:`pcbuild-demo-chat-${index+1}`,ma_hoi_thoai:ids.conversation,ma_nguoi_dung:ids.seller,
        loai_dong:'message',vai_tro:message.role,noi_dung:message.content,
        chu_de:null,email_lien_he:null,trang_thai:null,tao_luc:new Date(now.getTime()+index+1),
      });
    }
    await upsert(transaction,'ket_qua_quet','ma_luot_quet',{
      ma_luot_quet:ids.scan,ma_nguoi_dung:ids.seller,trang_thai:'confirmed',ma_linh_kien_nhan_dien:'gpu-4060',
      da_xac_nhan:true,tao_luc:now,xac_nhan_luc:now,
      phan_tich_ai:'[DEMO] Kết quả quét tổng hợp, không phải kết quả nhận diện ảnh thật.',
      mime_anh:null,du_lieu_anh:null,
      ung_vien_json:JSON.stringify([
        {productId:'gpu-4060',model:catalog.get('gpu-4060').name,confidence:0.94},
        {productId:'gpu-4060-gigabyte',model:catalog.get('gpu-4060-gigabyte')?.name || 'GPU RTX 4060 khác',confidence:0.61},
      ]),
    });
    await upsert(transaction,'su_kien_nguoi_dung','ma_su_kien',{
      ma_su_kien:ids.notification,ma_nguoi_dung:ids.buyer,loai_su_kien:'notification',
      ma_linh_kien:null,gia_muc_tieu:null,ma_khu_vuc:null,tieu_de:'[DEMO] Cảnh báo giá linh kiện',
      noi_dung:'Thông báo mẫu để thử màn hình thông báo và cảnh báo giá.',da_doc:false,
      tao_luc:now,khoa_nguon:'pcbuild-demo-price-alert',
    });
    await upsert(transaction,'hoi_thoai_tin_nhan','ma',{
      ma:ids.support,ma_hoi_thoai:ids.support,ma_nguoi_dung:ids.buyer,loai_dong:'support',
      vai_tro:null,noi_dung:'Yêu cầu mẫu để kiểm thử trang hỗ trợ; không gửi email.',
      chu_de:'[DEMO] Yêu cầu hỗ trợ',email_lien_he:accountDefinitions[1].email,trang_thai:'received',tao_luc:now,
    });

    const listingDefinitions = [
      {id:ids.listings[0],productId:'gpu-4060',category:'gpu',title:'[DEMO] Card RTX 4060 đã qua sử dụng',condition:'used',trade:'sell',price:6800000,image:images[0]},
      {id:ids.listings[1],productId:'cpu-7600',category:'cpu',title:'[DEMO] Ryzen 5 7600 còn bảo hành',condition:'used',trade:'sell',price:4900000,image:images[1]},
      {id:ids.listings[2],productId:'ram-32-ddr5',category:'ram',title:'[DEMO] Đổi RAM DDR5 32GB',condition:'used',trade:'trade',price:0,image:images[2]},
      {id:ids.listings[3],productId:'ssd-nv2',category:'ssd',title:'[DEMO] Tặng SSD NVMe 1TB',condition:'new',trade:'gift',price:0,image:images[3]},
    ];
    for (const [index,listing] of listingDefinitions.entries()) {
      const product = catalog.get(listing.productId);
      await upsert(transaction,'noi_dung','ma_noi_dung',{
        ma_noi_dung:listing.id,ma_tac_gia:ids.seller,loai_noi_dung:'listing',ma_noi_dung_cha:null,
        ma_khu_vuc:'hcm',trang_thai:'open',an:false,
        du_lieu_json:JSON.stringify({catalog:listing.productId,category:listing.category,title:listing.title,
          model:product.name,condition:listing.condition,trade:listing.trade,price:listing.price,
          description:'Dữ liệu demo PCBuild để thử bộ lọc, chi tiết tin và trao đổi. Không phải tin rao hoặc giao dịch thật.',
          moderationPreviousStatus:null}),
        tao_luc:new Date(now.getTime()+index),cap_nhat_luc:now,
      });
      await upsert(transaction,'anh_tin_dang','ma_anh',{
        ma_anh:ids.images[index],ma_tin_dang:listing.id,ma_nguoi_tai:ids.seller,khoa_luu_tru:listing.image.key,
        mime_type:listing.image.mime,kich_thuoc:listing.image.size,het_han_luc:null,tao_luc:new Date(now.getTime()+index),
      });
    }

    const offerMessages = [
      {id:'pcbuild-demo-offer-message-1',senderId:ids.buyer,text:'[DEMO] Mình muốn hỏi thêm tình trạng card.',createdAt:new Date(now.getTime()+1).toISOString()},
      {id:'pcbuild-demo-offer-message-2',senderId:ids.seller,text:'[DEMO] Card minh họa, có thể thử luồng trao đổi.',createdAt:new Date(now.getTime()+2).toISOString()},
    ];
    await upsert(transaction,'de_nghi','ma_de_nghi',{
      ma_de_nghi:ids.offer,ma_tin_dang:ids.listings[0],ma_nguoi_gui:ids.buyer,loai_de_nghi:'buy',
      gia_de_nghi:6500000,noi_dung_doi:null,tin_nhan_json:JSON.stringify(offerMessages),trang_thai:'exchanging',tao_luc:now,cap_nhat_luc:now,
    });

    const postDefinitions = [
      {id:ids.posts[0],author:ids.seller,topic:'Kinh nghiệm',title:'[DEMO] Bộ PC AM5 mẫu trong ngân sách 35 triệu',body:'Bài viết tổng hợp để thử danh sách cộng đồng, trang chi tiết và bình luận. Tất cả cấu hình và tài khoản trong bài đều là dữ liệu demo.'},
      {id:ids.posts[1],author:ids.buyer,topic:'Hỏi đáp',title:'[DEMO] Chọn RAM DDR5 cho mainboard B650',body:'Câu hỏi minh họa cho khu vực hỏi đáp. Hãy kiểm tra chuẩn RAM của linh kiện trong catalog SQL trước khi chọn.'},
      {id:ids.posts[2],author:ids.seller,topic:'Góc setup',title:'[DEMO] Góc setup PC gọn cho bàn làm việc',body:'Bài viết mẫu để thử chủ đề góc setup và trạng thái yêu thích. Ảnh sản phẩm lấy từ ảnh minh họa có sẵn trong dự án.'},
    ];
    for (const [index,post] of postDefinitions.entries()) {
      await upsert(transaction,'noi_dung','ma_noi_dung',{
        ma_noi_dung:post.id,ma_tac_gia:post.author,loai_noi_dung:'post',ma_noi_dung_cha:null,
        ma_khu_vuc:null,trang_thai:null,an:false,
        du_lieu_json:JSON.stringify({topic:post.topic,title:post.title,body:post.body}),
        tao_luc:new Date(now.getTime()+index),cap_nhat_luc:now,
      });
    }
    const commentDefinitions = [
      {id:ids.comments[0],author:ids.buyer,postId:ids.posts[0],text:'[DEMO] Bình luận mẫu để kiểm thử luồng trao đổi trong cộng đồng.'},
      {id:ids.comments[1],author:ids.seller,postId:ids.posts[1],text:'[DEMO] Hãy đối chiếu chuẩn DDR5 của mainboard trong catalog.'},
    ];
    for (const comment of commentDefinitions) {
      await upsert(transaction,'noi_dung','ma_noi_dung',{
        ma_noi_dung:comment.id,ma_tac_gia:comment.author,loai_noi_dung:'comment',ma_noi_dung_cha:comment.postId,
        ma_khu_vuc:null,trang_thai:null,an:false,du_lieu_json:JSON.stringify({body:comment.text}),tao_luc:now,cap_nhat_luc:now,
      });
    }
    const interactionDefinitions = [
      {id:'pcbuild-demo-save-gpu',user:ids.buyer,type:'listing',target:ids.listings[0],action:'saved'},
      {id:'pcbuild-demo-save-cpu',user:ids.buyer,type:'listing',target:ids.listings[1],action:'saved'},
      {id:'pcbuild-demo-like-build',user:ids.buyer,type:'post',target:ids.posts[0],action:'like'},
      {id:'pcbuild-demo-like-ram',user:ids.seller,type:'post',target:ids.posts[1],action:'like'},
    ];
    for (const interaction of interactionDefinitions) {
      await upsert(transaction,'tuong_tac','ma_tuong_tac',{
        ma_tuong_tac:interaction.id,ma_nguoi_dung:interaction.user,loai_doi_tuong:interaction.type,
        ma_doi_tuong:interaction.target,loai_tuong_tac:interaction.action,tao_luc:now,
      });
    }

    const reportRows = [
      {id:ids.reports[0],reporter:ids.buyer,type:'post',target:ids.posts[1],title:postDefinitions[1].title,status:'pending',action:null,moderator:null,resolution:null,resolvedAt:null},
      {id:ids.reports[1],reporter:ids.buyer,type:'listing',target:ids.listings[3],title:listingDefinitions[3].title,status:'resolved',action:'dismiss',moderator:ids.moderator,resolution:'Đã kiểm tra; nội dung fixture được giữ nguyên.',resolvedAt:now},
    ];
    for (const report of reportRows) {
      await upsert(transaction,'bao_cao_noi_dung','ma_bao_cao',{
        ma_bao_cao:report.id,ma_nguoi_bao_cao:report.reporter,loai_doi_tuong:report.type,
        ma_doi_tuong:report.target,tieu_de_chup:report.title,ly_do:'Dữ liệu minh họa',
        chi_tiet:'Báo cáo tổng hợp để thử giao diện điều phối; không liên quan người dùng thật.',
        trang_thai:report.status,hanh_dong:report.action,ly_do_xu_ly:report.resolution,
        ma_dieu_phoi_vien:report.moderator,
        lich_su_json:report.action ? JSON.stringify([{
          id:ids.moderationLog,moderatorId:report.moderator,action:report.action,
          reason:'Fixture demo đã được giữ nguyên để kiểm thử.',createdAt:now.toISOString(),
        }]) : '[]',
        tao_luc:now,xu_ly_luc:report.resolvedAt,
      });
    }

    const shareTokenHash = crypto.createHash('sha256').update(localCredentials.sharedBuildToken).digest('hex');
    const snapshot = {
      id:ids.build,name:'DEMO: PC AM5 chơi game',budget:35000000,areaId:'hcm',
      components:componentSnapshot,totalPrice,sharedBy:accountDefinitions[0].name,
      sharedAt:now.toISOString(),disclaimer:'Snapshot dữ liệu demo; giá và tương thích chỉ phục vụ kiểm thử.',
    };
    await upsert(transaction,'cau_hinh','ma_cau_hinh',{
      ma_cau_hinh:ids.build,ma_nguoi_dung:ids.seller,ten_cau_hinh:'DEMO: PC AM5 chơi game',ngan_sach:35000000,
      ma_khu_vuc:'hcm',linh_kien_json:JSON.stringify(buildComponents),
      chia_se_json:JSON.stringify([{id:ids.share,tokenHash:shareTokenHash,snapshot,createdAt:now.toISOString(),expiresAt:null,revokedAt:null}]),
      phien_ban:1,trang_thai:'draft',cap_nhat_luc:now,
    });

    await transaction.commit();
    committed = true;
    console.log(JSON.stringify({
      database:TARGET_DATABASE,seed:'pcbuild-demo-v1',accounts:3,marketHistoryRows:historyRows.length,
      listings:listingDefinitions.length,communityPosts:postDefinitions.length,communityComments:commentDefinitions.length,
      offers:1,reports:2,moderationLogs:1,buildShares:1,localCredentials:'build/pcbuild-demo/demo-accounts.credentials',
    },null,2));
  } catch (error) {
    if (transaction && !committed) await transaction.rollback().catch(()=>{});
    if (!committed) {
      for (const file of createdFiles) {
        try { fs.unlinkSync(file); } catch { /* Dọn best-effort các ảnh mới khi transaction rollback. */ }
      }
    }
    throw error;
  } finally {
    await pool.close();
  }
}

main().catch((error) => {
  console.error(`Không nạp được dữ liệu demo (${error.code || error.name || 'Error'}). Không in nội dung cấu hình hoặc tài khoản.`);
  process.exitCode = 1;
});
