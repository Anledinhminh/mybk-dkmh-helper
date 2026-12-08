// ==UserScript==
// @name         myBK DKMH Pro Helper v3 (HK262_D2)
// @namespace    https://mybk.hcmut.edu.vn/dkmh/
// @version      3.0.0
// @description  Công cụ hỗ trợ đồng bộ giờ server, giữ phiên CAS, theo dõi sĩ số trực tiếp, hẹn giờ 10:00 và đăng ký/đổi lớp tuần tự an toàn có rollback trên myBK HCMUT.
// @match        https://mybk.hcmut.edu.vn/dkmh/*
// @match        https://sso.hcmut.edu.vn/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const VERSION = '3.0.0';
  const TODAY_KEY = new Date().toISOString().slice(0, 10);

  // Storage helpers (sessionStorage + same-day localStorage backup so SSO redirects never wipe armed config)
  function storeSet(key, val) {
    try { sessionStorage.setItem(key, String(val)); } catch (_) {}
    try { localStorage.setItem(`mbk3_${TODAY_KEY}_${key}`, String(val)); } catch (_) {}
  }
  function storeGet(key, fallback = null) {
    try {
      const s = sessionStorage.getItem(key);
      if (s !== null) return s;
    } catch (_) {}
    try {
      const l = localStorage.getItem(`mbk3_${TODAY_KEY}_${key}`);
      if (l !== null) return l;
    } catch (_) {}
    return fallback;
  }
  function storeDel(key) {
    try { sessionStorage.removeItem(key); } catch (_) {}
    try { localStorage.removeItem(`mbk3_${TODAY_KEY}_${key}`); } catch (_) {}
  }

  const K_PLAN = 'mybk_helper_plan_id';
  const K_AUTORUN = 'mybk_helper_autorun_armed';
  const K_FIRE = 'mybk_helper_autorun_fire';
  const K_TARGET_TIME = 'mybk_helper_target_time';
  const K_SOUND = 'mybk_helper_sound';
  const K_KEEPALIVE = 'mybk_helper_keepalive';
  const K_SNIPE = 'mybk_helper_autosnipe';
  const K_OVERRIDES = 'mybk_helper_overrides';
  const K_LOGS = 'mybk_helper_logs_v3';

  // =========================================================================
  // 0. NHÃN NHẬN DIỆN TRÊN TRANG ĐĂNG NHẬP SSO
  // =========================================================================
  if (location.hostname === 'sso.hcmut.edu.vn') {
    const showBadge = () => {
      if (document.getElementById('mybk-helper-sso-badge') || !document.body) return;
      const armed = storeGet(K_AUTORUN) === '1';
      const b = document.createElement('div');
      b.id = 'mybk-helper-sso-badge';
      b.style.cssText = [
        'position:fixed', 'right:18px', 'bottom:18px', 'z-index:2147483647',
        'background:linear-gradient(135deg,#0f172a,#1e293b)', 'color:#e2e8f0',
        `border:1px solid ${armed ? 'rgba(250,204,21,0.75)' : 'rgba(56,189,248,0.55)'}`,
        'border-radius:12px', 'padding:12px 16px',
        'font-family:system-ui,-apple-system,Segoe UI,sans-serif',
        'font-size:13px', 'line-height:1.45', 'box-shadow:0 12px 30px rgba(0,0,0,0.45)',
        'display:flex', 'align-items:center', 'gap:10px', 'max-width:380px',
      ].join(';');
      b.innerHTML = `
        <span style="width:10px;height:10px;border-radius:50%;background:${armed ? '#facc15' : '#22c55e'};box-shadow:0 0 10px ${armed ? '#facc15' : '#22c55e'};flex:none;"></span>
        <div>
          <div style="font-weight:700;color:#38bdf8;">myBK ĐKMH Pro v${VERSION} đã sẵn sàng</div>
          <div style="font-size:11.5px;color:#94a3b8;margin-top:2px;">
            ${armed ? '⚠️ Hẹn giờ đang BẬT — đăng nhập ngay để quay lại ĐKMH!' : 'Đăng nhập tài khoản BK tại đây — bảng điều khiển sẽ tự mở khi vào ĐKMH.'}
          </div>
        </div>
      `;
      document.body.appendChild(b);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showBadge);
    else showBadge();
    setInterval(showBadge, 1500);
    return;
  }

  if (!location.hostname.includes('mybk.hcmut.edu.vn') || !location.pathname.includes('/dkmh')) return;

  if (window.__MYBK_DKMH_HELPER_LOADED__) {
    const existing = document.getElementById('mybk-helper-panel');
    if (existing) existing.style.display = 'block';
    return;
  }
  window.__MYBK_DKMH_HELPER_LOADED__ = true;
  window.__MYBK_HELPER_AUTO_CONFIRM__ = false;

  // =========================================================================
  // 1. CẤU HÌNH 3 KẾ HOẠCH (ĐÃ KIỂM CHỨNG TOÁN HỌC 0% TRÙNG TIẾT TRUNG GIAN)
  // =========================================================================
  const BASE_PLANS = {
    im1031_17: {
      id: 'im1031_17',
      label: '17 TC • IM1031 (Khởi nghiệp)',
      shortDesc: '12/18 tuần đi 3 ngày {T2, T5, T6} + 6 buổi chiều T4 • Giữ EE2035 CC03_CC07',
      keep: 'EE2035 (CC03_CC07)',
      timetable: [
        ['Thứ 2', '7–10 (5 tuần chẵn): EE2035 TN • 11–12: EE2039 LT'],
        ['Thứ 3', 'NGHỈ CẢ KỲ'],
        ['Thứ 4', '8–12 (chỉ 6 tuần lẻ): EE2039 TN • 12 tuần còn lại NGHỈ'],
        ['Thứ 5', '5–6: EE2003 • 8–9: SP1033 • 10–11: IM1031 (liền mạch!)'],
        ['Thứ 6', '2–3: EE2003 • 5–6: EE2035 • 8–11: EE2005'],
      ],
      steps: [
        { id: 's1', type: 'switch', code: 'EE2003', name: 'Trường điện từ', targets: ['CC03_CC03'], note: 'Mở T5 11-12 cho IM1031', criticalGate: true },
        { id: 's2', type: 'add_with_fallback', primary: { code: 'IM1031', target: 'CC02', name: 'Khởi nghiệp' }, fallback: { code: 'IM3001', target: 'CC01', name: 'Quản trị KD' }, note: 'Ưu tiên săn chỗ IM1031' },
        { id: 's3', type: 'switch', code: 'EE2039', name: 'Vi xử lý', targets: ['CC02_CC03', 'CC02_CC04'], note: 'Backup CC02_CC04' },
        { id: 's4', type: 'switch_sp', code: 'SP1033', name: 'KTCT Mác-Lênin', ifPrimary: 'CC01', ifFallback: 'CC02', note: 'Tự khớp theo bước 2' },
        { id: 's5', type: 'switch', code: 'EE2005', name: 'Tín hiệu & HT', targets: ['CC02_CC02'], note: 'Liền mạch T6 8-11' },
      ],
    },
    im3001_17: {
      id: 'im3001_17',
      label: '17 TC • IM3001 (3 ngày cứng)',
      shortDesc: 'Đúng 3 ngày cứng {T2, T5, T6} cả kỳ • Nghỉ T3, T4, T7, CN • Giữ EE2003',
      keep: 'EE2003 (CC02_CC02)',
      timetable: [
        ['Thứ 2', '2–3: SP1033 • 4–5: EE2003 • 9–10: EE2039 • 11–12: EE2035'],
        ['Thứ 3', 'NGHỈ CẢ KỲ'],
        ['Thứ 4', 'NGHỈ CẢ KỲ'],
        ['Thứ 5', '8–9: IM3001 • 11–12: EE2003 (ngủ sáng!)'],
        ['Thứ 6', '2–5 chẵn: EE2035 TN / 2–6 lẻ: EE2039 TN • 8–11: EE2005'],
      ],
      steps: [
        { id: 's1', type: 'add', code: 'IM3001', name: 'Quản trị KD', targets: ['CC01'], note: 'T5 8-9 (còn nhiều chỗ)' },
        { id: 's2', type: 'switch', code: 'EE2035', name: 'Mạch điện tử', targets: ['CC02_CC06'], note: 'Đổi trước EE2039', criticalGate: true },
        { id: 's3', type: 'switch', code: 'EE2039', name: 'Vi xử lý', targets: ['CC01_CC02'], note: 'T2 9-10 & T6 lẻ' },
        { id: 's4', type: 'switch', code: 'SP1033', name: 'KTCT Mác-Lênin', targets: ['CC06'], note: 'T2 2-3 liền EE2003' },
        { id: 's5', type: 'switch', code: 'EE2005', name: 'Tín hiệu & HT', targets: ['CC02_CC02'], note: 'Liền mạch T6 8-11' },
      ],
    },
    combo_20: {
      id: 'combo_20',
      label: '20 TC • IM1031 + EN1003',
      shortDesc: '4 ngày {T2, T3, T5, T6} • Nghỉ T4, T7, CN • Dọn sạch cả C & D',
      keep: 'EE2035 (CC03_CC07)',
      timetable: [
        ['Thứ 2', '7–10 (5 tuần chẵn): EE2035 TN • 11–12: EN1003'],
        ['Thứ 3', '2–6 (6 tuần lẻ): EE2039 TN • 11–12: EE2039 LT'],
        ['Thứ 4', 'NGHỈ CẢ KỲ'],
        ['Thứ 5', '5–6: EE2003 • 8–9: SP1033 • 10–11: IM1031 (liền mạch!)'],
        ['Thứ 6', '2–3: EE2003 • 5–6: EE2035 • 8–11: EE2005'],
      ],
      steps: [
        { id: 's1', type: 'switch', code: 'EE2003', name: 'Trường điện từ', targets: ['CC03_CC03'], note: 'Mở T5 11-12', criticalGate: true },
        { id: 's2', type: 'add_with_fallback', primary: { code: 'IM1031', target: 'CC02', name: 'Khởi nghiệp' }, fallback: { code: 'IM3001', target: 'CC01', name: 'Quản trị KD' }, note: 'Săn chỗ trước' },
        { id: 's3', type: 'add', code: 'EN1003', name: 'Con người & MT', targets: ['CC03'], note: 'T2 11-12' },
        { id: 's4', type: 'switch_sp', code: 'SP1033', name: 'KTCT Mác-Lênin', ifPrimary: 'CC01', ifFallback: 'CC02', note: 'Giải phóng T3 2-3' },
        { id: 's5', type: 'switch', code: 'EE2039', name: 'Vi xử lý', targets: ['CC03_CC06'], note: 'Gom trọn sang T3' },
        { id: 's6', type: 'switch', code: 'EE2005', name: 'Tín hiệu & HT', targets: ['CC02_CC02'], note: 'Liền mạch T6 8-11' },
      ],
    },
  };

  // =========================================================================
  // 2. TRẠNG THÁI TOÀN CỤC & TÙY CHỈNH
  // =========================================================================
  let currentPlanId = storeGet(K_PLAN, 'im1031_17');
  if (!BASE_PLANS[currentPlanId]) currentPlanId = 'im1031_17';

  let targetTimeStr = storeGet(K_TARGET_TIME, '10:00:01');
  if (!/^\d{2}:\d{2}:\d{2}$/.test(targetTimeStr)) targetTimeStr = '10:00:01';

  let autoRunArmed = storeGet(K_AUTORUN, '0') === '1';
  let soundEnabled = storeGet(K_SOUND, '1') !== '0';
  let keepAliveEnabled = storeGet(K_KEEPALIVE, '1') !== '0';
  let autoSnipeEnabled = storeGet(K_SNIPE, '0') === '1';

  let stepOverrides = {};
  try {
    stepOverrides = JSON.parse(storeGet(K_OVERRIDES, '{}') || '{}') || {};
  } catch (_) {
    stepOverrides = {};
  }

  let activeTab = 'plan'; // 'plan' | 'reg' | 'cfg'
  let stopRequested = false;
  let isRunning = false;
  let isWatching = false;
  let watchTimer = null;
  let stepStates = {}; // { stepId: { status, seatText, seatCounts } }
  let lastElectiveResult = null; // 'primary' | 'fallback' | null

  // Đồng bộ giờ server & trạng thái phiên
  let serverOffsetMs = 0;
  let serverSynced = false;
  let lastRttMs = null;
  let lastSyncAt = null;
  let sessionExpiredAlert = false;
  let autoResyncedT60 = false;
  let lastCountdownBeepSec = -1;

  // Lấy plan đã áp dụng override của người dùng (nếu có)
  function getActivePlan() {
    const base = BASE_PLANS[currentPlanId];
    const planOv = stepOverrides[currentPlanId] || {};
    return {
      ...base,
      steps: base.steps.map((s) => {
        const ov = planOv[s.id];
        if (!ov) return s;
        if (s.type === 'switch' || s.type === 'add') {
          return { ...s, targets: ov.targets && ov.targets.length ? ov.targets : s.targets };
        }
        if (s.type === 'switch_sp') {
          return {
            ...s,
            ifPrimary: ov.ifPrimary || s.ifPrimary,
            ifFallback: ov.ifFallback || s.ifFallback,
          };
        }
        if (s.type === 'add_with_fallback') {
          return {
            ...s,
            primary: { ...s.primary, target: ov.primaryTarget || s.primary.target },
            fallback: { ...s.fallback, target: ov.fallbackTarget || s.fallback.target },
          };
        }
        return s;
      }),
    };
  }

  function saveOverrides() {
    try { storeSet(K_OVERRIDES, JSON.stringify(stepOverrides)); } catch (_) {}
  }

  // =========================================================================
  // 3. TIỆN ÍCH CỐT LÕI, ÂM THANH & NHẬT KÝ BỀN VỮNG
  // =========================================================================
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const nowServer = () => new Date(Date.now() + serverOffsetMs);

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    if (el.offsetParent === null) {
      const style = window.getComputedStyle(el);
      if (style.position !== 'fixed') return false;
    }
    const cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }

  function getJqActive() {
    try {
      return window.jQuery && typeof window.jQuery.active === 'number' ? window.jQuery.active : 0;
    } catch (_) {
      return 0;
    }
  }

  // Web Audio API (không cần file ngoài)
  let audioCtx = null;
  function playTone(kind) {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

      const patterns = {
        tick: [[880, 0.06, 0.05]],
        ok: [[523.25, 0.08, 0.07], [659.25, 0.11, 0.08]],
        done: [[523.25, 0.07, 0.07], [659.25, 0.07, 0.07], [783.99, 0.09, 0.08], [1046.5, 0.18, 0.09]],
        warn: [[440, 0.09, 0.08], [392, 0.11, 0.08]],
        err: [[330, 0.12, 0.1], [246.94, 0.18, 0.1]],
        seat: [[783.99, 0.08, 0.08], [987.77, 0.12, 0.09]],
      };
      const notes = patterns[kind] || patterns.tick;
      let t = audioCtx.currentTime + 0.01;
      for (const [freq, dur, vol] of notes) {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = kind === 'err' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.015);
        t += dur + 0.03;
      }
    } catch (_) {}
  }

  // Persistent log across F5 reload
  let logBuffer = [];
  try {
    logBuffer = JSON.parse(sessionStorage.getItem(K_LOGS) || '[]') || [];
  } catch (_) {
    logBuffer = [];
  }

  function appendLogDOM(entry) {
    const box = document.getElementById('mybk-helper-log');
    if (!box) return;
    const palette = {
      info: '#cbd5e1',
      ok: '#4ade80',
      warn: '#facc15',
      err: '#f87171',
      step: '#38bdf8',
    };
    const row = document.createElement('div');
    row.className = 'mbk-log-line';
    row.style.color = palette[entry.level] || palette.info;
    row.textContent = `[${entry.time}] ${entry.msg}`;
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  }

  function log(msg, level = 'info') {
    const time = nowServer().toLocaleTimeString('vi-VN', { hour12: false });
    const entry = { time, msg, level };
    logBuffer.push(entry);
    if (logBuffer.length > 140) logBuffer = logBuffer.slice(-140);
    try { sessionStorage.setItem(K_LOGS, JSON.stringify(logBuffer)); } catch (_) {}
    console.log(`[myBK-Helper ${time}] ${msg}`);
    appendLogDOM(entry);
  }

  function clearLog() {
    logBuffer = [];
    try { sessionStorage.removeItem(K_LOGS); } catch (_) {}
    const box = document.getElementById('mybk-helper-log');
    if (box) box.innerHTML = '';
  }

  function hydrateLogDOM() {
    const box = document.getElementById('mybk-helper-log');
    if (!box) return;
    box.innerHTML = '';
    logBuffer.forEach(appendLogDOM);
  }

  function checkStopped() {
    if (stopRequested) throw new Error('USER_STOPPED');
  }

  async function waitFor(fn, timeoutMs = 20000, intervalMs = 120) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      checkStopped();
      const val = fn();
      if (val) return val;
      await sleep(intervalMs);
    }
    return null;
  }

  // Chờ cả overlay loading lẫn jQuery AJAX đều kết thúc sạch
  async function waitLoadingDone(timeoutMs = 15000) {
    let quietStreak = 0;
    await waitFor(() => {
      const loaders = document.querySelectorAll('.p-loading-container, .ploading, .loading-overlay, .blockUI');
      for (const el of loaders) {
        if (isVisible(el)) {
          quietStreak = 0;
          return false;
        }
      }
      if (getJqActive() > 0) {
        quietStreak = 0;
        return false;
      }
      quietStreak += 1;
      return quietStreak >= 2;
    }, timeoutMs, 80);
  }

  function isOnEditPage() {
    return !!document.getElementById('txtMSMHSearch') && !!document.getElementById('btnMSMHSearch');
  }

  // =========================================================================
  // 4. ĐỒNG BỘ GIỜ SERVER (HTTP Date HEADER) & GIỮ PHIÊN CAS
  // =========================================================================
  async function syncServerTime(silent = false) {
    const url = location.href.split('#')[0];
    const tryReq = async (method) => {
      const t0 = Date.now();
      const res = await fetch(url, {
        method,
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'follow',
      });
      const t1 = Date.now();
      return { res, t0, t1 };
    };

    try {
      let attempt = await tryReq('HEAD');
      if (!attempt.res.headers.get('date') && attempt.res.ok) {
        attempt = await tryReq('GET');
      }
      const { res, t0, t1 } = attempt;
      const rtt = t1 - t0;
      lastRttMs = rtt;
      lastSyncAt = Date.now();

      // Kiểm tra phiên CAS bị đá ra SSO
      if ((res.url && res.url.includes('sso.hcmut.edu.vn')) || res.status === 401 || res.status === 403) {
        sessionExpiredAlert = true;
        playTone('err');
        log('🚨 CẢNH BÁO PHIÊN ĐĂNG NHẬP HẾT HẠN (bị chuyển về SSO)! Hãy F5 đăng nhập lại ngay trước 10:00!', 'err');
        updateStatusHeader();
        return false;
      }
      sessionExpiredAlert = false;

      const dateHdr = res.headers.get('date');
      if (dateHdr) {
        const srvMs = Date.parse(dateHdr);
        if (!Number.isNaN(srvMs)) {
          serverOffsetMs = srvMs - Math.round((t0 + t1) / 2);
          serverSynced = true;
          if (!silent) {
            const sign = serverOffsetMs >= 0 ? '+' : '';
            log(`⏱️ Đã đồng bộ giờ server myBK: lệch ${sign}${(serverOffsetMs / 1000).toFixed(2)}s (RTT ${rtt}ms).`, 'ok');
          }
          updateStatusHeader();
          return true;
        }
      }
      if (!silent) log(`⏱️ Ping server OK (RTT ${rtt}ms), không có header Date — dùng giờ máy.`, 'info');
      return true;
    } catch (e) {
      if (!silent) log(`⚠️ Không đồng bộ được giờ server (${e.message}) — tiếp tục dùng giờ máy.`, 'warn');
      return false;
    }
  }

  // =========================================================================
  // 5. ĐỌC & PHÂN LOẠI TOAST / MODAL THÔNG BÁO
  // =========================================================================
  function readToastItems() {
    const alerts = Array.from(document.querySelectorAll(
      '.alert[data-notify="container"], .alert-danger, .alert-warning, .alert-success, .alert-info'
    ));
    return alerts
      .filter((el) => isVisible(el) && !el.closest('#mybk-helper-panel'))
      .map((el) => ({
        text: norm(el.innerText.replace(/^×/, '')),
        cls: (el.className || '').toLowerCase(),
      }))
      .filter((x) => x.text);
  }

  function readToasts() {
    return readToastItems().map((x) => x.text);
  }

  function classifyToasts(items) {
    const joined = items.map((x) => x.text).join(' | ');
    if (!joined) return { kind: 'NONE', code: null, text: '' };

    if (/hết phiên|đăng nhập lại|session/i.test(joined)) return { kind: 'ERROR', code: 'SESSION', text: joined };
    if (/sai nhóm lớp|không đúng nhóm|không thuộc chương trình/i.test(joined)) return { kind: 'ERROR', code: 'WRONG_GROUP', text: joined };
    if (/đã đăng ký môn|đã đăng ký học phần|đã có trong danh sách/i.test(joined)) return { kind: 'ERROR', code: 'ALREADY_REGISTERED', text: joined };
    if (/trùng lịch|trùng tiết|trùng thời khóa biểu/i.test(joined)) return { kind: 'ERROR', code: 'CONFLICT', text: joined };
    if (/hết chỗ|đã đầy|quá sĩ số|vượt sĩ số|sĩ số tối đa|full/i.test(joined)) return { kind: 'ERROR', code: 'FULL', text: joined };
    if (/vượt quá.*tín chỉ|tối đa.*tín chỉ/i.test(joined)) return { kind: 'ERROR', code: 'CREDIT_LIMIT', text: joined };
    if (/chưa tới thời gian|hết thời gian|đã khóa|bị khóa|không trong đợt|chưa mở/i.test(joined)) return { kind: 'ERROR', code: 'LOCKED', text: joined };

    const anyDanger = items.some((x) => x.cls.includes('alert-danger'));
    const anySuccess = items.some((x) => x.cls.includes('alert-success')) || /thành công/i.test(joined);
    if (anyDanger || /lỗi|không thể|thất bại|không thành công/i.test(joined)) {
      return { kind: 'ERROR', code: 'ERROR', text: joined };
    }
    if (anySuccess) return { kind: 'SUCCESS', code: 'SUCCESS', text: joined };
    return { kind: 'INFO', code: 'INFO', text: joined };
  }

  function clearToasts() {
    document.querySelectorAll('.alert[data-notify="container"] button.close, .alert button.close').forEach((btn) => {
      if (!btn.closest('#mybk-helper-panel')) {
        try { btn.click(); } catch (_) {}
      }
    });
  }

  function findVisibleConfirmModalButton() {
    const selectors = [
      '.modal.in button', '.modal.show button', '.bootbox button',
      '.swal2-container button', '.sweet-alert button', '.ui-dialog button',
    ];
    const btns = Array.from(document.querySelectorAll(selectors.join(', ')))
      .filter((b) => isVisible(b) && !b.disabled && !b.closest('#mybk-helper-panel'));
    if (!btns.length) return null;

    // Ưu tiên nút xác nhận rõ ràng, tránh nút Đóng/Không/Cancel
    const rejectRe = /^(đóng|không|cancel|close|thoát|bỏ qua|×)$/i;
    const confirmRe = /đồng ý|xác nhận|xóa|xoá|hủy đăng ký|huỷ đăng ký|có|ok|yes|confirm/i;

    for (const b of btns) {
      const t = norm(b.innerText || b.value);
      if (!t || rejectRe.test(t)) continue;
      if (confirmRe.test(t)) return b;
    }
    // Fallback: nút primary/danger/confirm trong modal
    return btns.find((b) => {
      const t = norm(b.innerText || b.value);
      const cls = (b.className || '').toLowerCase();
      return !rejectRe.test(t) && (cls.includes('btn-primary') || cls.includes('btn-danger') || cls.includes('swal2-confirm') || cls.includes('confirm'));
    }) || null;
  }

  async function autoClickConfirmModalIfAny(waitMs = 2200, stopWhenFn = null) {
    const start = Date.now();
    while (Date.now() - start < waitMs) {
      checkStopped();
      if (stopWhenFn && stopWhenFn()) return false;
      const btn = findVisibleConfirmModalButton();
      if (btn) {
        log(`→ Tự bấm nút xác nhận hộp thoại: "${norm(btn.innerText || 'OK')}"`, 'info');
        btn.click();
        return true;
      }
      await sleep(90);
    }
    return false;
  }

  // =========================================================================
  // 6. TỰ ĐỘNG ĐIỀU HƯỚNG VÀO HK262_D2 -> ĐĂNG KÝ/ HIỆU CHỈNH
  // =========================================================================
  async function navigateToEditPage() {
    if (isOnEditPage()) {
      await waitLoadingDone();
      return true;
    }
    log('📂 Đang tự động vào đợt HK262_D2 → ĐĂNG KÝ/ HIỆU CHỈNH...', 'step');

    const findEditBtn = () => {
      const btns = Array.from(document.querySelectorAll('button, a, input[type="button"]'));
      return btns.find((b) => isVisible(b) && /đăng ký\s*\/\s*hiệu chỉnh/i.test(norm(b.innerText || b.value)));
    };

    let editBtn = findEditBtn();
    if (!editBtn) {
      const findHkRow = () => {
        const rows = Array.from(document.querySelectorAll('tr'));
        return rows.find((r) => isVisible(r) && norm(r.innerText).includes('HK262_D2'));
      };
      const hkRow = await waitFor(findHkRow, 8000, 150);
      if (!hkRow) {
        log('❌ Không tìm thấy đợt HK262_D2 trên trang này. Hãy bấm vào "ĐĂNG KÝ MÔN HỌC" ở menu trên.', 'err');
        return false;
      }
      log('→ Bấm chọn đợt HK262_D2...', 'info');
      hkRow.click();
      editBtn = await waitFor(findEditBtn, 15000, 150);
      if (!editBtn) {
        log('❌ Chưa thấy nút "ĐĂNG KÝ/ HIỆU CHỈNH" sau khi bấm HK262_D2.', 'err');
        return false;
      }
    }

    log('→ Bấm nút "ĐĂNG KÝ/ HIỆU CHỈNH"...', 'info');
    editBtn.click();
    const ok = await waitFor(isOnEditPage, 15000, 150);
    if (ok) {
      await waitLoadingDone();
      log('✅ Đã vào trang ĐĂNG KÝ/ HIỆU CHỈNH (HK262_D2)!', 'ok');
      updateStatusHeader();
      renderRegisteredAudit();
      return true;
    }
    log('❌ Hết giờ chờ khi mở trang ĐĂNG KÝ/ HIỆU CHỈNH.', 'err');
    return false;
  }

  // =========================================================================
  // 7. ĐỌC PHIẾU ĐĂNG KÝ HIỆN TẠI & NHẬN DIỆN MỞ KHÓA CHÍNH XÁC
  // =========================================================================
  function getRegisteredPanels() {
    const root = document.getElementById('divKetQuaDangKyResponse');
    if (!root) return [];
    const panels = Array.from(root.querySelectorAll('.panel.panel-default'));
    return panels.map((panel) => {
      const titleEl = panel.querySelector('.panel-title');
      const titleText = norm(titleEl ? titleEl.innerText : '');
      const codeMatch = titleText.match(/\b([A-Z]{2,4}\d{4})\b/);
      const code = codeMatch ? codeMatch[1] : '';

      let group = '';
      const tds = panel.querySelectorAll('.panel-body table tr td.item_list');
      if (tds.length > 0) {
        group = norm(tds[0].innerText);
      } else {
        const anyTd = panel.querySelector('.panel-body table tbody tr td');
        if (anyTd) group = norm(anyTd.innerText);
      }

      // Đọc số tín chỉ nếu có trong tiêu đề hoặc ô bảng
      let credits = null;
      const tcMatch = titleText.match(/(\d+(?:\.\d+)?)\s*(?:TC|tín chỉ)/i);
      if (tcMatch) credits = parseFloat(tcMatch[1]);

      // Phân biệt Danh sách nháp vs Danh sách đã đăng ký
      let isDraft = false;
      let cur = panel;
      while (cur && cur !== root) {
        let prev = cur.previousElementSibling;
        let decided = false;
        while (prev) {
          const t = norm(prev.innerText).toLowerCase();
          if (t.includes('danh sách nháp')) { isDraft = true; decided = true; break; }
          if (t.includes('danh sách đã đăng ký')) { isDraft = false; decided = true; break; }
          prev = prev.previousElementSibling;
        }
        if (decided) break;
        cur = cur.parentElement;
      }

      return { panel, code, group, titleText, credits, isDraft };
    }).filter((x) => x.code);
  }

  function findRegistered(code) {
    return getRegisteredPanels().find((p) => p.code === code && !p.isDraft) || null;
  }

  function findDraft(code) {
    return getRegisteredPanels().find((p) => p.code === code && p.isDraft) || null;
  }

  function findCancelButton(panel) {
    const candidates = Array.from(panel.querySelectorAll('button, a, i'));
    for (const el of candidates) {
      if (el.tagName === 'I') {
        const cls = (el.className || '').toLowerCase();
        if (/fa-trash|fa-times|fa-close|fa-remove|glyphicon-trash|glyphicon-remove/.test(cls)) {
          const target = el.closest('button, a') || el;
          if (isVisible(target) && !target.disabled && !target.classList.contains('disabled')) {
            return target;
          }
        }
        continue;
      }
      if (!isVisible(el) || el.disabled || el.classList.contains('disabled')) continue;
      const oc = (el.getAttribute('onclick') || '').toLowerCase();
      const txt = norm(el.innerText).toLowerCase();
      const title = (el.getAttribute('title') || '').toLowerCase();
      const cls = (el.className || '').toLowerCase();
      const hasIcon = !!el.querySelector('.fa-trash, .fa-trash-o, .fa-times, .fa-close, .fa-remove, .fa-minus, .glyphicon-trash, .glyphicon-remove');
      if (
        hasIcon ||
        cls.includes('btn-danger') ||
        /xoa|huy|delete|remove/.test(oc) ||
        /hủy|huỷ|xóa|xoá/.test(txt) ||
        /hủy|huỷ|xóa|xoá/.test(title)
      ) {
        return el;
      }
    }
    return null;
  }

  function getPortalLockState() {
    const root = document.getElementById('divKetQuaDangKyResponse');
    if (!root) return { unlocked: false, regs: [], drafts: [], reason: 'CHUA_VAO_TRANG' };
    const all = getRegisteredPanels();
    const regs = all.filter((x) => !x.isDraft);
    const drafts = all.filter((x) => x.isDraft);
    const hasCancel = regs.some((r) => !!findCancelButton(r.panel));
    const visibleLocks = Array.from(root.querySelectorAll('.fa-lock')).filter(isVisible);
    const hasLockIcon = visibleLocks.length > 0;
    const unlocked = hasCancel || (regs.length > 0 && !hasLockIcon);
    return { unlocked, hasCancel, hasLockIcon, regs, drafts };
  }

  // =========================================================================
  // 8. TÌM KIẾM & ĐỌC SĨ SỐ (MUTATIONOBSERVER + JQUERY-AWARE + AUTO RETRY)
  // =========================================================================
  async function searchAndExpandOnce(courseCode) {
    checkStopped();
    const code = courseCode.trim().toUpperCase();
    const input = document.getElementById('txtMSMHSearch');
    const btn = document.getElementById('btnMSMHSearch');
    if (!input || !btn) throw new Error('Chưa ở trang ĐĂNG KÝ/ HIỆU CHỈNH.');

    await waitLoadingDone();

    input.value = code;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    const respContainer = document.getElementById('divMonHocMoLopResponse');
    const oldTable = document.getElementById('tblMonHocMoLop');
    if (oldTable) oldTable.setAttribute('data-helper-stale', '1');

    let mutated = false;
    let observer = null;
    if (respContainer) {
      observer = new MutationObserver(() => { mutated = true; });
      observer.observe(respContainer, { childList: true, subtree: true });
    }

    try {
      btn.click();

      const row = await waitFor(() => {
        const resp = document.getElementById('divMonHocMoLopResponse');
        if (!resp) return null;
        const tbl = document.getElementById('tblMonHocMoLop');
        if (tbl && tbl.getAttribute('data-helper-stale') === '1') return null;
        const tableReplaced = tbl && tbl !== oldTable;
        const isFresh = mutated || tableReplaced || resp !== respContainer;
        if (!isFresh) return null;
        if (getJqActive() > 0) return null;

        const rows = Array.from(document.querySelectorAll('#tblMonHocMoLop tr[id^="monHoc"]'));
        for (const r of rows) {
          if (norm(r.innerText).toUpperCase().includes(code)) return r;
        }
        const respText = norm(resp.innerText).toLowerCase();
        if (respText.includes('không được mở') || respText.includes('không tìm thấy')) {
          return 'NOT_FOUND';
        }
        if (mutated && !tbl && rows.length === 0 && respText.length > 0 && !/đang tải|loading/i.test(respText)) {
          return 'NOT_FOUND';
        }
        return null;
      }, 18000, 100);

      if (!row) return { found: false, timeout: true, groups: [] };
      if (row === 'NOT_FOUND') return { found: false, timeout: false, groups: [] };

      const numId = row.id.replace('monHoc', '');
      let detailDiv = document.getElementById(`divTKBMonHoc${numId}`);
      if (!detailDiv || detailDiv.querySelectorAll('tr').length <= 1 || !isVisible(detailDiv)) {
        row.click();
        detailDiv = await waitFor(() => {
          const d = document.getElementById(`divTKBMonHoc${numId}`);
          if (!d) return null;
          if (getJqActive() > 0) return null;
          return d.querySelectorAll('tr').length > 1 ? d : null;
        }, 18000, 100);
      }

      if (!detailDiv) return { found: true, timeout: true, numId, groups: [] };
      await waitLoadingDone(5000);

      const groups = [];
      const trs = Array.from(detailDiv.querySelectorAll('tr'));
      for (const tr of trs) {
        // Bỏ qua bảng con lịch học (.table)
        const parentTbl = tr.closest('table');
        if (parentTbl && parentTbl.classList.contains('table')) continue;
        const tds = Array.from(tr.children).filter((c) => c.tagName === 'TD');
        if (tds.length < 4) continue;
        const grpName = norm(tds[0].innerText);
        const capText = norm(tds[1].innerText);
        const lang = norm(tds[2].innerText);
        const capMatch = capText.match(/^(\d+)\s*\/\s*(\d+)$/);
        if (!capMatch) continue;
        const dk = parseInt(capMatch[1], 10);
        const max = parseInt(capMatch[2], 10);
        const chooseBtn = tr.querySelector('button[onclick*="dangKyNhomLopMonHoc"], button.btn-primary');
        groups.push({
          group: grpName,
          dk,
          max,
          seatsLeft: max - dk,
          lang,
          chooseBtn: chooseBtn && isVisible(chooseBtn) && !chooseBtn.disabled ? chooseBtn : null,
          rowEl: tr,
        });
      }

      return { found: true, timeout: false, numId, groups };
    } finally {
      if (observer) observer.disconnect();
    }
  }

  async function searchAndExpand(courseCode, retries = 1) {
    let info = await searchAndExpandOnce(courseCode);
    if (info.timeout && retries > 0) {
      log(`⏳ Tìm ${courseCode} bị chậm mạng — thử lại nhẹ sau 1.2s...`, 'warn');
      await sleep(1200);
      info = await searchAndExpandOnce(courseCode);
    }
    return info;
  }

  // =========================================================================
  // 9. HỦY LỚP CŨ / ĐĂNG KÝ MỚI / ĐỔI LỚP AN TOÀN CÓ ROLLBACK
  // =========================================================================
  async function cancelExistingCourse(courseCode) {
    const reg = findRegistered(courseCode);
    if (!reg) return true;

    const cancelBtn = findCancelButton(reg.panel);
    if (!cancelBtn) {
      log(`❌ Không tìm thấy nút Hủy hiển thị của ${courseCode} (${reg.group}). Phiếu có thể chưa mở khóa!`, 'err');
      return false;
    }

    clearToasts();
    const origConfirm = window.confirm;
    window.confirm = () => true;
    window.__MYBK_HELPER_AUTO_CONFIRM__ = true;
    console.log('[myBK-Helper-Signal] AUTO_CONFIRM_ON');

    try {
      log(`→ Hủy lớp cũ ${courseCode} (${reg.group})...`, 'info');
      cancelBtn.click();

      // Chủ động chờ & bấm nút đồng ý trên modal xác nhận nếu myBK mở hộp thoại Bootstrap/Bootbox/Swal
      const modalPromise = autoClickConfirmModalIfAny(2400, () => !findRegistered(courseCode));
      const removedPromise = waitFor(() => {
        if (!findRegistered(courseCode)) return 'REMOVED';
        const tc = classifyToasts(readToastItems());
        if (tc.kind === 'ERROR') return tc;
        return null;
      }, 20000, 120);

      const result = await removedPromise;
      await modalPromise;
      await waitLoadingDone(8000);

      if (result === 'REMOVED' || !findRegistered(courseCode)) {
        log(`✓ Đã hủy ${courseCode} (${reg.group}).`, 'ok');
        renderRegisteredAudit();
        await sleep(220);
        return true;
      }

      const msg = (result && result.text) || readToasts().join(' | ') || '(trống)';
      log(`⚠️ Hủy ${courseCode} chưa thành công: ${msg}`, 'warn');
      return false;
    } finally {
      window.confirm = origConfirm;
      window.__MYBK_HELPER_AUTO_CONFIRM__ = false;
      console.log('[myBK-Helper-Signal] AUTO_CONFIRM_OFF');
    }
  }

  async function registerGroup(courseCode, targetGroup, preloadedInfo = null) {
    const info = preloadedInfo || await searchAndExpand(courseCode);
    if (!info.found) {
      log(`❌ Không tìm thấy môn ${courseCode}.`, 'err');
      return { ok: false, code: info.timeout ? 'TIMEOUT' : 'NOT_FOUND', reason: info.timeout ? 'TIMEOUT' : 'NOT_FOUND' };
    }

    const g = info.groups.find((x) => x.group === targetGroup);
    if (!g) {
      log(`❌ Không thấy nhóm ${targetGroup} của ${courseCode}.`, 'err');
      return { ok: false, code: 'GROUP_NOT_FOUND', reason: 'GROUP_NOT_FOUND' };
    }
    if (g.seatsLeft <= 0) {
      log(`⚠️ ${courseCode} ${targetGroup} đã HẾT CHỖ (${g.dk}/${g.max}).`, 'warn');
      return { ok: false, code: 'FULL', reason: `FULL (${g.dk}/${g.max})` };
    }
    if (!g.chooseBtn) {
      log(`⚠️ ${courseCode} ${targetGroup} (${g.dk}/${g.max}) chưa có nút Chọn khả dụng.`, 'warn');
      return { ok: false, code: 'NO_BUTTON', reason: 'NO_BUTTON' };
    }

    clearToasts();
    const origConfirm = window.confirm;
    window.confirm = () => true;
    window.__MYBK_HELPER_AUTO_CONFIRM__ = true;
    console.log('[myBK-Helper-Signal] AUTO_CONFIRM_ON');

    try {
      log(`→ Bấm Chọn ${courseCode} ${targetGroup} (${g.dk}/${g.max})...`, 'info');
      g.chooseBtn.click();

      // Đề phòng myBK hiện hộp thoại xác nhận khi đăng ký
      autoClickConfirmModalIfAny(900, () => {
        const r = findRegistered(courseCode);
        return !!(r && r.group === targetGroup);
      }).catch(() => {});

      let sawSuccessToast = false;
      const settled = await waitFor(() => {
        const reg = findRegistered(courseCode);
        if (reg && reg.group === targetGroup) return { status: 'REGISTERED' };

        const tc = classifyToasts(readToastItems());
        if (tc.kind === 'ERROR') return { status: 'ERROR_TOAST', tc };
        if (tc.kind === 'SUCCESS' && !sawSuccessToast) {
          sawSuccessToast = true;
          log(`ℹ️ Server báo thành công cho ${courseCode} ${targetGroup} — đang chờ bảng Phiếu ĐK cập nhật...`, 'info');
        }
        return null;
      }, 22000, 120);

      await waitLoadingDone(8000);
      const afterReg = findRegistered(courseCode);
      if (afterReg && afterReg.group === targetGroup) {
        log(`✅ THÀNH CÔNG: ${courseCode} → ${targetGroup}!`, 'ok');
        playTone('ok');
        renderRegisteredAudit();
        return { ok: true, group: targetGroup };
      }

      const draft = findDraft(courseCode);
      if (draft && draft.group === targetGroup) {
        log(`⚠️ ${courseCode} ${targetGroup} đang nằm ở "Danh sách nháp" — hãy kiểm tra nút xác nhận trên trang.`, 'warn');
      }

      const finalTc = (settled && settled.tc) || classifyToasts(readToastItems());
      const reason = finalTc.text || 'Hết giờ chờ phản hồi từ server';
      const code = finalTc.code || 'TIMEOUT';
      log(`❌ Chưa vào được ${courseCode} ${targetGroup}: ${reason}`, 'err');
      return { ok: false, code, reason };
    } finally {
      window.confirm = origConfirm;
      window.__MYBK_HELPER_AUTO_CONFIRM__ = false;
      console.log('[myBK-Helper-Signal] AUTO_CONFIRM_OFF');
    }
  }

  async function safeSwitchCourse(courseCode, targetList) {
    const cur = findRegistered(courseCode);
    if (cur && targetList.includes(cur.group)) {
      log(`✓ ${courseCode} đã ở đúng nhóm ${cur.group}.`, 'ok');
      return { ok: true, group: cur.group, skipped: true };
    }

    // 1. LUÔN kiểm tra lớp mới còn chỗ TRƯỚC khi chạm vào lớp cũ
    const info = await searchAndExpand(courseCode);
    if (!info.found) {
      log(`⚠️ Không tìm thấy ${courseCode} → giữ nguyên lớp cũ ${cur ? cur.group : ''}.`, 'warn');
      return { ok: false, code: info.timeout ? 'TIMEOUT' : 'NOT_FOUND' };
    }

    const openTargets = [];
    for (const t of targetList) {
      const g = info.groups.find((x) => x.group === t);
      if (g && g.seatsLeft > 0) {
        openTargets.push(g);
      } else if (g) {
        log(`⚠️ ${courseCode} ${t} đã đầy (${g.dk}/${g.max}).`, 'warn');
      } else {
        log(`⚠️ Không thấy nhóm ${t} của ${courseCode}.`, 'warn');
      }
    }

    if (openTargets.length === 0) {
      log(`🛡️ AN TOÀN: Tất cả nhóm đích của ${courseCode} đã đầy → KHÔNG hủy lớp cũ (${cur ? cur.group : 'chưa có'})!`, 'warn');
      return { ok: false, code: 'FULL' };
    }

    const primaryChoice = openTargets[0];
    log(`✓ ${courseCode} ${primaryChoice.group} còn ${primaryChoice.seatsLeft} chỗ (${primaryChoice.dk}/${primaryChoice.max}).`, 'ok');

    let canceledOld = false;

    // 2. Thử đăng ký trực tiếp nếu có nút Chọn; nếu không có nút Chọn HOẶC server báo đã đăng ký môn -> hủy lớp cũ rồi đăng ký lại
    if (!cur) {
      const rDirect = await registerGroup(courseCode, primaryChoice.group, info);
      if (rDirect.ok) return { ok: true, group: primaryChoice.group };
    } else if (primaryChoice.chooseBtn) {
      const rDirect = await registerGroup(courseCode, primaryChoice.group, info);
      if (rDirect.ok) return { ok: true, group: primaryChoice.group };

      if (rDirect.code === 'ALREADY_REGISTERED' || rDirect.code === 'CONFLICT') {
        log(`ℹ️ myBK yêu cầu hủy lớp cũ ${courseCode} (${cur.group}) trước khi sang ${primaryChoice.group}...`, 'info');
        const recheck = await searchAndExpand(courseCode);
        const reG = recheck.groups.find((x) => x.group === primaryChoice.group);
        if (!reG || reG.seatsLeft <= 0) {
          log(`🛡️ AN TOÀN: ${courseCode} ${primaryChoice.group} vừa hết chỗ → giữ nguyên ${cur.group}!`, 'warn');
          return { ok: false, code: 'FULL' };
        }
        canceledOld = await cancelExistingCourse(courseCode);
        if (!canceledOld) return { ok: false, code: 'CANCEL_FAILED' };

        const rAfterCancel = await registerGroup(courseCode, primaryChoice.group);
        if (rAfterCancel.ok) return { ok: true, group: primaryChoice.group };
      }
    } else {
      // Không có nút Chọn khi đang giữ lớp cũ -> hủy lớp cũ rồi chọn lớp mới
      canceledOld = await cancelExistingCourse(courseCode);
      if (!canceledOld) return { ok: false, code: 'CANCEL_FAILED' };

      const rAfterCancel = await registerGroup(courseCode, primaryChoice.group);
      if (rAfterCancel.ok) return { ok: true, group: primaryChoice.group };
    }

    // 3. Thử các nhóm dự phòng còn lại trong targetList
    for (const t of targetList) {
      if (t === primaryChoice.group) continue;
      log(`→ Thử nhóm dự phòng ${courseCode} ${t}...`, 'warn');
      if (cur && findRegistered(courseCode)) {
        // Vẫn đang giữ lớp cũ -> kiểm tra chỗ trước khi hủy
        const subInfo = await searchAndExpand(courseCode);
        const subG = subInfo.groups.find((x) => x.group === t);
        if (!subG || subG.seatsLeft <= 0) {
          log(`⚠️ Dự phòng ${courseCode} ${t} đã đầy.`, 'warn');
          continue;
        }
        if (subG.chooseBtn) {
          const rTry = await registerGroup(courseCode, t, subInfo);
          if (rTry.ok) return { ok: true, group: t };
          if (rTry.code === 'ALREADY_REGISTERED' || rTry.code === 'CONFLICT') {
            canceledOld = await cancelExistingCourse(courseCode);
            if (!canceledOld) break;
            const rTry2 = await registerGroup(courseCode, t);
            if (rTry2.ok) return { ok: true, group: t };
          }
        } else {
          canceledOld = await cancelExistingCourse(courseCode);
          if (!canceledOld) break;
          const rTry2 = await registerGroup(courseCode, t);
          if (rTry2.ok) return { ok: true, group: t };
        }
      } else {
        const r2 = await registerGroup(courseCode, t);
        if (r2.ok) return { ok: true, group: t };
      }
    }

    // 4. ROLLBACK CÓ XÁC THỰC (2 lần thử) nếu đã hủy lớp cũ mà không vào được lớp mới
    if (cur && !findRegistered(courseCode)) {
      log(`🛡️ ROLLBACK: Không vào được lớp mới → đang khôi phục lớp cũ ${courseCode} ${cur.group}...`, 'warn');
      playTone('warn');
      for (let attempt = 1; attempt <= 2; attempt++) {
        const rb = await registerGroup(courseCode, cur.group);
        if (rb.ok) {
          log(`🛡️ Đã khôi phục an toàn lớp cũ ${courseCode} ${cur.group}!`, 'ok');
          return { ok: false, code: 'ROLLED_BACK' };
        }
        if (attempt < 2) await sleep(1000);
      }
      playTone('err');
      log(`🚨 KHẨN CẤP: Khôi phục ${courseCode} ${cur.group} chưa thành công — hãy kiểm tra thủ công ngay!`, 'err');
    }

    return { ok: false, code: 'FAILED' };
  }

  // =========================================================================
  // 10. THỰC THI TỪNG BƯỚC, QUÉT SĨ SỐ, LIVE WATCHER & ĐĂNG KÝ
  // =========================================================================
  function setStepState(stepId, status, seatText) {
    stepStates[stepId] = {
      status: status || (stepStates[stepId] ? stepStates[stepId].status : 'idle'),
      seatText: seatText !== undefined ? seatText : (stepStates[stepId] ? stepStates[stepId].seatText : ''),
    };
    renderStepList();
  }

  async function executeSingleStep(step) {
    setStepState(step.id, 'running');
    if (step.type === 'switch') {
      const res = await safeSwitchCourse(step.code, step.targets);
      setStepState(step.id, res.ok ? 'done' : 'error', res.ok ? `Đã vào ${res.group}` : undefined);
      return res;
    }

    if (step.type === 'add') {
      const existing = findRegistered(step.code);
      if (existing) {
        log(`✓ Đã có sẵn ${step.code} (${existing.group}).`, 'ok');
        setStepState(step.id, 'done', `Đã có ${existing.group}`);
        return { ok: true, group: existing.group };
      }
      for (const t of step.targets) {
        let res = await registerGroup(step.code, t);
        if (!res.ok && res.code === 'TIMEOUT') {
          log(`⏳ ${step.code} ${t} timeout — thử lại 1 lần sau 1.2s...`, 'warn');
          await sleep(1200);
          res = await registerGroup(step.code, t);
        }
        if (res.ok) {
          setStepState(step.id, 'done', `Đã vào ${t}`);
          return { ok: true, group: t };
        }
      }
      setStepState(step.id, 'error');
      return { ok: false };
    }

    if (step.type === 'add_with_fallback') {
      const p = step.primary;
      const fb = step.fallback;
      if (findRegistered(p.code)) {
        lastElectiveResult = 'primary';
        log(`✓ Đã có sẵn ${p.code}.`, 'ok');
        setStepState(step.id, 'done', `Đã có ${p.code} ${p.target}`);
        return { ok: true, mode: 'primary' };
      }
      if (findRegistered(fb.code)) {
        lastElectiveResult = 'fallback';
        log(`✓ Đã có sẵn dự phòng ${fb.code}.`, 'ok');
        setStepState(step.id, 'backup', `Dự phòng ${fb.code} ${fb.target}`);
        return { ok: true, mode: 'fallback' };
      }
      let r1 = await registerGroup(p.code, p.target);
      if (!r1.ok && r1.code === 'TIMEOUT') {
        log(`⏳ ${p.code} ${p.target} timeout — thử lại 1 lần sau 1s...`, 'warn');
        await sleep(1000);
        r1 = await registerGroup(p.code, p.target);
      }
      if (r1.ok) {
        lastElectiveResult = 'primary';
        setStepState(step.id, 'done', `Đã vào ${p.code} ${p.target}`);
        return { ok: true, mode: 'primary' };
      }
      log(`→ Chuyển tự động sang dự phòng ${fb.code} ${fb.target}...`, 'warn');
      const r2 = await registerGroup(fb.code, fb.target);
      if (r2.ok) {
        lastElectiveResult = 'fallback';
        setStepState(step.id, 'backup', `Dự phòng ${fb.code} ${fb.target}`);
        return { ok: true, mode: 'fallback' };
      }
      setStepState(step.id, 'error');
      return { ok: false };
    }

    if (step.type === 'switch_sp') {
      let targets = [step.ifPrimary, step.ifFallback];
      if (findRegistered('IM1031') || lastElectiveResult === 'primary') targets = [step.ifPrimary];
      else if (findRegistered('IM3001') || lastElectiveResult === 'fallback') targets = [step.ifFallback];
      const res = await safeSwitchCourse(step.code, targets);
      setStepState(step.id, res.ok ? 'done' : 'error', res.ok ? `Đã vào ${res.group}` : undefined);
      return res;
    }

    return { ok: false };
  }

  // Quét 1 vòng sĩ số (dùng chung cho Quét sĩ số & Live Watcher)
  async function scanPlanSeatsOnce(isWatchCycle = false) {
    const plan = getActivePlan();
    let openedAlert = false;

    for (const step of plan.steps) {
      checkStopped();
      if (!isWatchCycle) setStepState(step.id, 'running');

      if (step.type === 'add_with_fallback') {
        const i1 = await searchAndExpand(step.primary.code);
        const g1 = i1.groups.find((x) => x.group === step.primary.target);
        await sleep(180);
        const i2 = await searchAndExpand(step.fallback.code);
        const g2 = i2.groups.find((x) => x.group === step.fallback.target);

        const s1 = g1 ? `${step.primary.code} ${g1.group}: ${g1.dk}/${g1.max} (còn ${g1.seatsLeft})` : `${step.primary.code}: N/A`;
        const s2 = g2 ? `${step.fallback.code} ${g2.group}: ${g2.dk}/${g2.max}` : `${step.fallback.code}: N/A`;
        const seatText = `${s1} | ${s2}`;

        const regP = findRegistered(step.primary.code);
        const regF = findRegistered(step.fallback.code);
        const prev = stepStates[step.id];
        if (isWatchCycle && prev && prev.status === 'error' && g1 && g1.seatsLeft > 0) openedAlert = true;

        const status = regP ? 'done' : regF ? 'backup' : (g1 && g1.seatsLeft > 0) ? 'ready' : (g2 && g2.seatsLeft > 0) ? 'backup' : 'error';
        setStepState(step.id, status, regP ? `Đã có ${regP.code} ${regP.group}` : seatText);
        if (!isWatchCycle) {
          log(`${status === 'error' ? '❌' : status === 'backup' ? '🟡' : '✅'} ${seatText}`, status === 'error' ? 'err' : status === 'backup' ? 'warn' : 'ok');
        } else if (g1 && g1.seatsLeft <= 3 && g1.seatsLeft > 0) {
          log(`🔥 CHÚ Ý: ${step.primary.code} ${g1.group} chỉ còn ${g1.seatsLeft} chỗ (${g1.dk}/${g1.max})!`, 'warn');
        }
      } else {
        const tList = step.type === 'switch_sp' ? [step.ifPrimary, step.ifFallback] : step.targets;
        const cur = findRegistered(step.code);
        const already = cur && tList.includes(cur.group);
        if (already) {
          setStepState(step.id, 'done', `Đã đúng ${cur.group}`);
          if (!isWatchCycle) log(`✅ ${step.code} → Đã đúng ${cur.group}`, 'ok');
          continue;
        }
        const info = await searchAndExpand(step.code);
        const parts = tList.map((gn) => {
          const g = info.groups.find((x) => x.group === gn);
          return g ? `${gn}: ${g.dk}/${g.max}${g.seatsLeft <= 3 ? ` (còn ${g.seatsLeft}!)` : ''}` : `${gn}: N/A`;
        });
        const anyOpen = tList.some((gn) => {
          const g = info.groups.find((x) => x.group === gn);
          return g && g.seatsLeft > 0;
        });
        const prev = stepStates[step.id];
        if (isWatchCycle && prev && prev.status === 'error' && anyOpen) openedAlert = true;

        const seatText = parts.join(' | ');
        setStepState(step.id, anyOpen ? 'ready' : 'error', seatText);
        if (!isWatchCycle) log(`${anyOpen ? '✅' : '⚠️'} ${step.code} → ${seatText}`, anyOpen ? 'ok' : 'warn');
      }
      await sleep(200);
    }

    if (openedAlert) {
      playTone('seat');
      log('🔔 PHÁT HIỆN LỚP VỪA NHẢ CHỖ TRỐNG!', 'ok');
    }
  }

  async function runDryCheck() {
    if (isRunning) return;
    stopLiveWatch();
    isRunning = true;
    stopRequested = false;
    updateRunningUI(true);

    try {
      if (!isOnEditPage()) {
        const navOk = await navigateToEditPage();
        if (!navOk) return;
      }

      const plan = getActivePlan();
      log(`🔍 Quét sĩ số thực tế cho gói [${plan.label}] (chỉ đọc, 100% an toàn)...`, 'step');

      const portal = getPortalLockState();
      log(`📋 Phiếu hiện có ${portal.regs.length} môn: ${portal.regs.map((r) => `${r.code}(${r.group})`).join(', ')}`, 'info');
      log(
        portal.unlocked
          ? '🔓 Phiếu ĐÃ MỞ KHÓA — sẵn sàng chạy đăng ký!'
          : `🔒 Phiếu đang KHÓA (chưa tới ${targetTimeStr} — bật Hẹn giờ để tự F5 mở khóa).`,
        portal.unlocked ? 'ok' : 'warn'
      );

      await scanPlanSeatsOnce(false);
      log('✅ Quét xong! Xem sĩ số trực tiếp ở các thẻ bước phía trên.', 'step');
      renderRegisteredAudit();
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('⏹ Đã dừng.', 'warn');
      else log(`❌ Lỗi quét: ${e.message}`, 'err');
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusHeader();
    }
  }

  function stopLiveWatch() {
    if (watchTimer) {
      clearTimeout(watchTimer);
      watchTimer = null;
    }
    isWatching = false;
    const btn = document.getElementById('mybk-btn-watch');
    if (btn) {
      btn.textContent = '👁️ Theo dõi (10s)';
      btn.classList.remove('active');
    }
  }

  async function toggleLiveWatch() {
    if (isWatching) {
      stopLiveWatch();
      log('⏹ Đã tắt chế độ Theo dõi sĩ số trực tiếp.', 'info');
      return;
    }
    if (isRunning) return;
    if (!isOnEditPage()) {
      const navOk = await navigateToEditPage();
      if (!navOk) return;
    }
    isWatching = true;
    stopRequested = false;
    const btn = document.getElementById('mybk-btn-watch');
    if (btn) {
      btn.textContent = '⏹ Tắt theo dõi';
      btn.classList.add('active');
    }
    log('👁️ Bật Theo dõi sĩ số trực tiếp (10s/vòng, siêu nhẹ, không spam)...', 'step');

    const loop = async () => {
      if (!isWatching || stopRequested) {
        stopLiveWatch();
        return;
      }
      if (!isRunning) {
        isRunning = true;
        updateRunningUI(true);
        try {
          await scanPlanSeatsOnce(true);
        } catch (e) {
          if (e.message === 'USER_STOPPED') {
            stopLiveWatch();
            return;
          }
          log(`⚠️ Lỗi vòng theo dõi: ${e.message}`, 'warn');
        } finally {
          isRunning = false;
          updateRunningUI(false);
          updateStatusHeader();
        }
      }
      if (isWatching && !stopRequested) {
        watchTimer = setTimeout(loop, 10000);
      }
    };
    loop();
  }

  async function runRegistration(autoRetryLeft = 0) {
    if (isRunning) return;
    stopLiveWatch();
    isRunning = true;
    stopRequested = false;
    lastElectiveResult = null;
    updateRunningUI(true);

    try {
      if (!isOnEditPage()) {
        const navOk = await navigateToEditPage();
        if (!navOk) return;
      }

      await waitLoadingDone(8000);
      const portal = getPortalLockState();
      if (!portal.unlocked) {
        if (autoRetryLeft > 0) {
          log(`⏳ Phiếu vẫn khóa (server myBK có thể chậm vài giây) — tải lại mở khóa sau 3s (còn ${autoRetryLeft} lần)...`, 'warn');
          await sleep(3000);
          checkStopped();
          storeSet(K_FIRE, String(autoRetryLeft - 1));
          location.reload();
          return;
        }
        playTone('err');
        log(`🔒 Phiếu đăng ký vẫn đang KHÓA (chưa thấy nút Hủy). Hãy F5 khi tới ${targetTimeStr} rồi bấm chạy lại!`, 'err');
        return;
      }

      const plan = getActivePlan();
      log(`🚀 BẮT ĐẦU ĐĂNG KÝ GÓI [${plan.label}]...`, 'step');
      const failedSteps = [];

      for (let i = 0; i < plan.steps.length; i++) {
        checkStopped();
        const step = plan.steps[i];
        log(`=== BƯỚC ${i + 1}/${plan.steps.length}: ${step.code || step.primary.code} (${step.note}) ===`, 'step');
        const res = await executeSingleStep(step);

        if (!res.ok) {
          failedSteps.push(step);
          if (step.criticalGate) {
            playTone('err');
            log(`🛡️ Bước mở khóa lịch (${step.code}) chưa xong → DỪNG AN TOÀN để tránh trùng tiết các bước sau!`, 'err');
            return;
          }
        }
      }

      // Auto-snipe nhẹ cho các bước không phải criticalGate bị full (nếu bật trong Cài đặt)
      if (failedSteps.length > 0 && autoSnipeEnabled) {
        log(`🔁 Auto-snipe đang BẬT: sẽ thử lại nhẹ ${failedSteps.length} bước lỗi mỗi 8s (tối đa 15 vòng)...`, 'warn');
        let pending = [...failedSteps];
        for (let round = 1; round <= 15 && pending.length > 0; round++) {
          await sleep(8000);
          checkStopped();
          log(`🔁 Auto-snipe vòng ${round}/15 cho: ${pending.map((s) => s.code || s.primary.code).join(', ')}`, 'step');
          const stillFailed = [];
          for (const st of pending) {
            checkStopped();
            const r = await executeSingleStep(st);
            if (!r.ok) stillFailed.push(st);
          }
          pending = stillFailed;
        }
      }

      const finalRegs = getRegisteredPanels().filter((x) => !x.isDraft);
      log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'step');
      log(`🎉 HOÀN TẤT! Tổng hiện có ${finalRegs.length} môn trong Phiếu đăng ký:`, 'ok');
      finalRegs.forEach((r) => log(`   • ${r.code} → ${r.group}`, 'ok'));
      playTone(failedSteps.length === 0 ? 'done' : 'warn');
      renderRegisteredAudit();
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('⏹ Đã dừng khẩn cấp.', 'warn');
      else {
        playTone('err');
        log(`❌ Lỗi: ${e.message}`, 'err');
      }
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusHeader();
    }
  }

  async function runOneStepManual(stepId) {
    if (isRunning) return;
    stopLiveWatch();
    const plan = getActivePlan();
    const step = plan.steps.find((s) => s.id === stepId);
    if (!step) return;
    isRunning = true;
    stopRequested = false;
    updateRunningUI(true);
    try {
      if (!isOnEditPage()) {
        const navOk = await navigateToEditPage();
        if (!navOk) return;
      }
      log(`▶ Chạy riêng bước: ${step.code || step.primary.code}...`, 'step');
      await executeSingleStep(step);
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('⏹ Đã dừng.', 'warn');
      else log(`❌ Lỗi: ${e.message}`, 'err');
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusHeader();
      renderRegisteredAudit();
    }
  }

  async function runQuickCustomAction(mode) {
    if (isRunning) return;
    const codeEl = document.getElementById('mybk-quick-code');
    const grpEl = document.getElementById('mybk-quick-group');
    const code = norm(codeEl ? codeEl.value : '').toUpperCase();
    const groups = norm(grpEl ? grpEl.value : '').split(/[\s,/;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
    if (!code) {
      log('⚠️ Nhập Mã môn học (ví dụ: IM1031) trước khi thao tác.', 'warn');
      return;
    }

    stopLiveWatch();
    isRunning = true;
    stopRequested = false;
    updateRunningUI(true);
    try {
      if (!isOnEditPage()) {
        const navOk = await navigateToEditPage();
        if (!navOk) return;
      }
      if (mode === 'check') {
        log(`🔍 Quét nhanh các nhóm CC của ${code}...`, 'step');
        const info = await searchAndExpand(code);
        if (!info.found) {
          log(`❌ Không tìm thấy môn ${code}.`, 'err');
          return;
        }
        const ccGroups = info.groups.filter((g) => /^CC/i.test(g.group));
        const list = ccGroups.length ? ccGroups : info.groups;
        list.forEach((g) => {
          log(`   • ${code} ${g.group}: ${g.dk}/${g.max} (còn ${g.seatsLeft}) [${g.lang}]`, g.seatsLeft > 0 ? 'ok' : 'warn');
        });
      } else {
        if (!groups.length) {
          log('⚠️ Nhập Nhóm lớp (ví dụ: CC02 hoặc CC02_CC03) để đăng ký/đổi.', 'warn');
          return;
        }
        log(`⚡ Đăng ký / đổi nhanh ${code} → ${groups.join(' / ')}...`, 'step');
        await safeSwitchCourse(code, groups);
      }
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('⏹ Đã dừng.', 'warn');
      else log(`❌ Lỗi: ${e.message}`, 'err');
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusHeader();
      renderRegisteredAudit();
    }
  }

  // =========================================================================
  // 11. GIAO DIỆN PRO V3 (TABS GỌN GÀNG, SERVER CLOCK, QUICK EDIT, AUDIT)
  // =========================================================================
  function injectStyles() {
    if (document.getElementById('mybk-helper-css')) return;
    const style = document.createElement('style');
    style.id = 'mybk-helper-css';
    style.textContent = `
      #mybk-helper-panel {
        position: fixed; right: 16px; bottom: 16px; width: 452px; max-width: 95vw;
        background: rgba(15, 23, 42, 0.97); backdrop-filter: blur(14px);
        color: #f1f5f9; border: 1px solid rgba(56, 189, 248, 0.38);
        border-radius: 14px; box-shadow: 0 20px 54px rgba(0,0,0,0.62);
        font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
        z-index: 2147483647; overflow: hidden; font-size: 12.5px;
      }
      #mybk-helper-panel * { box-sizing: border-box; }
      .mbk-hdr {
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
        padding: 10px 13px; display: flex; align-items: center; justify-content: space-between;
        border-bottom: 1px solid rgba(148,163,184,0.18); cursor: move; user-select: none; gap: 8px;
      }
      .mbk-title { font-weight: 800; font-size: 13.5px; color: #38bdf8; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .mbk-pill {
        font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
        background: rgba(148,163,184,0.18); color: #cbd5e1; white-space: nowrap;
      }
      .mbk-pill.unlocked { background: rgba(34,197,94,0.2); color: #4ade80; border: 1px solid rgba(34,197,94,0.45); }
      .mbk-pill.locked { background: rgba(250,204,21,0.16); color: #facc15; border: 1px solid rgba(250,204,21,0.38); }
      .mbk-pill.running { background: rgba(56,189,248,0.2); color: #38bdf8; border: 1px solid rgba(56,189,248,0.48); }
      .mbk-pill.expired { background: rgba(239,68,68,0.28); color: #fca5a5; border: 1px solid rgba(239,68,68,0.7); animation: mbkPulse 1.2s infinite; }
      @keyframes mbkPulse { 0%,100%{opacity:1} 50%{opacity:0.55} }
      .mbk-clock { font-size: 11.2px; color: #94a3b8; margin-top: 3px; font-variant-numeric: tabular-nums; }
      .mbk-hdr-btns { display: flex; gap: 4px; flex: none; }
      .mbk-icon-btn {
        background: rgba(51,65,85,0.85); color: #e2e8f0; border: 1px solid rgba(148,163,184,0.22);
        border-radius: 7px; padding: 4px 7px; cursor: pointer; font-size: 12px; font-weight: 600;
      }
      .mbk-icon-btn:hover { background: #475569; }
      .mbk-tabs {
        display: grid; grid-template-columns: repeat(3, 1fr);
        background: rgba(2, 6, 23, 0.55); border-bottom: 1px solid rgba(148,163,184,0.16);
      }
      .mbk-tab {
        border: none; background: transparent; color: #94a3b8; font-weight: 700; font-size: 11.8px;
        padding: 7px 6px; cursor: pointer; border-bottom: 2px solid transparent; transition: all .12s;
      }
      .mbk-tab:hover { color: #e2e8f0; }
      .mbk-tab.active { color: #38bdf8; border-bottom-color: #38bdf8; background: rgba(56,189,248,0.08); }
      .mbk-body { padding: 10px 12px 12px; max-height: 76vh; overflow-y: auto; }
      .mbk-tab-pane { display: none; }
      .mbk-tab-pane.active { display: block; }
      .mbk-row { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
      .mbk-select, .mbk-input {
        background: #1e293b; color: #f8fafc; border: 1px solid #334155;
        border-radius: 8px; padding: 6px 8px; font-size: 12px; font-weight: 600; outline: none;
      }
      .mbk-select { flex: 1; }
      .mbk-select:focus, .mbk-input:focus { border-color: #38bdf8; }
      .mbk-desc { font-size: 11.3px; color: #94a3b8; margin: -3px 0 8px; line-height: 1.4; }
      .mbk-steps { display: flex; flex-direction: column; gap: 5px; margin-bottom: 9px; }
      .mbk-step {
        background: rgba(30, 41, 59, 0.85); border: 1px solid rgba(148,163,184,0.16);
        border-radius: 9px; padding: 6px 8px; display: flex; align-items: center; justify-content: space-between; gap: 6px;
      }
      .mbk-step.done { border-color: rgba(34,197,94,0.5); background: rgba(20,83,45,0.22); }
      .mbk-step.ready { border-color: rgba(56,189,248,0.4); }
      .mbk-step.running { border-color: rgba(56,189,248,0.75); background: rgba(12,74,110,0.34); }
      .mbk-step.backup { border-color: rgba(250,204,21,0.55); background: rgba(113,63,18,0.22); }
      .mbk-step.error { border-color: rgba(248,113,113,0.6); background: rgba(127,29,29,0.24); }
      .mbk-step-main { flex: 1; min-width: 0; }
      .mbk-step-top { font-weight: 700; font-size: 12px; color: #f8fafc; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
      .mbk-code {
        background: rgba(56,189,248,0.16); color: #7dd3fc; padding: 1px 6px; border-radius: 5px;
        font-family: Consolas, monospace; font-size: 11px; font-weight: 700;
      }
      .mbk-step-sub { font-size: 11px; color: #94a3b8; margin-top: 2px; }
      .mbk-step-btns { display: flex; gap: 4px; flex: none; }
      .mbk-mini-btn {
        background: rgba(51,65,85,0.85); color: #cbd5e1; border: 1px solid rgba(148,163,184,0.25);
        border-radius: 6px; padding: 3px 7px; font-size: 11px; cursor: pointer;
      }
      .mbk-mini-btn:hover:not(:disabled) { background: #0284c7; color: #fff; border-color: #38bdf8; }
      .mbk-mini-btn:disabled { opacity: 0.4; cursor: not-allowed; }
      .mbk-card {
        background: rgba(30,41,59,0.72); border: 1px solid rgba(148,163,184,0.18);
        border-radius: 9px; padding: 8px 10px; margin-bottom: 8px;
      }
      .mbk-timer-bar {
        background: rgba(30,41,59,0.78); border: 1px dashed rgba(250,204,21,0.42);
        border-radius: 9px; padding: 6px 9px; margin-bottom: 8px;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
      }
      .mbk-timer-bar label, .mbk-chk-row {
        display: flex; align-items: center; gap: 7px; cursor: pointer; margin: 0; font-size: 11.6px; color: #fde68a; font-weight: 600;
      }
      .mbk-chk-row { color: #e2e8f0; margin-bottom: 7px; font-weight: 500; }
      .mbk-actions { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-bottom: 8px; }
      .mbk-btn {
        border: none; border-radius: 9px; padding: 7.5px 8px; font-weight: 700; font-size: 11.6px;
        cursor: pointer; color: #fff; transition: transform .08s ease, opacity .15s ease;
      }
      .mbk-btn:active { transform: scale(0.98); }
      .mbk-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .mbk-btn-nav { background: #334155; }
      .mbk-btn-nav:hover:not(:disabled) { background: #475569; }
      .mbk-btn-dry { background: linear-gradient(135deg, #0284c7, #0369a1); }
      .mbk-btn-watch { background: linear-gradient(135deg, #6366f1, #4f46e5); }
      .mbk-btn-watch.active { background: linear-gradient(135deg, #d97706, #b45309); }
      .mbk-btn-run {
        grid-column: 1 / 3; background: linear-gradient(135deg, #16a34a, #15803d);
        padding: 9.5px; font-size: 12.8px; box-shadow: 0 4px 14px rgba(22,163,74,0.35);
      }
      .mbk-btn-stop { background: #dc2626; padding: 9.5px 8px; font-size: 12px; }
      .mbk-btn:hover:not(:disabled) { filter: brightness(1.08); }
      .mbk-tt {
        display: none; background: #020617; border: 1px solid #1e293b; border-radius: 9px;
        padding: 7px 9px; margin-bottom: 8px; font-size: 11.2px;
      }
      .mbk-tt-row { display: flex; gap: 8px; padding: 3px 0; border-bottom: 1px solid rgba(30,41,59,0.8); }
      .mbk-tt-row:last-child { border-bottom: none; }
      .mbk-tt-day { width: 46px; flex: none; font-weight: 700; color: #38bdf8; }
      .mbk-reg-list { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; }
      .mbk-reg-item {
        display: flex; justify-content: space-between; align-items: center;
        background: #0f172a; border: 1px solid #1e293b; border-radius: 7px; padding: 5px 8px; font-size: 11.5px;
      }
      .mbk-log-hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; font-size: 11px; color: #94a3b8; }
      .mbk-log-links { display: flex; gap: 10px; }
      .mbk-log-links a { color: #64748b; text-decoration: none; cursor: pointer; }
      .mbk-log-links a:hover { color: #cbd5e1; }
      #mybk-helper-log {
        height: 145px; overflow-y: auto; background: #020617; border: 1px solid #1e293b;
        border-radius: 9px; padding: 7px 8px; font-family: Consolas, 'Courier New', monospace;
      }
      .mbk-log-line { margin: 2px 0; font-size: 11.2px; line-height: 1.4; word-break: break-word; }
      .mbk-hotkey-hint { font-size: 10.5px; color: #64748b; margin-top: 5px; text-align: center; }
    `;
    document.head.appendChild(style);
  }

  let editingStepId = null;

  function renderStepList() {
    const wrap = document.getElementById('mybk-steps-wrap');
    const desc = document.getElementById('mybk-plan-desc');
    const ttWrap = document.getElementById('mybk-tt-wrap');
    if (!wrap) return;
    const plan = getActivePlan();
    if (desc) desc.textContent = plan.shortDesc;

    if (ttWrap) {
      ttWrap.innerHTML = plan.timetable
        .map(([d, t]) => `<div class="mbk-tt-row"><div class="mbk-tt-day">${d}</div><div style="color:${t.includes('NGHỈ CẢ KỲ') ? '#4ade80;font-weight:700' : '#cbd5e1'}">${t}</div></div>`)
        .join('');
    }

    const badgeMap = {
      idle: '⚪ Chờ',
      ready: '🟢 Còn chỗ',
      running: '🔵 Đang chạy',
      done: '✅ Xong',
      backup: '🟡 Dự phòng',
      error: '🔴 Hết/Lỗi',
    };

    wrap.innerHTML = plan.steps.map((s, idx) => {
      let st = stepStates[s.id] || { status: 'idle', seatText: '' };
      // Tự nhận diện đã đúng nhóm nếu đang idle trên trang ĐK/HC
      if (st.status === 'idle' && isOnEditPage()) {
        if (s.type === 'switch' || s.type === 'add') {
          const cur = findRegistered(s.code);
          if (cur && s.targets.includes(cur.group)) st = { status: 'done', seatText: `Đã đúng ${cur.group}` };
        } else if (s.type === 'add_with_fallback') {
          const rp = findRegistered(s.primary.code);
          const rf = findRegistered(s.fallback.code);
          if (rp) st = { status: 'done', seatText: `Đã có ${rp.code} ${rp.group}` };
          else if (rf) st = { status: 'backup', seatText: `Đã có ${rf.code} ${rf.group}` };
        }
      }

      let titleHtml = '';
      let editDefaultVal = '';
      let editPlaceholder = '';
      if (s.type === 'add_with_fallback') {
        titleHtml = `${idx + 1}. <b>${s.primary.code}</b> <span class="mbk-code">${s.primary.target}</span> <span style="color:#94a3b8;font-weight:500;">(backup ${s.fallback.code} ${s.fallback.target})</span>`;
        editDefaultVal = `${s.primary.target}, ${s.fallback.target}`;
        editPlaceholder = 'Nhóm chính, Nhóm backup';
      } else if (s.type === 'switch_sp') {
        titleHtml = `${idx + 1}. <b>${s.code}</b> → <span class="mbk-code">${s.ifPrimary} / ${s.ifFallback}</span>`;
        editDefaultVal = `${s.ifPrimary}, ${s.ifFallback}`;
        editPlaceholder = 'Nếu IM1031, Nếu IM3001';
      } else {
        titleHtml = `${idx + 1}. <b>${s.code}</b> → <span class="mbk-code">${s.targets.join(' / ')}</span>`;
        editDefaultVal = s.targets.join(', ');
        editPlaceholder = 'CC02_CC03, CC02_CC04 (trống = mặc định)';
      }

      const subText = st.seatText ? `${badgeMap[st.status] || ''} • ${st.seatText}` : `${badgeMap[st.status] || ''} • ${s.note}`;
      const isEditing = editingStepId === s.id;
      const editRowHtml = isEditing ? `
        <div style="display:flex;gap:4px;margin-top:6px;">
          <input class="mbk-input mbk-inline-edit-input" data-step-id="${s.id}" value="${editDefaultVal}" placeholder="${editPlaceholder}" style="flex:1;padding:4px 7px;font-size:11.3px;" />
          <button class="mbk-mini-btn mbk-inline-save" data-step-id="${s.id}" style="background:#16a34a;color:#fff;">Lưu</button>
          <button class="mbk-mini-btn mbk-inline-cancel" data-step-id="${s.id}">Hủy</button>
        </div>
      ` : '';

      return `
        <div class="mbk-step ${st.status}" style="flex-direction:column;align-items:stretch;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <div class="mbk-step-main">
              <div class="mbk-step-top">${titleHtml}</div>
              <div class="mbk-step-sub">${subText}</div>
            </div>
            <div class="mbk-step-btns">
              <button class="mbk-mini-btn mbk-mini-edit" data-step-id="${s.id}" title="Sửa nhóm mục tiêu bước này" ${isRunning ? 'disabled' : ''}>✏️</button>
              <button class="mbk-mini-btn mbk-mini-run" data-step-id="${s.id}" title="Chạy riêng bước này" ${isRunning ? 'disabled' : ''}>▶</button>
            </div>
          </div>
          ${editRowHtml}
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('.mbk-mini-run').forEach((btn) => {
      btn.onclick = () => runOneStepManual(btn.getAttribute('data-step-id'));
    });
    wrap.querySelectorAll('.mbk-mini-edit').forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.getAttribute('data-step-id');
        editingStepId = editingStepId === sid ? null : sid;
        renderStepList();
        const inp = wrap.querySelector(`.mbk-inline-edit-input[data-step-id="${sid}"]`);
        if (inp) { inp.focus(); inp.select(); }
      };
    });
    wrap.querySelectorAll('.mbk-inline-cancel').forEach((btn) => {
      btn.onclick = () => { editingStepId = null; renderStepList(); };
    });
    wrap.querySelectorAll('.mbk-inline-save').forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.getAttribute('data-step-id');
        const inp = wrap.querySelector(`.mbk-inline-edit-input[data-step-id="${sid}"]`);
        applyStepTargetEdit(sid, inp ? inp.value : '');
      };
    });
    wrap.querySelectorAll('.mbk-inline-edit-input').forEach((inp) => {
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') applyStepTargetEdit(inp.getAttribute('data-step-id'), inp.value);
        else if (e.key === 'Escape') { editingStepId = null; renderStepList(); }
      };
    });
  }

  function applyStepTargetEdit(stepId, rawVal) {
    const plan = getActivePlan();
    const step = plan.steps.find((s) => s.id === stepId);
    if (!step) return;
    if (!stepOverrides[currentPlanId]) stepOverrides[currentPlanId] = {};

    const parts = (rawVal || '').split(/[\s,/;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
    if (step.type === 'switch' || step.type === 'add') {
      if (parts.length === 0) delete stepOverrides[currentPlanId][stepId];
      else stepOverrides[currentPlanId][stepId] = { targets: parts };
    } else if (step.type === 'switch_sp') {
      if (parts.length < 2) delete stepOverrides[currentPlanId][stepId];
      else stepOverrides[currentPlanId][stepId] = { ifPrimary: parts[0], ifFallback: parts[1] };
    } else if (step.type === 'add_with_fallback') {
      if (parts.length < 2) delete stepOverrides[currentPlanId][stepId];
      else stepOverrides[currentPlanId][stepId] = { primaryTarget: parts[0], fallbackTarget: parts[1] };
    }

    saveOverrides();
    editingStepId = null;
    stepStates[stepId] = { status: 'idle', seatText: '' };
    renderStepList();
    log(`✏️ Đã cập nhật mục tiêu cho bước ${step.code || step.primary.code} (${parts.length ? parts.join(', ') : 'mặc định'}).`, 'info');
  }

  function renderRegisteredAudit() {
    const box = document.getElementById('mybk-reg-audit');
    if (!box) return;
    if (!isOnEditPage()) {
      box.innerHTML = '<div style="color:#94a3b8;font-size:11.5px;">Chưa vào trang ĐĂNG KÝ/ HIỆU CHỈNH. Bấm "📂 Vào HK262_D2" để tải phiếu.</div>';
      return;
    }
    const st = getPortalLockState();
    if (!st.regs.length) {
      box.innerHTML = '<div style="color:#94a3b8;font-size:11.5px;">Chưa đọc được môn nào trong Phiếu đăng ký.</div>';
      return;
    }
    const totalTc = st.regs.reduce((sum, r) => sum + (r.credits || 0), 0);
    const tcBadge = totalTc > 0 ? ` • ${totalTc} TC` : '';
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#cbd5e1;">
        <span>Phiếu hiện tại: <b>${st.regs.length} môn${tcBadge}</b></span>
        <span style="color:${st.unlocked ? '#4ade80' : '#facc15'};font-weight:700;">${st.unlocked ? '🔓 Đã mở khóa' : '🔒 Đang khóa'}</span>
      </div>
      <div class="mbk-reg-list">
        ${st.regs.map((r) => `
          <div class="mbk-reg-item">
            <span><b style="color:#7dd3fc;">${r.code}</b></span>
            <span class="mbk-code">${r.group || '?'}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  function updateStatusHeader() {
    const pill = document.getElementById('mybk-status-pill');
    if (!pill) return;
    if (sessionExpiredAlert) {
      pill.textContent = '🚨 Hết phiên SSO!';
      pill.className = 'mbk-pill expired';
      return;
    }
    if (isRunning) {
      pill.textContent = isWatching ? '👁️ Đang quét...' : '⏳ Đang chạy';
      pill.className = 'mbk-pill running';
      return;
    }
    if (!isOnEditPage()) {
      pill.textContent = '📂 Chưa vào ĐK/HC';
      pill.className = 'mbk-pill';
      return;
    }
    const st = getPortalLockState();
    if (st.unlocked) {
      pill.textContent = `🔓 Đã mở (${st.regs.length} môn)`;
      pill.className = 'mbk-pill unlocked';
    } else {
      pill.textContent = `🔒 Đang khóa (${st.regs.length} môn)`;
      pill.className = 'mbk-pill locked';
    }
  }

  function updateRunningUI(running) {
    ['mybk-btn-dry', 'mybk-btn-run', 'mybk-btn-nav', 'mybk-plan-select', 'mybk-quick-check', 'mybk-quick-go'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = running;
    });
    renderStepList();
    updateStatusHeader();
  }

  function makeDraggable(panel, handle) {
    let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = panel.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = rect.left;
      origTop = rect.top;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      panel.style.left = `${origLeft}px`;
      panel.style.top = `${origTop}px`;
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const nx = Math.max(8, Math.min(window.innerWidth - panel.offsetWidth - 8, origLeft + (e.clientX - startX)));
      const ny = Math.max(8, Math.min(window.innerHeight - 50, origTop + (e.clientY - startY)));
      panel.style.left = `${nx}px`;
      panel.style.top = `${ny}px`;
    });
    window.addEventListener('mouseup', () => { dragging = false; });
  }

  function parseTargetDate(nowDate) {
    const [hh, mm, ss] = targetTimeStr.split(':').map((n) => parseInt(n, 10));
    const target = new Date(nowDate);
    target.setHours(hh || 10, mm || 0, ss || 1, 0);
    return target;
  }

  function switchTab(tab) {
    activeTab = tab;
    document.querySelectorAll('.mbk-tab').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    document.querySelectorAll('.mbk-tab-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `mybk-pane-${tab}`);
    });
    if (tab === 'reg') renderRegisteredAudit();
  }

  function mountUI() {
    if (document.getElementById('mybk-helper-panel') || !document.body) return;
    injectStyles();

    const panel = document.createElement('div');
    panel.id = 'mybk-helper-panel';

    const planOptions = Object.values(BASE_PLANS)
      .map((p) => `<option value="${p.id}" ${p.id === currentPlanId ? 'selected' : ''}>${p.label}</option>`)
      .join('');

    panel.innerHTML = `
      <div class="mbk-hdr" id="mybk-drag-handle">
        <div style="min-width:0;">
          <div class="mbk-title">⚡ myBK Pro v3 <span id="mybk-status-pill" class="mbk-pill">...</span></div>
          <div id="mybk-helper-clock" class="mbk-clock">Đang đồng bộ giờ server...</div>
        </div>
        <div class="mbk-hdr-btns">
          <button id="mybk-btn-sync" class="mbk-icon-btn" title="Đồng bộ lại giờ server myBK">⏱️</button>
          <button id="mybk-btn-sound" class="mbk-icon-btn" title="Bật / Tắt âm thanh cảnh báo">${soundEnabled ? '🔊' : '🔇'}</button>
          <button id="mybk-btn-tt" class="mbk-icon-btn" title="Xem thời khóa biểu tuần">📅</button>
          <button id="mybk-helper-min" class="mbk-icon-btn" title="Thu gọn / Mở rộng (Alt+Shift+H)">—</button>
        </div>
      </div>

      <div id="mybk-helper-body">
        <div class="mbk-tabs">
          <button class="mbk-tab active" data-tab="plan">🎯 Kế hoạch</button>
          <button class="mbk-tab" data-tab="reg">📋 Phiếu & Nhanh</button>
          <button class="mbk-tab" data-tab="cfg">⚙️ Hẹn giờ</button>
        </div>

        <div class="mbk-body">
          <!-- TAB 1: KẾ HOẠCH -->
          <div class="mbk-tab-pane active" id="mybk-pane-plan">
            <div class="mbk-row">
              <select id="mybk-plan-select" class="mbk-select">${planOptions}</select>
            </div>
            <div id="mybk-plan-desc" class="mbk-desc"></div>
            <div id="mybk-tt-wrap" class="mbk-tt"></div>
            <div id="mybk-steps-wrap" class="mbk-steps"></div>
          </div>

          <!-- TAB 2: PHIẾU ĐK & ĐĂNG KÝ NHANH -->
          <div class="mbk-tab-pane" id="mybk-pane-reg">
            <div class="mbk-card" id="mybk-reg-audit"></div>
            <div class="mbk-card">
              <div style="font-weight:700;color:#38bdf8;margin-bottom:6px;font-size:12px;">⚡ Tra cứu / Đổi nhanh 1 môn bất kỳ</div>
              <div class="mbk-row" style="margin-bottom:6px;">
                <input id="mybk-quick-code" class="mbk-input" placeholder="Mã môn (vd: IM1031)" style="width:44%;" />
                <input id="mybk-quick-group" class="mbk-input" placeholder="Nhóm (vd: CC02, CC01)" style="flex:1;" />
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <button id="mybk-quick-check" class="mbk-btn mbk-btn-dry">🔍 Xem lớp CC</button>
                <button id="mybk-quick-go" class="mbk-btn" style="background:#16a34a;">⚡ ĐK / Đổi an toàn</button>
              </div>
            </div>
          </div>

          <!-- TAB 3: HẸN GIỜ & CÀI ĐẶT -->
          <div class="mbk-tab-pane" id="mybk-pane-cfg">
            <div class="mbk-card">
              <div style="font-weight:700;color:#fde68a;margin-bottom:6px;">⏰ Giờ tự F5 mở khóa & chạy (theo giờ Server)</div>
              <div class="mbk-row" style="margin-bottom:6px;">
                <input id="mybk-target-time" class="mbk-input" value="${targetTimeStr}" placeholder="10:00:01" style="width:110px;text-align:center;font-family:Consolas,monospace;" />
                <button id="mybk-save-time" class="mbk-btn mbk-btn-nav" style="flex:1;">Lưu giờ kích hoạt</button>
              </div>
              <div style="font-size:11px;color:#94a3b8;line-height:1.4;">
                Khi đúng giờ kích hoạt, script tự F5 → vào HK262_D2 → nếu phiếu còn khóa sẽ tự thử mở lại tối đa 12 lần × 3s (36s).
              </div>
            </div>
            <div class="mbk-card">
              <label class="mbk-chk-row">
                <input type="checkbox" id="mybk-chk-keepalive" ${keepAliveEnabled ? 'checked' : ''} style="accent-color:#38bdf8;" />
                💓 Giữ phiên CAS tự động (ping nhẹ 4 phút/lần)
              </label>
              <label class="mbk-chk-row" style="margin-bottom:0;">
                <input type="checkbox" id="mybk-chk-snipe" ${autoSnipeEnabled ? 'checked' : ''} style="accent-color:#a855f7;" />
                🔁 Auto-snipe bước lỗi/full sau 10:00 (8s/vòng, tối đa 15 vòng)
              </label>
            </div>
          </div>

          <!-- THANH HẸN GIỜ & HÀNH ĐỘNG LUÔN HIỂN THỊ -->
          <div class="mbk-timer-bar">
            <label>
              <input type="checkbox" id="mybk-chk-autorun" ${autoRunArmed ? 'checked' : ''} style="accent-color:#facc15;width:15px;height:15px;" />
              <span id="mybk-autorun-label">⏰ Tự F5 mở khóa & chạy lúc ${targetTimeStr}</span>
            </label>
          </div>

          <div class="mbk-actions">
            <button id="mybk-btn-nav" class="mbk-btn mbk-btn-nav">📂 Vào HK262_D2</button>
            <button id="mybk-btn-dry" class="mbk-btn mbk-btn-dry">🔍 Quét sĩ số</button>
            <button id="mybk-btn-watch" class="mbk-btn mbk-btn-watch">👁️ Theo dõi (10s)</button>
            <button id="mybk-btn-run" class="mbk-btn mbk-btn-run">🚀 CHẠY ĐĂNG KÝ NGAY</button>
            <button id="mybk-btn-stop" class="mbk-btn mbk-btn-stop" title="Alt+Shift+S">⏹ Dừng</button>
          </div>

          <div class="mbk-log-hdr">
            <span>Nhật ký thao tác (lưu qua F5)</span>
            <span class="mbk-log-links">
              <a id="mybk-copy-log">Copy log</a>
              <a id="mybk-clear-log">Xóa log</a>
            </span>
          </div>
          <div id="mybk-helper-log"></div>
          <div class="mbk-hotkey-hint">Phím tắt: Alt+Shift+Q (Quét) • Alt+Shift+S (Dừng gấp) • Alt+Shift+H (Ẩn/Hiện)</div>
        </div>
      </div>
    `;

    document.body.appendChild(panel);
    makeDraggable(panel, document.getElementById('mybk-drag-handle'));

    // Event bindings
    panel.querySelectorAll('.mbk-tab').forEach((btn) => {
      btn.onclick = () => switchTab(btn.getAttribute('data-tab'));
    });

    document.getElementById('mybk-plan-select').onchange = (e) => {
      currentPlanId = e.target.value;
      storeSet(K_PLAN, currentPlanId);
      stepStates = {};
      renderStepList();
      log(`Đã đổi kế hoạch sang: ${getActivePlan().label}`, 'info');
    };

    document.getElementById('mybk-btn-sync').onclick = () => syncServerTime(false);

    document.getElementById('mybk-btn-sound').onclick = (e) => {
      soundEnabled = !soundEnabled;
      storeSet(K_SOUND, soundEnabled ? '1' : '0');
      e.target.textContent = soundEnabled ? '🔊' : '🔇';
      if (soundEnabled) playTone('ok');
    };

    document.getElementById('mybk-btn-tt').onclick = () => {
      switchTab('plan');
      const tt = document.getElementById('mybk-tt-wrap');
      tt.style.display = tt.style.display === 'block' ? 'none' : 'block';
    };

    let minimized = false;
    const toggleMin = () => {
      minimized = !minimized;
      document.getElementById('mybk-helper-body').style.display = minimized ? 'none' : 'block';
      document.getElementById('mybk-helper-min').textContent = minimized ? '+' : '—';
    };
    document.getElementById('mybk-helper-min').onclick = toggleMin;

    document.getElementById('mybk-save-time').onclick = () => {
      const val = norm(document.getElementById('mybk-target-time').value);
      if (!/^\d{2}:\d{2}:\d{2}$/.test(val)) {
        log('⚠️ Sai định dạng giờ. Nhập theo HH:MM:SS (ví dụ 10:00:01).', 'warn');
        return;
      }
      targetTimeStr = val;
      storeSet(K_TARGET_TIME, targetTimeStr);
      const lbl = document.getElementById('mybk-autorun-label');
      if (lbl) lbl.textContent = `⏰ Tự F5 mở khóa & chạy lúc ${targetTimeStr}`;
      log(`⏰ Đã đặt giờ kích hoạt thành ${targetTimeStr} (theo giờ server).`, 'ok');
    };

    document.getElementById('mybk-chk-keepalive').onchange = (e) => {
      keepAliveEnabled = e.target.checked;
      storeSet(K_KEEPALIVE, keepAliveEnabled ? '1' : '0');
      log(keepAliveEnabled ? '💓 Đã bật giữ phiên CAS tự động (4 phút/lần).' : 'Đã tắt giữ phiên tự động.', 'info');
    };

    document.getElementById('mybk-chk-snipe').onchange = (e) => {
      autoSnipeEnabled = e.target.checked;
      storeSet(K_SNIPE, autoSnipeEnabled ? '1' : '0');
      log(autoSnipeEnabled ? '🔁 Đã bật Auto-snipe nhẹ cho bước bị full sau 10:00.' : 'Đã tắt Auto-snipe.', 'info');
    };

    document.getElementById('mybk-chk-autorun').onchange = (e) => {
      const want = e.target.checked;
      if (want) {
        const diff = parseTargetDate(nowServer()) - nowServer();
        if (diff <= 0) {
          e.target.checked = false;
          autoRunArmed = false;
          storeSet(K_AUTORUN, '0');
          log(`⚠️ Đã qua mốc ${targetTimeStr}! Hãy bấm thẳng "🚀 CHẠY ĐĂNG KÝ NGAY" hoặc đổi giờ trong tab ⚙️ Hẹn giờ.`, 'warn');
          return;
        }
      }
      autoRunArmed = want;
      storeSet(K_AUTORUN, autoRunArmed ? '1' : '0');
      if (autoRunArmed) {
        playTone('ok');
        log(`⏰ ĐÃ BẬT HẸN GIỜ: Đúng ${targetTimeStr} (giờ server) sẽ tự F5 → vào HK262_D2 → chạy đăng ký!`, 'warn');
      } else {
        log('Đã tắt hẹn giờ tự chạy.', 'info');
      }
    };

    document.getElementById('mybk-btn-nav').onclick = async () => {
      if (isRunning) return;
      isRunning = true;
      updateRunningUI(true);
      try { await navigateToEditPage(); } finally { isRunning = false; updateRunningUI(false); }
    };
    document.getElementById('mybk-btn-dry').onclick = () => runDryCheck();
    document.getElementById('mybk-btn-watch').onclick = () => toggleLiveWatch();
    document.getElementById('mybk-btn-run').onclick = () => runRegistration(0);
    document.getElementById('mybk-quick-check').onclick = () => runQuickCustomAction('check');
    document.getElementById('mybk-quick-go').onclick = () => runQuickCustomAction('go');

    const emergencyStop = () => {
      stopRequested = true;
      stopLiveWatch();
      autoRunArmed = false;
      storeSet(K_AUTORUN, '0');
      storeDel(K_FIRE);
      const chk = document.getElementById('mybk-chk-autorun');
      if (chk) chk.checked = false;
      playTone('warn');
      log('⏹ Đã kích hoạt DỪNG KHẨN CẤP!', 'warn');
    };
    document.getElementById('mybk-btn-stop').onclick = emergencyStop;

    document.getElementById('mybk-clear-log').onclick = (e) => {
      e.preventDefault();
      clearLog();
    };
    document.getElementById('mybk-copy-log').onclick = (e) => {
      e.preventDefault();
      const text = logBuffer.map((x) => `[${x.time}] ${x.msg}`).join('\n');
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).then(() => log('📋 Đã copy toàn bộ nhật ký vào Clipboard.', 'ok')).catch(() => {});
      }
    };

    // Phím tắt toàn cục
    window.addEventListener('keydown', (e) => {
      if (!e.altKey || !e.shiftKey) return;
      const k = (e.key || '').toUpperCase();
      if (k === 'S') { e.preventDefault(); emergencyStop(); }
      else if (k === 'Q') { e.preventDefault(); runDryCheck(); }
      else if (k === 'H') { e.preventDefault(); toggleMin(); }
    });

    hydrateLogDOM();
    renderStepList();
    renderRegisteredAudit();
    updateStatusHeader();

    // Đồng bộ giờ server ngay khi mở trang
    syncServerTime(false);

    // Keep-Alive nhẹ mỗi 4 phút (tránh bị CAS timeout trước 10:00)
    setInterval(() => {
      if (keepAliveEnabled && !isRunning) {
        syncServerTime(true).then((ok) => {
          if (ok && !sessionExpiredAlert) {
            log(`💓 Keep-alive phiên CAS OK (lệch ${(serverOffsetMs / 1000).toFixed(2)}s, RTT ${lastRttMs ?? '?'}ms).`, 'info');
          }
        });
      }
    }, 240000);

    // Đồng hồ đếm ngược độ phân giải 250ms theo giờ Server + kích hoạt đúng giờ
    let firedReload = false;
    setInterval(() => {
      const el = document.getElementById('mybk-helper-clock');
      if (!el) return;
      const now = nowServer();
      const target = parseTargetDate(now);
      const diffMs = target - now;
      const diffSec = Math.ceil(diffMs / 1000);
      const clockStr = now.toLocaleTimeString('vi-VN', { hour12: false });
      const syncTag = serverSynced
        ? `Server${serverOffsetMs >= 0 ? '+' : ''}${(serverOffsetMs / 1000).toFixed(1)}s`
        : 'Giờ máy';

      if (diffMs > 0) {
        const m = Math.floor(diffSec / 60);
        const s = diffSec % 60;
        el.textContent = `${syncTag} ${clockStr} • Còn ${m}p ${String(s).padStart(2, '0')}s tới ${targetTimeStr}`;
        el.style.color = diffSec <= 120 ? '#facc15' : '#94a3b8';

        // Tự re-sync giờ server 1 lần đúng lúc T-60s để triệt tiêu trôi đồng hồ
        if (diffSec <= 60 && diffSec >= 55 && !autoResyncedT60 && !isRunning) {
          autoResyncedT60 = true;
          syncServerTime(false);
        }

        // Bíp nhẹ ở T-30s, T-10s và 3-2-1 nếu đã bật hẹn giờ
        if (autoRunArmed && (diffSec === 30 || diffSec === 10 || (diffSec <= 3 && diffSec >= 1)) && lastCountdownBeepSec !== diffSec) {
          lastCountdownBeepSec = diffSec;
          playTone('tick');
        }
      } else {
        el.textContent = `${syncTag} ${clockStr} • ĐÃ MỞ CỔNG (${targetTimeStr})`;
        el.style.color = '#4ade80';

        // Đúng giờ kích hoạt -> tự F5 mở khóa & chạy với tối đa 12 lần retry (36s)!
        if (autoRunArmed && !firedReload && !isRunning && diffMs >= -300000) {
          firedReload = true;
          autoRunArmed = false;
          storeSet(K_AUTORUN, '0');
          storeSet(K_FIRE, '12');
          playTone('ok');
          log(`⏰ ĐÚNG ${targetTimeStr} (${syncTag})! Đang tự F5 để mở khóa Phiếu đăng ký...`, 'step');
          location.reload();
        }
      }
      updateStatusHeader();
    }, 250);

    if (logBuffer.length === 0) {
      log(`Sẵn sàng v${VERSION}! Bấm "🔍 Quét sĩ số" để kiểm tra trước 10:00, hoặc tick "⏰ Tự F5 mở khóa & chạy".`, 'info');
    }

    // Nếu vừa reload xong do hẹn giờ -> tự động chạy luôn!
    const fireFlag = storeGet(K_FIRE);
    if (fireFlag !== null) {
      storeDel(K_FIRE);
      const retriesLeft = parseInt(fireFlag, 10) || 0;
      log(`⚡ Đã tải lại trang lúc mở cổng — tự vào HK262_D2 & đăng ký sau 0.8s (còn ${retriesLeft} lượt mở khóa)...`, 'step');
      setTimeout(() => runRegistration(retriesLeft), 800);
    }
  }

  function ensureMounted() {
    if (!document.body) return;
    if (!document.getElementById('mybk-helper-panel')) {
      mountUI();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureMounted);
  } else {
    ensureMounted();
  }
  window.addEventListener('load', ensureMounted);
  setInterval(ensureMounted, 1500);
})();
