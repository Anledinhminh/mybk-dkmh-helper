import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const helperScriptPath = path.join(__dirname, 'mybk-dkmh-helper.user.js');
const targetUrl = 'https://mybk.hcmut.edu.vn/dkmh/dangKyMonHocForm.action';

function loadHelperCode() {
  return fs.readFileSync(helperScriptPath, 'utf8');
}

async function launchBrowser() {
  const baseOpts = {
    headless: false,
    args: [
      '--start-maximized',
      // Chống Chrome/Edge làm chậm bộ đếm 10:00:01 khi chuyển sang cửa sổ khác
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
    ignoreDefaultArgs: ['--enable-automation'],
  };

  for (const channel of ['chrome', 'msedge']) {
    try {
      console.log(`Đang mở trình duyệt (${channel}) với myBK ĐKMH Pro Helper v3...`);
      const browser = await chromium.launch({ ...baseOpts, channel });
      const context = await browser.newContext({ viewport: null });
      return { browser, context };
    } catch (err) {
      console.warn(`Không mở được ${channel}: ${err.message}`);
    }
  }
  throw new Error('Không tìm thấy Google Chrome hoặc Microsoft Edge trên máy.');
}

async function injectIfMyBK(page) {
  try {
    const url = page.url();
    const isSSO = url.includes('sso.hcmut.edu.vn');
    const isDKMH = url.includes('mybk.hcmut.edu.vn/dkmh');
    if (!isSSO && !isDKMH) return;
    const code = loadHelperCode();
    const mounted = await page.evaluate((src) => {
      if (!window.__MYBK_DKMH_HELPER_LOADED__ && !document.getElementById('mybk-helper-panel') && !document.getElementById('mybk-helper-sso-badge')) {
        const s = document.createElement('script');
        s.textContent = src;
        (document.head || document.documentElement).appendChild(s);
        s.remove();
      }
      return !!(document.getElementById('mybk-helper-panel') || document.getElementById('mybk-helper-sso-badge'));
    }, code);
    console.log(mounted ? `✅ Đã hiển thị UI Helper trên: ${url}` : `⏳ Đang chờ DOM sẵn sàng trên: ${url}`);
  } catch (_) {
    // Bỏ qua lỗi chuyển trang tạm thời trong lúc redirect SSO/F5
  }
}

function attachPageHooks(page) {
  let autoConfirmActive = false;

  page.on('domcontentloaded', () => {
    autoConfirmActive = false;
    injectIfMyBK(page);
  });
  page.on('load', () => injectIfMyBK(page));
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      autoConfirmActive = false;
      injectIfMyBK(page);
    }
  });

  // Xử lý an toàn hộp thoại native (KHÔNG gọi page.evaluate bên trong dialog để tránh deadlock!)
  page.on('dialog', async (dialog) => {
    try {
      const msg = dialog.message();
      if (autoConfirmActive) {
        console.log(`[Dialog AUTO-ACCEPT] (${dialog.type()}) ${msg}`);
        await dialog.accept();
      } else if (dialog.type() === 'alert') {
        console.log(`[Dialog ALERT] ${msg}`);
        await dialog.accept();
      } else {
        console.log(`[Dialog DISMISS] (${dialog.type()}) ${msg}`);
        await dialog.dismiss();
      }
    } catch (_) {}
  });

  // Phản chiếu log của Helper & tín hiệu auto-confirm ra Terminal
  page.on('console', (msg) => {
    const text = msg.text();
    if (text === '[myBK-Helper-Signal] AUTO_CONFIRM_ON') {
      autoConfirmActive = true;
      return;
    }
    if (text === '[myBK-Helper-Signal] AUTO_CONFIRM_OFF') {
      autoConfirmActive = false;
      return;
    }
    if (text.startsWith('[myBK-Helper')) {
      console.log(text);
    }
  });

  // Cảnh báo nếu server myBK trả về 5xx / quá tải
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('mybk.hcmut.edu.vn/dkmh') && res.status() >= 500) {
      console.warn(`⚠️ Server myBK phản hồi HTTP ${res.status()} tại: ${url}`);
    }
  });
}

(async () => {
  const initialCode = loadHelperCode();
  const { browser, context } = await launchBrowser();

  // Lớp 1: initScript tự nạp trước trên mọi trang
  await context.addInitScript({ content: initialCode });

  // Lớp 2: chủ động bơm script mới nhất mỗi lần trang myBK load xong (kể cả sau redirect SSO & F5)
  context.on('page', (p) => attachPageHooks(p));

  const page = await context.newPage();
  attachPageHooks(page);

  await page.bringToFront();
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  await injectIfMyBK(page);

  console.log('==================================================================');
  console.log('✅ Cửa sổ Chrome riêng của myBK ĐKMH Pro Helper v3 đã mở!');
  console.log('→ Đã bật chống đóng băng tab nền (đếm ngược 10:00 chuẩn dù chuyển cửa sổ).');
  console.log('→ Đăng nhập trên CỬA SỔ CHROME VỪA BẬT LÊN (có nhãn ở góc dưới phải).');
  console.log('→ Sau khi vào ĐKMH, bảng "⚡ myBK Pro v3" tự hiện & đồng bộ giờ server.');
  console.log('==================================================================');

  // Giữ tiến trình sống cho tới khi người dùng tự đóng Chrome
  const keepAlive = setInterval(() => {}, 60000);
  browser.on('disconnected', () => {
    clearInterval(keepAlive);
    console.log('Đã đóng trình duyệt.');
    process.exit(0);
  });
})();
