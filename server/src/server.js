'use strict';

const { app } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const server = app.listen(PORT, HOST, () => {
  console.log(`\n  快餐店点餐系统已启动`);
  console.log(`  本机访问:  http://localhost:${PORT}`);
  console.log(`  演示账号:  admin / admin123（管理员）  guest / guest123（顾客）`);
  console.log(`  停止服务:  Ctrl + C\n`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    console.log(`\n收到 ${sig}，正在关闭服务...`);
    server.close(() => process.exit(0));
  });
}
