// ==UserScript==
// @name         myBK DKMH Pro Helper v4 (HK262_D2)
// @namespace    https://mybk.hcmut.edu.vn/dkmh/
// @version      4.0.0
// @description  Shadow DOM Dynamic Island UI + Cron-style Timetable Diff + Server Time Sync + CAS Keep-Alive + Safe Switch & Rollback cho myBK HCMUT.
// @match        https://mybk.hcmut.edu.vn/dkmh/*
// @match        https://sso.hcmut.edu.vn/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const VERSION = '4.0.0';
  const TODAY_KEY = new Date().toISOString().slice(0, 10);

  // =========================================================================
  // 0. LƯU TRỮ AN TOÀN QUA RELOAD & SSO REDIRECT
  // =========================================================================
  function storeSet(key, val) {
    try { sessionStorage.setItem(key, String(val)); } catch (_) {}
    try { localStorage.setItem(`mbk4_${TODAY_KEY}_${key}`, String(val)); } catch (_) {}
  }
  function storeGet(key, fallback = null) {
    try {
      const s = sessionStorage.getItem(key);
      if (s !== null) return s;
    } catch (_) {}
    try {
      const l = localStorage.getItem(`mbk4_${TODAY_KEY}_${key}`);
      if (l !== null) return l;
    } catch (_) {}
    return fallback;
  }
  function storeDel(key) {
    try { sessionStorage.removeItem(key); } catch (_) {}
    try { localStorage.removeItem(`mbk4_${TODAY_KEY}_${key}`); } catch (_) {}
  }
  function persistSet(key, val) {
    try { localStorage.setItem(`mbk4_persist_${key}`, String(val)); } catch (_) {}
  }
  function persistGet(key, fallback = null) {
    try {
      const v = localStorage.getItem(`mbk4_persist_${key}`);
      if (v !== null) return v;
    } catch (_) {}
    return fallback;
  }

  const K_PLAN = 'plan_id';
  const K_AUTORUN = 'autorun_armed';
  const K_FIRE = 'autorun_fire';
  const K_TARGET_TIME = 'target_time';
  const K_SOUND = 'sound';
  const K_KEEPALIVE = 'keepalive';
  const K_SNIPE = 'autosnipe';
  const K_THEME = 'theme';
  const K_OVERRIDES = 'overrides';
  const K_CUSTOM_PLANS = 'custom_plans';
  const K_LOGS = 'mybk_helper_logs_v4';

  // =========================================================================
  // 1. NHÃN NHẬN DIỆN TỐI GIẢN TRÊN TRANG ĐĂNG NHẬP SSO
  // =========================================================================
  if (location.hostname === 'sso.hcmut.edu.vn') {
    const showBadge = () => {
      if (document.getElementById('mybk-helper-sso-badge') || !document.body) return;
      const armed = storeGet(K_AUTORUN) === '1';
      const b = document.createElement('div');
      b.id = 'mybk-helper-sso-badge';
      b.style.cssText = [
        'position:fixed', 'left:50%', 'bottom:22px', 'transform:translateX(-50%)',
        'z-index:2147483647', 'background:rgba(17,17,19,0.95)', 'color:#F4F4F5',
        `border:1px solid ${armed ? 'rgba(245,158,11,0.65)' : 'rgba(255,255,255,0.12)'}`,
        'border-radius:999px', 'padding:9px 16px',
        'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif',
        'font-size:12.5px', 'box-shadow:0 12px 32px rgba(0,0,0,0.35),inset 0 1px 0 rgba(255,255,255,0.12)',
        'display:flex', 'align-items:center', 'gap:10px', 'white-space:nowrap',
      ].join(';');
      b.innerHTML = `
        <span style="width:7px;height:7px;border-radius:50%;background:${armed ? '#F59E0B' : '#22C55E'};flex:none;"></span>
        <span style="font-weight:700;">myBK Pro v${VERSION}</span>
        <span style="color:#8E8E93;">${armed ? 'Hẹn giờ đang bật — đăng nhập ngay để quay lại ĐKMH' : 'Đăng nhập tại đây — Dynamic Island tự mở khi vào ĐKMH'}</span>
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
    const existing = document.getElementById('mybk-helper-host');
    if (existing) existing.style.display = 'block';
    return;
  }
  window.__MYBK_DKMH_HELPER_LOADED__ = true;
  window.__MYBK_HELPER_AUTO_CONFIRM__ = false;

  // =========================================================================
  // 2. TỪ ĐIỂN TÊN MÔN, MÀU SẮC & 3 KẾ HOẠCH ĐÃ KIỂM CHỨNG 0% TRÙNG TIẾT
  // =========================================================================
  const COURSE_META = {
    EE2035: { name: 'Mạch điện tử', short: 'Mạch ĐT' },
    EE2003: { name: 'Trường điện từ', short: 'Trường ĐT' },
    EE2039: { name: 'Vi xử lý', short: 'Vi xử lý' },
    SP1033: { name: 'KTCT Mác-Lênin', short: 'KTCT Mác' },
    EE2005: { name: 'Tín hiệu & Hệ thống', short: 'Tín hiệu' },
    IM1031: { name: 'Khởi nghiệp', short: 'Khởi nghiệp' },
    IM3001: { name: 'Quản trị kinh doanh', short: 'Quản trị KD' },
    EN1003: { name: 'Con người & Môi trường', short: 'Con người MT' },
  };

  function getCourseName(code, fallbackName = '') {
    const c = (code || '').toUpperCase();
    if (COURSE_META[c] && COURSE_META[c].name) return COURSE_META[c].name;
    return fallbackName || c;
  }
  function getCourseShort(code) {
    const c = (code || '').toUpperCase();
    if (COURSE_META[c] && COURSE_META[c].short) return COURSE_META[c].short;
    const n = getCourseName(c, '');
    return n && n !== c ? (n.length > 11 ? n.slice(0, 10) + '…' : n) : c;
  }
  function registerCourseName(code, rawName) {
    const c = (code || '').toUpperCase();
    const cleaned = norm(rawName).replace(/^[-–:\s]+/, '').replace(/\(\s*\d+(?:\.\d+)?\s*(?:TC|tín chỉ).*$/i, '').trim();
    if (!c || !cleaned || cleaned.toUpperCase() === c) return;
    if (!COURSE_META[c]) {
      COURSE_META[c] = { name: cleaned, short: cleaned.length > 11 ? cleaned.slice(0, 10) + '…' : cleaned };
    }
  }

  const COURSE_COLORS = {
    EE2035: { accent: '#3B82F6', bgDark: 'rgba(59,130,246,0.16)', fgDark: '#BFDBFE', bgLight: 'rgba(59,130,246,0.12)', fgLight: '#1D4ED8' },
    EE2003: { accent: '#14B8A6', bgDark: 'rgba(20,184,166,0.16)', fgDark: '#99F6E4', bgLight: 'rgba(20,184,166,0.12)', fgLight: '#0F766E' },
    EE2039: { accent: '#A855F7', bgDark: 'rgba(168,85,247,0.17)', fgDark: '#E9D5FF', bgLight: 'rgba(168,85,247,0.12)', fgLight: '#7E22CE' },
    SP1033: { accent: '#F59E0B', bgDark: 'rgba(245,158,11,0.17)', fgDark: '#FDE68A', bgLight: 'rgba(245,158,11,0.14)', fgLight: '#B45309' },
    EE2005: { accent: '#6366F1', bgDark: 'rgba(99,102,241,0.18)', fgDark: '#C7D2FE', bgLight: 'rgba(99,102,241,0.12)', fgLight: '#4338CA' },
    IM1031: { accent: '#F43F5E', bgDark: 'rgba(244,63,94,0.18)', fgDark: '#FECDD3', bgLight: 'rgba(244,63,94,0.13)', fgLight: '#BE123C' },
    IM3001: { accent: '#EC4899', bgDark: 'rgba(236,72,153,0.18)', fgDark: '#FBCFE8', bgLight: 'rgba(236,72,153,0.12)', fgLight: '#BE185D' },
    EN1003: { accent: '#10B981', bgDark: 'rgba(16,185,129,0.18)', fgDark: '#A7F3D0', bgLight: 'rgba(16,185,129,0.12)', fgLight: '#047857' },
  };
  const FALLBACK_PALETTE = Object.values(COURSE_COLORS);
  function getCourseColor(code) {
    if (COURSE_COLORS[code]) return COURSE_COLORS[code];
    let h = 0;
    for (let i = 0; i < (code || '').length; i++) h = (h * 31 + code.charCodeAt(i)) % FALLBACK_PALETTE.length;
    return FALLBACK_PALETTE[Math.abs(h)];
  }

  // Lịch gốc 14 TC trước khi đổi (dùng cho chức năng so sánh Hiện tại <-> Sau khi chạy)
  const BEFORE_BLOCKS = [
    { code: 'EE2003', day: 0, start: 4, end: 5, tag: 'LT' },
    { code: 'EE2035', day: 0, start: 7, end: 10, tag: 'TN chẵn', dashed: true },
    { code: 'SP1033', day: 1, start: 2, end: 3, tag: 'CC10' },
    { code: 'EE2039', day: 2, start: 2, end: 6, tag: 'TN lẻ', dashed: true },
    { code: 'EE2003', day: 3, start: 11, end: 12, tag: 'Chắn IM' },
    { code: 'EE2005', day: 4, start: 2, end: 5, tag: 'CC01' },
    { code: 'EE2035', day: 4, start: 5, end: 6, tag: 'LT' },
  ];

  const BASE_PLANS = {
    im1031_17: {
      id: 'im1031_17',
      shortLabel: '17 TC · IM1031',
      label: '17 TC • IM1031 (Khởi nghiệp)',
      summary: '12/18 tuần đi 3 ngày • Nghỉ T3',
      keep: 'EE2035 (CC03_CC07)',
      blocks: [
        { code: 'EE2035', day: 0, start: 7, end: 10, tag: 'TN chẵn', dashed: true },
        { code: 'EE2039', day: 0, start: 11, end: 12, tag: 'LT' },
        { code: 'EE2039', day: 2, start: 8, end: 12, tag: 'TN 6w lẻ', dashed: true },
        { code: 'EE2003', day: 3, start: 5, end: 6, tag: 'CC03' },
        { code: 'SP1033', day: 3, start: 8, end: 9, tag: 'CC01' },
        { code: 'IM1031', day: 3, start: 10, end: 11, tag: 'CC02' },
        { code: 'EE2003', day: 4, start: 2, end: 3, tag: 'CC03' },
        { code: 'EE2035', day: 4, start: 5, end: 6, tag: 'LT' },
        { code: 'EE2005', day: 4, start: 8, end: 11, tag: 'CC02' },
      ],
      steps: [
        { id: 's1', type: 'switch', code: 'EE2003', name: 'Trường điện từ', targets: ['CC03_CC03'], note: 'Mở T5 11–12 cho IM1031', criticalGate: true },
        { id: 's2', type: 'add_with_fallback', primary: { code: 'IM1031', target: 'CC02', name: 'Khởi nghiệp' }, fallback: { code: 'IM3001', target: 'CC01', name: 'Quản trị KD' }, note: 'Ưu tiên săn IM1031' },
        { id: 's3', type: 'switch', code: 'EE2039', name: 'Vi xử lý', targets: ['CC02_CC03', 'CC02_CC04'], note: 'Backup CC02_CC04' },
        { id: 's4', type: 'switch_sp', code: 'SP1033', name: 'KTCT Mác-Lênin', ifPrimary: 'CC01', ifFallback: 'CC02', note: 'Tự khớp theo bước 2' },
        { id: 's5', type: 'switch', code: 'EE2005', name: 'Tín hiệu & Hệ thống', targets: ['CC02_CC02'], note: 'Liền mạch T6 8–11' },
      ],
    },
    im3001_17: {
      id: 'im3001_17',
      shortLabel: '17 TC · 3 ngày',
      label: '17 TC • IM3001 (3 ngày cứng)',
      summary: 'Đúng 3 ngày cứng • Nghỉ T3 & T4',
      keep: 'EE2003 (CC02_CC02)',
      blocks: [
        { code: 'SP1033', day: 0, start: 2, end: 3, tag: 'CC06' },
        { code: 'EE2003', day: 0, start: 4, end: 5, tag: 'Giữ' },
        { code: 'EE2039', day: 0, start: 9, end: 10, tag: 'LT' },
        { code: 'EE2035', day: 0, start: 11, end: 12, tag: 'LT' },
        { code: 'IM3001', day: 3, start: 8, end: 9, tag: 'CC01' },
        { code: 'EE2003', day: 3, start: 11, end: 12, tag: 'Giữ' },
        { code: 'EE2035', day: 4, start: 2, end: 6, tag: 'TN chẵn/lẻ', dashed: true },
        { code: 'EE2005', day: 4, start: 8, end: 11, tag: 'CC02' },
      ],
      steps: [
        { id: 's1', type: 'add', code: 'IM3001', name: 'Quản trị kinh doanh', targets: ['CC01'], note: 'T5 8–9' },
        { id: 's2', type: 'switch', code: 'EE2035', name: 'Mạch điện tử', targets: ['CC02_CC06'], note: 'Đổi trước EE2039', criticalGate: true },
        { id: 's3', type: 'switch', code: 'EE2039', name: 'Vi xử lý', targets: ['CC01_CC02'], note: 'T2 9–10 & T6 lẻ' },
        { id: 's4', type: 'switch', code: 'SP1033', name: 'KTCT Mác-Lênin', targets: ['CC06'], note: 'T2 2–3 liền EE2003' },
        { id: 's5', type: 'switch', code: 'EE2005', name: 'Tín hiệu & Hệ thống', targets: ['CC02_CC02'], note: 'Liền mạch T6 8–11' },
      ],
    },
    combo_20: {
      id: 'combo_20',
      shortLabel: '20 TC · Combo',
      label: '20 TC • IM1031 + EN1003',
      summary: '20 TC • Nghỉ T4, T7, CN • Dọn C & D',
      keep: 'EE2035 (CC03_CC07)',
      blocks: [
        { code: 'EE2035', day: 0, start: 7, end: 10, tag: 'TN chẵn', dashed: true },
        { code: 'EN1003', day: 0, start: 11, end: 12, tag: 'CC03' },
        { code: 'EE2039', day: 1, start: 2, end: 6, tag: 'TN 6w lẻ', dashed: true },
        { code: 'EE2039', day: 1, start: 11, end: 12, tag: 'LT' },
        { code: 'EE2003', day: 3, start: 5, end: 6, tag: 'CC03' },
        { code: 'SP1033', day: 3, start: 8, end: 9, tag: 'CC01' },
        { code: 'IM1031', day: 3, start: 10, end: 11, tag: 'CC02' },
        { code: 'EE2003', day: 4, start: 2, end: 3, tag: 'CC03' },
        { code: 'EE2035', day: 4, start: 5, end: 6, tag: 'LT' },
        { code: 'EE2005', day: 4, start: 8, end: 11, tag: 'CC02' },
      ],
      steps: [
        { id: 's1', type: 'switch', code: 'EE2003', name: 'Trường điện từ', targets: ['CC03_CC03'], note: 'Mở T5 11–12', criticalGate: true },
        { id: 's2', type: 'add_with_fallback', primary: { code: 'IM1031', target: 'CC02', name: 'Khởi nghiệp' }, fallback: { code: 'IM3001', target: 'CC01', name: 'Quản trị KD' }, note: 'Săn IM1031 trước' },
        { id: 's3', type: 'add', code: 'EN1003', name: 'Con người & Môi trường', targets: ['CC03'], note: 'T2 11–12' },
        { id: 's4', type: 'switch_sp', code: 'SP1033', name: 'KTCT Mác-Lênin', ifPrimary: 'CC01', ifFallback: 'CC02', note: 'Giải phóng T3 2–3' },
        { id: 's5', type: 'switch', code: 'EE2039', name: 'Vi xử lý', targets: ['CC03_CC06'], note: 'Gom trọn sang T3' },
        { id: 's6', type: 'switch', code: 'EE2005', name: 'Tín hiệu & Hệ thống', targets: ['CC02_CC02'], note: 'Liền mạch T6 8–11' },
      ],
    },
  };

  // =========================================================================
  // 3. TRẠNG THÁI ỨNG DỤNG
  // =========================================================================
  let customPlans = {};
  try { customPlans = JSON.parse(persistGet(K_CUSTOM_PLANS, '{}') || '{}') || {}; } catch (_) { customPlans = {}; }

  function getAllPlans() {
    return { ...BASE_PLANS, ...customPlans };
  }

  let currentPlanId = storeGet(K_PLAN, 'im1031_17');
  if (!getAllPlans()[currentPlanId]) currentPlanId = 'im1031_17';

  let targetTimeStr = storeGet(K_TARGET_TIME, '10:00:01');
  if (!/^\d{2}:\d{2}:\d{2}$/.test(targetTimeStr)) targetTimeStr = '10:00:01';

  let autoRunArmed = storeGet(K_AUTORUN, '0') === '1';
  let soundEnabled = storeGet(K_SOUND, '1') !== '0';
  let keepAliveEnabled = storeGet(K_KEEPALIVE, '1') !== '0';
  let autoSnipeEnabled = storeGet(K_SNIPE, '0') === '1';
  let lightTheme = persistGet(K_THEME, 'dark') === 'light';

  let stepOverrides = {};
  try { stepOverrides = JSON.parse(storeGet(K_OVERRIDES, '{}') || '{}') || {}; } catch (_) { stepOverrides = {}; }

  let islandMode = 'studio'; // 'pill' | 'studio' | 'live'
  let studioTab = 'plan'; // 'plan' | 'manage' | 'settings'
  let diffMode = 'after'; // 'before' | 'after'
  let hoveredCode = null;
  let editingStepId = null;
  let showJsonPanel = false;

  let stopRequested = false;
  let isRunning = false;
  let isWatching = false;
  let watchTimer = null;
  let stepStates = {}; // { stepId: { status, seatText, dk, max, left } }
  let lastElectiveResult = null;

  let serverOffsetMs = 0;
  let serverSynced = false;
  let lastRttMs = null;
  let sessionExpiredAlert = false;
  let autoResyncedT60 = false;
  let lastCountdownBeepSec = -1;

  // Shadow DOM refs
  let shadow = null;
  const $ = (id) => (shadow ? shadow.getElementById(id) : null);
  const $$ = (sel) => (shadow ? Array.from(shadow.querySelectorAll(sel)) : []);

  function getActivePlan() {
    const all = getAllPlans();
    const base = all[currentPlanId] || BASE_PLANS.im1031_17;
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
          return { ...s, ifPrimary: ov.ifPrimary || s.ifPrimary, ifFallback: ov.ifFallback || s.ifFallback };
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
  function saveCustomPlans() {
    try { persistSet(K_CUSTOM_PLANS, JSON.stringify(customPlans)); } catch (_) {}
  }

  // =========================================================================
  // 4. TIỆN ÍCH CỐT LÕI, ÂM THANH, SONNER TOAST & LOG BỀN VỮNG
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
    try { return window.jQuery && typeof window.jQuery.active === 'number' ? window.jQuery.active : 0; }
    catch (_) { return 0; }
  }

  // Web Audio API
  let audioCtx = null;
  function playTone(kind) {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const patterns = {
        tick: [[880, 0.055, 0.045]],
        ok: [[523.25, 0.075, 0.065], [659.25, 0.1, 0.075]],
        done: [[523.25, 0.065, 0.065], [659.25, 0.065, 0.065], [783.99, 0.085, 0.075], [1046.5, 0.17, 0.085]],
        warn: [[440, 0.085, 0.075], [392, 0.1, 0.075]],
        err: [[330, 0.11, 0.09], [246.94, 0.16, 0.09]],
        seat: [[783.99, 0.075, 0.075], [987.77, 0.11, 0.085]],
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
        t += dur + 0.028;
      }
    } catch (_) {}
  }

  function showSonner(msg, tone = 'info') {
    const stack = $('mbk-toasts');
    if (!stack) return;
    const dotColors = { ok: '#22C55E', warn: '#F59E0B', err: '#EF4444', info: '#38BDF8' };
    const el = document.createElement('div');
    el.className = 'mbk-toast';
    el.innerHTML = `<span class="mbk-tdot" style="background:${dotColors[tone] || dotColors.info};"></span><span>${escapeHtml(msg)}</span>`;
    stack.appendChild(el);
    while (stack.children.length > 2) stack.firstElementChild.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let logBuffer = [];
  try { logBuffer = JSON.parse(sessionStorage.getItem(K_LOGS) || '[]') || []; } catch (_) { logBuffer = []; }

  function appendLogDOM(entry) {
    const box = $('mbk-log-box');
    const ticker = $('mbk-ticker-text');
    if (ticker) ticker.textContent = `[${entry.time}] ${entry.msg}`;
    if (!box) return;
    const palette = { info: '#A1A1AA', ok: '#22C55E', warn: '#F59E0B', err: '#EF4444', step: '#38BDF8' };
    const row = document.createElement('div');
    row.className = 'mbk-log-line';
    row.style.color = palette[entry.level] || palette.info;
    row.textContent = `[${entry.time}] ${entry.msg}`;
    box.appendChild(row);
    box.scrollTop = box.scrollHeight;
  }

  function log(msg, level = 'info', toast = false) {
    const time = nowServer().toLocaleTimeString('vi-VN', { hour12: false });
    const entry = { time, msg, level };
    logBuffer.push(entry);
    if (logBuffer.length > 140) logBuffer = logBuffer.slice(-140);
    try { sessionStorage.setItem(K_LOGS, JSON.stringify(logBuffer)); } catch (_) {}
    console.log(`[myBK-Helper ${time}] ${msg}`);
    appendLogDOM(entry);
    if (toast) showSonner(msg, level === 'step' ? 'info' : level);
  }

  function clearLog() {
    logBuffer = [];
    try { sessionStorage.removeItem(K_LOGS); } catch (_) {}
    const box = $('mbk-log-box');
    if (box) box.innerHTML = '';
    const ticker = $('mbk-ticker-text');
    if (ticker) ticker.textContent = 'Nhật ký trống.';
  }

  function hydrateLogDOM() {
    const box = $('mbk-log-box');
    if (box) box.innerHTML = '';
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

  async function waitLoadingDone(timeoutMs = 15000) {
    let quietStreak = 0;
    await waitFor(() => {
      const loaders = document.querySelectorAll('.p-loading-container, .ploading, .loading-overlay, .blockUI');
      for (const el of loaders) {
        if (isVisible(el)) { quietStreak = 0; return false; }
      }
      if (getJqActive() > 0) { quietStreak = 0; return false; }
      quietStreak += 1;
      return quietStreak >= 2;
    }, timeoutMs, 80);
  }

  function isOnEditPage() {
    return !!document.getElementById('txtMSMHSearch') && !!document.getElementById('btnMSMHSearch');
  }

  // =========================================================================
  // 5. ĐỒNG BỘ GIỜ SERVER (HTTP Date HEADER) & GIỮ PHIÊN CAS
  // =========================================================================
  async function syncServerTime(silent = false) {
    const url = location.href.split('#')[0];
    const tryReq = async (method) => {
      const t0 = Date.now();
      const res = await fetch(url, { method, cache: 'no-store', credentials: 'same-origin', redirect: 'follow' });
      const t1 = Date.now();
      return { res, t0, t1 };
    };

    try {
      let attempt = await tryReq('HEAD');
      if (!attempt.res.headers.get('date') && attempt.res.ok) attempt = await tryReq('GET');
      const { res, t0, t1 } = attempt;
      const rtt = t1 - t0;
      lastRttMs = rtt;

      if ((res.url && res.url.includes('sso.hcmut.edu.vn')) || res.status === 401 || res.status === 403) {
        sessionExpiredAlert = true;
        playTone('err');
        log('Cảnh báo: Phiên CAS đã hết hạn (chuyển về SSO)! Hãy F5 đăng nhập lại ngay.', 'err', true);
        updateStatusUI();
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
            log(`Đã đồng bộ giờ server: lệch ${sign}${(serverOffsetMs / 1000).toFixed(2)}s (RTT ${rtt}ms).`, 'ok', true);
          }
          updateStatusUI();
          return true;
        }
      }
      if (!silent) log(`Ping server OK (RTT ${rtt}ms) — dùng giờ máy.`, 'info');
      return true;
    } catch (e) {
      if (!silent) log(`Không đồng bộ được giờ server (${e.message}) — dùng giờ máy.`, 'warn');
      return false;
    }
  }

  // =========================================================================
  // 6. ĐỌC & PHÂN LOẠI TOAST / MODAL CỦA MYBK
  // =========================================================================
  function readToastItems() {
    const alerts = Array.from(document.querySelectorAll(
      '.alert[data-notify="container"], .alert-danger, .alert-warning, .alert-success, .alert-info'
    ));
    return alerts
      .filter((el) => isVisible(el))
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
      try { btn.click(); } catch (_) {}
    });
  }

  function findVisibleConfirmModalButton() {
    const selectors = [
      '.modal.in button', '.modal.show button', '.bootbox button',
      '.swal2-container button', '.sweet-alert button', '.ui-dialog button',
    ];
    const btns = Array.from(document.querySelectorAll(selectors.join(', ')))
      .filter((b) => isVisible(b) && !b.disabled);
    if (!btns.length) return null;

    const rejectRe = /^(đóng|không|cancel|close|thoát|bỏ qua|×)$/i;
    const confirmRe = /đồng ý|xác nhận|xóa|xoá|hủy đăng ký|huỷ đăng ký|có|ok|yes|confirm/i;

    for (const b of btns) {
      const t = norm(b.innerText || b.value);
      if (!t || rejectRe.test(t)) continue;
      if (confirmRe.test(t)) return b;
    }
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
        log(`Tự bấm xác nhận hộp thoại: "${norm(btn.innerText || 'OK')}"`, 'info');
        btn.click();
        return true;
      }
      await sleep(90);
    }
    return false;
  }

  // =========================================================================
  // 7. ĐIỀU HƯỚNG VÀO HK262_D2 -> ĐĂNG KÝ/ HIỆU CHỈNH
  // =========================================================================
  async function navigateToEditPage() {
    if (isOnEditPage()) {
      await waitLoadingDone();
      return true;
    }
    log('Đang vào đợt HK262_D2 → ĐĂNG KÝ/ HIỆU CHỈNH...', 'step');

    const findEditBtn = () => {
      const btns = Array.from(document.querySelectorAll('button, a, input[type="button"]'));
      return btns.find((b) => isVisible(b) && /đăng ký\s*\/\s*hiệu chỉnh/i.test(norm(b.innerText || b.value)));
    };

    let editBtn = findEditBtn();
    if (!editBtn) {
      const findHkRow = () => Array.from(document.querySelectorAll('tr')).find((r) => isVisible(r) && norm(r.innerText).includes('HK262_D2'));
      const hkRow = await waitFor(findHkRow, 8000, 150);
      if (!hkRow) {
        log('Không thấy đợt HK262_D2. Hãy bấm "ĐĂNG KÝ MÔN HỌC" ở menu trên.', 'err', true);
        return false;
      }
      hkRow.click();
      editBtn = await waitFor(findEditBtn, 15000, 150);
      if (!editBtn) {
        log('Chưa thấy nút "ĐĂNG KÝ/ HIỆU CHỈNH" sau khi bấm HK262_D2.', 'err', true);
        return false;
      }
    }

    editBtn.click();
    const ok = await waitFor(isOnEditPage, 15000, 150);
    if (ok) {
      await waitLoadingDone();
      log('Đã vào trang ĐĂNG KÝ/ HIỆU CHỈNH (HK262_D2).', 'ok', true);
      updateStatusUI();
      renderManageTab();
      return true;
    }
    log('Hết giờ chờ khi mở trang ĐĂNG KÝ/ HIỆU CHỈNH.', 'err', true);
    return false;
  }

  // =========================================================================
  // 8. ĐỌC PHIẾU ĐĂNG KÝ & NHẬN DIỆN MỞ KHÓA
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

      // Tự học tên môn thật từ tiêu đề myBK (hữu ích cho mọi ngành/bạn bè)
      if (code) {
        const afterCode = titleText.slice(titleText.indexOf(code) + code.length);
        registerCourseName(code, afterCode);
      }

      let group = '';
      const tds = panel.querySelectorAll('.panel-body table tr td.item_list');
      if (tds.length > 0) group = norm(tds[0].innerText);
      else {
        const anyTd = panel.querySelector('.panel-body table tbody tr td');
        if (anyTd) group = norm(anyTd.innerText);
      }

      let credits = null;
      const tcMatch = titleText.match(/(\d+(?:\.\d+)?)\s*(?:TC|tín chỉ)/i);
      if (tcMatch) credits = parseFloat(tcMatch[1]);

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
          if (isVisible(target) && !target.disabled && !target.classList.contains('disabled')) return target;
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
        hasIcon || cls.includes('btn-danger') ||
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
  // 9. TÌM KIẾM, ĐỌC SĨ SỐ & INLINE HIGHLIGHT TRỰC TIẾP TRÊN BẢNG MYBK
  // =========================================================================
  function getPlanTargetsForCourse(courseCode) {
    const plan = getActivePlan();
    const targets = new Set();
    for (const s of plan.steps) {
      if ((s.type === 'switch' || s.type === 'add') && s.code === courseCode) {
        s.targets.forEach((t) => targets.add(t));
      } else if (s.type === 'switch_sp' && s.code === courseCode) {
        targets.add(s.ifPrimary);
        targets.add(s.ifFallback);
      } else if (s.type === 'add_with_fallback') {
        if (s.primary.code === courseCode) targets.add(s.primary.target);
        if (s.fallback.code === courseCode) targets.add(s.fallback.target);
      }
    }
    return targets;
  }

  function highlightMatchingRows(courseCode, groups) {
    const targets = getPlanTargetsForCourse(courseCode);
    if (!targets.size) return;
    for (const g of groups) {
      if (!targets.has(g.group) || !g.rowEl) continue;
      if (g.rowEl.getAttribute('data-mbk-hl') === '1') continue;
      g.rowEl.setAttribute('data-mbk-hl', '1');
      g.rowEl.style.backgroundColor = '#EFF6FF';
      g.rowEl.style.boxShadow = 'inset 3px 0 0 #005CA9';
      const firstTd = g.rowEl.querySelector('td');
      if (firstTd && !firstTd.querySelector('.mbk-inline-tag')) {
        const tag = document.createElement('span');
        tag.className = 'mbk-inline-tag';
        tag.textContent = 'Mục tiêu';
        tag.style.cssText = 'display:inline-block;margin-left:6px;padding:1px 6px;border-radius:4px;background:#005CA9;color:#FFF;font-size:10px;font-weight:700;vertical-align:middle;';
        firstTd.appendChild(tag);
      }
    }
  }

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
        if (respText.includes('không được mở') || respText.includes('không tìm thấy')) return 'NOT_FOUND';
        if (mutated && !tbl && rows.length === 0 && respText.length > 0 && !/đang tải|loading/i.test(respText)) return 'NOT_FOUND';
        return null;
      }, 18000, 100);

      if (!row) return { found: false, timeout: true, groups: [] };
      if (row === 'NOT_FOUND') return { found: false, timeout: false, groups: [] };

      // Học tên môn từ dòng kết quả nếu chưa có trong COURSE_META
      const rowCells = Array.from(row.querySelectorAll('td'));
      if (rowCells.length >= 2) {
        const candidateName = norm(rowCells[1].innerText);
        if (candidateName && !/^\d/.test(candidateName)) registerCourseName(code, candidateName);
      }

      const numId = row.id.replace('monHoc', '');
      let detailDiv = document.getElementById(`divTKBMonHoc${numId}`);
      if (!detailDiv || detailDiv.querySelectorAll('tr').length <= 1 || !isVisible(detailDiv)) {
        row.click();
        detailDiv = await waitFor(() => {
          const d = document.getElementById(`divTKBMonHoc${numId}`);
          if (!d || getJqActive() > 0) return null;
          return d.querySelectorAll('tr').length > 1 ? d : null;
        }, 18000, 100);
      }

      if (!detailDiv) return { found: true, timeout: true, numId, groups: [] };
      await waitLoadingDone(5000);

      const groups = [];
      const trs = Array.from(detailDiv.querySelectorAll('tr'));
      for (const tr of trs) {
        const parentTbl = tr.closest('table');
        if (parentTbl && parentTbl.classList.contains('table')) continue;
        const tds = Array.from(tr.children).filter((c) => c.tagName === 'TD');
        if (tds.length < 4) continue;
        const grpName = norm(tds[0].innerText).replace(/Mục tiêu$/i, '').trim();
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

      highlightMatchingRows(code, groups);
      return { found: true, timeout: false, numId, groups };
    } finally {
      if (observer) observer.disconnect();
    }
  }

  async function searchAndExpand(courseCode, retries = 1) {
    let info = await searchAndExpandOnce(courseCode);
    if (info.timeout && retries > 0) {
      log(`Tìm ${courseCode} bị chậm — thử lại nhẹ sau 1.2s...`, 'warn');
      await sleep(1200);
      info = await searchAndExpandOnce(courseCode);
    }
    return info;
  }

  // =========================================================================
  // 10. HỦY LỚP CŨ / ĐĂNG KÝ MỚI / ĐỔI LỚP AN TOÀN CÓ ROLLBACK
  // =========================================================================
  async function cancelExistingCourse(courseCode) {
    const reg = findRegistered(courseCode);
    if (!reg) return true;

    const cancelBtn = findCancelButton(reg.panel);
    if (!cancelBtn) {
      log(`Không thấy nút Hủy của ${courseCode} ${getCourseName(courseCode)} (${reg.group}). Phiếu có thể đang khóa.`, 'err', true);
      return false;
    }

    clearToasts();
    const origConfirm = window.confirm;
    window.confirm = () => true;
    window.__MYBK_HELPER_AUTO_CONFIRM__ = true;
    console.log('[myBK-Helper-Signal] AUTO_CONFIRM_ON');

    try {
      log(`Hủy lớp cũ ${courseCode} ${getCourseName(courseCode)} (${reg.group})...`, 'info');
      cancelBtn.click();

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
        log(`Đã hủy ${courseCode} (${reg.group}).`, 'ok');
        renderManageTab();
        await sleep(200);
        return true;
      }

      const msg = (result && result.text) || readToasts().join(' | ') || '(trống)';
      log(`Hủy ${courseCode} chưa thành công: ${msg}`, 'warn');
      return false;
    } finally {
      window.confirm = origConfirm;
      window.__MYBK_HELPER_AUTO_CONFIRM__ = false;
      console.log('[myBK-Helper-Signal] AUTO_CONFIRM_OFF');
    }
  }

  async function registerGroup(courseCode, targetGroup, preloadedInfo = null) {
    const info = preloadedInfo || await searchAndExpand(courseCode);
    const cname = getCourseName(courseCode);
    if (!info.found) {
      log(`Không tìm thấy môn ${courseCode} ${cname}.`, 'err');
      return { ok: false, code: info.timeout ? 'TIMEOUT' : 'NOT_FOUND', reason: info.timeout ? 'TIMEOUT' : 'NOT_FOUND' };
    }

    const g = info.groups.find((x) => x.group === targetGroup);
    if (!g) {
      log(`Không thấy nhóm ${targetGroup} của ${courseCode} ${cname}.`, 'err');
      return { ok: false, code: 'GROUP_NOT_FOUND', reason: 'GROUP_NOT_FOUND' };
    }
    if (g.seatsLeft <= 0) {
      log(`${courseCode} ${cname} (${targetGroup}) đã HẾT CHỖ (${g.dk}/${g.max}).`, 'warn');
      return { ok: false, code: 'FULL', reason: `FULL (${g.dk}/${g.max})` };
    }
    if (!g.chooseBtn) {
      log(`${courseCode} ${targetGroup} (${g.dk}/${g.max}) chưa có nút Chọn khả dụng.`, 'warn');
      return { ok: false, code: 'NO_BUTTON', reason: 'NO_BUTTON' };
    }

    clearToasts();
    const origConfirm = window.confirm;
    window.confirm = () => true;
    window.__MYBK_HELPER_AUTO_CONFIRM__ = true;
    console.log('[myBK-Helper-Signal] AUTO_CONFIRM_ON');

    try {
      log(`Chọn ${courseCode} ${cname} → ${targetGroup} (${g.dk}/${g.max})...`, 'info');
      g.chooseBtn.click();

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
          log(`Server báo thành công ${courseCode} ${targetGroup} — đang chờ bảng cập nhật...`, 'info');
        }
        return null;
      }, 22000, 120);

      await waitLoadingDone(8000);
      const afterReg = findRegistered(courseCode);
      if (afterReg && afterReg.group === targetGroup) {
        log(`Thành công: ${courseCode} ${cname} → ${targetGroup}`, 'ok', true);
        playTone('ok');
        renderManageTab();
        return { ok: true, group: targetGroup };
      }

      const draft = findDraft(courseCode);
      if (draft && draft.group === targetGroup) {
        log(`${courseCode} ${targetGroup} đang ở "Danh sách nháp" — hãy kiểm tra nút xác nhận trên trang.`, 'warn', true);
      }

      const finalTc = (settled && settled.tc) || classifyToasts(readToastItems());
      const reason = finalTc.text || 'Hết giờ chờ phản hồi';
      const code = finalTc.code || 'TIMEOUT';
      log(`Chưa vào được ${courseCode} ${targetGroup}: ${reason}`, 'err');
      return { ok: false, code, reason };
    } finally {
      window.confirm = origConfirm;
      window.__MYBK_HELPER_AUTO_CONFIRM__ = false;
      console.log('[myBK-Helper-Signal] AUTO_CONFIRM_OFF');
    }
  }

  async function safeSwitchCourse(courseCode, targetList) {
    const cname = getCourseName(courseCode);
    const cur = findRegistered(courseCode);
    if (cur && targetList.includes(cur.group)) {
      log(`${courseCode} ${cname} đã ở đúng nhóm ${cur.group}.`, 'ok');
      return { ok: true, group: cur.group, skipped: true };
    }

    const info = await searchAndExpand(courseCode);
    if (!info.found) {
      log(`Không tìm thấy ${courseCode} → giữ nguyên lớp cũ ${cur ? cur.group : ''}.`, 'warn');
      return { ok: false, code: info.timeout ? 'TIMEOUT' : 'NOT_FOUND' };
    }

    const openTargets = [];
    for (const t of targetList) {
      const g = info.groups.find((x) => x.group === t);
      if (g && g.seatsLeft > 0) openTargets.push(g);
      else if (g) log(`${courseCode} ${t} đã đầy (${g.dk}/${g.max}).`, 'warn');
      else log(`Không thấy nhóm ${t} của ${courseCode}.`, 'warn');
    }

    if (openTargets.length === 0) {
      log(`AN TOÀN: Nhóm đích của ${courseCode} đã đầy → KHÔNG hủy ${cur ? cur.group : 'lớp cũ'}.`, 'warn', true);
      return { ok: false, code: 'FULL' };
    }

    const primaryChoice = openTargets[0];
    log(`${courseCode} ${primaryChoice.group} còn ${primaryChoice.seatsLeft} chỗ (${primaryChoice.dk}/${primaryChoice.max}).`, 'ok');

    let canceledOld = false;
    if (!cur) {
      const rDirect = await registerGroup(courseCode, primaryChoice.group, info);
      if (rDirect.ok) return { ok: true, group: primaryChoice.group };
    } else if (primaryChoice.chooseBtn) {
      const rDirect = await registerGroup(courseCode, primaryChoice.group, info);
      if (rDirect.ok) return { ok: true, group: primaryChoice.group };

      if (rDirect.code === 'ALREADY_REGISTERED' || rDirect.code === 'CONFLICT') {
        log(`myBK yêu cầu hủy lớp cũ ${courseCode} (${cur.group}) trước khi sang ${primaryChoice.group}...`, 'info');
        const recheck = await searchAndExpand(courseCode);
        const reG = recheck.groups.find((x) => x.group === primaryChoice.group);
        if (!reG || reG.seatsLeft <= 0) {
          log(`AN TOÀN: ${courseCode} ${primaryChoice.group} vừa hết chỗ → giữ nguyên ${cur.group}.`, 'warn', true);
          return { ok: false, code: 'FULL' };
        }
        canceledOld = await cancelExistingCourse(courseCode);
        if (!canceledOld) return { ok: false, code: 'CANCEL_FAILED' };

        const rAfterCancel = await registerGroup(courseCode, primaryChoice.group);
        if (rAfterCancel.ok) return { ok: true, group: primaryChoice.group };
      }
    } else {
      canceledOld = await cancelExistingCourse(courseCode);
      if (!canceledOld) return { ok: false, code: 'CANCEL_FAILED' };
      const rAfterCancel = await registerGroup(courseCode, primaryChoice.group);
      if (rAfterCancel.ok) return { ok: true, group: primaryChoice.group };
    }

    // Thử nhóm dự phòng
    for (const t of targetList) {
      if (t === primaryChoice.group) continue;
      log(`Thử nhóm dự phòng ${courseCode} ${t}...`, 'warn');
      if (cur && findRegistered(courseCode)) {
        const subInfo = await searchAndExpand(courseCode);
        const subG = subInfo.groups.find((x) => x.group === t);
        if (!subG || subG.seatsLeft <= 0) continue;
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

    // Verified Rollback (tối đa 2 lượt)
    if (cur && !findRegistered(courseCode)) {
      log(`ROLLBACK: Đang khôi phục lớp cũ ${courseCode} ${cur.group}...`, 'warn', true);
      playTone('warn');
      for (let attempt = 1; attempt <= 2; attempt++) {
        const rb = await registerGroup(courseCode, cur.group);
        if (rb.ok) {
          log(`Đã khôi phục an toàn ${courseCode} ${cur.group}.`, 'ok', true);
          return { ok: false, code: 'ROLLED_BACK' };
        }
        if (attempt < 2) await sleep(1000);
      }
      playTone('err');
      log(`KHẨN CẤP: Khôi phục ${courseCode} ${cur.group} thất bại — kiểm tra thủ công ngay!`, 'err', true);
    }

    return { ok: false, code: 'FAILED' };
  }

  // =========================================================================
  // 11. THỰC THI TỪNG BƯỚC, QUÉT SĨ SỐ, LIVE WATCHER & ĐĂNG KÝ
  // =========================================================================
  function setStepState(stepId, patch) {
    stepStates[stepId] = { ...(stepStates[stepId] || { status: 'idle', seatText: '' }), ...patch };
    renderSteps();
  }

  function updateLiveBar(stepTag, title, sub, pct, tone = 'running') {
    const tagEl = $('mbk-live-tag');
    const titleEl = $('mbk-live-title');
    const subEl = $('mbk-live-sub');
    const beamEl = $('mbk-live-beam');
    const dotEl = $('mbk-live-dot');
    if (tagEl) tagEl.textContent = stepTag;
    if (titleEl) titleEl.textContent = title;
    if (subEl) subEl.textContent = sub;
    if (beamEl && typeof pct === 'number') beamEl.style.width = `${Math.max(4, Math.min(100, pct))}%`;
    if (dotEl) {
      const c = tone === 'ok' ? '#22C55E' : tone === 'err' ? '#EF4444' : '#38BDF8';
      dotEl.style.background = c;
      dotEl.style.color = c;
    }
  }

  async function executeSingleStep(step) {
    setStepState(step.id, { status: 'running' });
    if (step.type === 'switch') {
      const res = await safeSwitchCourse(step.code, step.targets);
      setStepState(step.id, { status: res.ok ? 'done' : 'error', seatText: res.ok ? `Đã vào ${res.group}` : stepStates[step.id].seatText });
      return res;
    }

    if (step.type === 'add') {
      const existing = findRegistered(step.code);
      if (existing) {
        log(`Đã có sẵn ${step.code} (${existing.group}).`, 'ok');
        setStepState(step.id, { status: 'done', seatText: `Đã có ${existing.group}` });
        return { ok: true, group: existing.group };
      }
      for (const t of step.targets) {
        let res = await registerGroup(step.code, t);
        if (!res.ok && res.code === 'TIMEOUT') {
          await sleep(1200);
          res = await registerGroup(step.code, t);
        }
        if (res.ok) {
          setStepState(step.id, { status: 'done', seatText: `Đã vào ${t}` });
          return { ok: true, group: t };
        }
      }
      setStepState(step.id, { status: 'error' });
      return { ok: false };
    }

    if (step.type === 'add_with_fallback') {
      const p = step.primary;
      const fb = step.fallback;
      if (findRegistered(p.code)) {
        lastElectiveResult = 'primary';
        setStepState(step.id, { status: 'done', seatText: `Đã có ${p.code} ${p.target}` });
        return { ok: true, mode: 'primary' };
      }
      if (findRegistered(fb.code)) {
        lastElectiveResult = 'fallback';
        setStepState(step.id, { status: 'backup', seatText: `Dự phòng ${fb.code} ${fb.target}` });
        return { ok: true, mode: 'fallback' };
      }
      let r1 = await registerGroup(p.code, p.target);
      if (!r1.ok && r1.code === 'TIMEOUT') {
        await sleep(1000);
        r1 = await registerGroup(p.code, p.target);
      }
      if (r1.ok) {
        lastElectiveResult = 'primary';
        setStepState(step.id, { status: 'done', seatText: `Đã vào ${p.code} ${p.target}` });
        return { ok: true, mode: 'primary' };
      }
      log(`Chuyển tự động sang dự phòng ${fb.code} ${getCourseName(fb.code)} (${fb.target})...`, 'warn', true);
      const r2 = await registerGroup(fb.code, fb.target);
      if (r2.ok) {
        lastElectiveResult = 'fallback';
        setStepState(step.id, { status: 'backup', seatText: `Dự phòng ${fb.code} ${fb.target}` });
        return { ok: true, mode: 'fallback' };
      }
      setStepState(step.id, { status: 'error' });
      return { ok: false };
    }

    if (step.type === 'switch_sp') {
      let targets = [step.ifPrimary, step.ifFallback];
      if (findRegistered('IM1031') || lastElectiveResult === 'primary') targets = [step.ifPrimary];
      else if (findRegistered('IM3001') || lastElectiveResult === 'fallback') targets = [step.ifFallback];
      const res = await safeSwitchCourse(step.code, targets);
      setStepState(step.id, { status: res.ok ? 'done' : 'error', seatText: res.ok ? `Đã vào ${res.group}` : stepStates[step.id].seatText });
      return res;
    }

    return { ok: false };
  }

  async function scanPlanSeatsOnce(isWatchCycle = false) {
    const plan = getActivePlan();
    let openedAlert = false;

    for (const step of plan.steps) {
      checkStopped();
      if (!isWatchCycle) setStepState(step.id, { status: 'running' });

      if (step.type === 'add_with_fallback') {
        const i1 = await searchAndExpand(step.primary.code);
        const g1 = i1.groups.find((x) => x.group === step.primary.target);
        await sleep(160);
        const i2 = await searchAndExpand(step.fallback.code);
        const g2 = i2.groups.find((x) => x.group === step.fallback.target);

        const s1 = g1 ? `${g1.dk}/${g1.max}` : 'N/A';
        const s2 = g2 ? `${step.fallback.code} ${g2.dk}/${g2.max}` : `${step.fallback.code} N/A`;
        const regP = findRegistered(step.primary.code);
        const regF = findRegistered(step.fallback.code);
        const prev = stepStates[step.id];
        if (isWatchCycle && prev && prev.status === 'error' && g1 && g1.seatsLeft > 0) openedAlert = true;

        const status = regP ? 'done' : regF ? 'backup' : (g1 && g1.seatsLeft > 0) ? 'ready' : (g2 && g2.seatsLeft > 0) ? 'backup' : 'error';
        setStepState(step.id, {
          status,
          seatText: regP ? `Đã có ${regP.group}` : `${s1} · ${s2}`,
          dk: g1 ? g1.dk : null,
          max: g1 ? g1.max : null,
          left: g1 ? g1.seatsLeft : (g2 ? g2.seatsLeft : 0),
        });
        if (!isWatchCycle) {
          log(`${step.primary.code} ${getCourseName(step.primary.code)} (${step.primary.target}): ${s1} | ${s2}`, status === 'error' ? 'err' : status === 'backup' ? 'warn' : 'ok');
        } else if (g1 && g1.seatsLeft <= 3 && g1.seatsLeft > 0) {
          log(`Chú ý: ${step.primary.code} ${g1.group} chỉ còn ${g1.seatsLeft} chỗ (${g1.dk}/${g1.max})!`, 'warn', true);
        }
      } else {
        const tList = step.type === 'switch_sp' ? [step.ifPrimary, step.ifFallback] : step.targets;
        const cur = findRegistered(step.code);
        const already = cur && tList.includes(cur.group);
        if (already) {
          setStepState(step.id, { status: 'done', seatText: `Đã đúng ${cur.group}`, dk: null, max: null, left: 99 });
          if (!isWatchCycle) log(`${step.code} ${getCourseName(step.code)} → Đã đúng ${cur.group}`, 'ok');
          continue;
        }
        const info = await searchAndExpand(step.code);
        const firstOpen = tList.map((gn) => info.groups.find((x) => x.group === gn)).find((g) => g && g.seatsLeft > 0);
        const firstAny = tList.map((gn) => info.groups.find((x) => x.group === gn)).find(Boolean);
        const refG = firstOpen || firstAny;

        const parts = tList.map((gn) => {
          const g = info.groups.find((x) => x.group === gn);
          return g ? `${gn} ${g.dk}/${g.max}` : `${gn} N/A`;
        });
        const prev = stepStates[step.id];
        if (isWatchCycle && prev && prev.status === 'error' && firstOpen) openedAlert = true;

        setStepState(step.id, {
          status: firstOpen ? 'ready' : 'error',
          seatText: parts.join(' · '),
          dk: refG ? refG.dk : null,
          max: refG ? refG.max : null,
          left: refG ? refG.seatsLeft : 0,
        });
        if (!isWatchCycle) log(`${step.code} ${getCourseName(step.code)} → ${parts.join(' | ')}`, firstOpen ? 'ok' : 'warn');
      }
      await sleep(180);
    }

    if (openedAlert) {
      playTone('seat');
      log('Phát hiện lớp mục tiêu vừa nhả chỗ trống!', 'ok', true);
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
      log(`Quét sĩ số thực tế cho [${plan.shortLabel}] (chỉ đọc)...`, 'step');
      const portal = getPortalLockState();
      log(`Phiếu hiện có ${portal.regs.length} môn (${portal.unlocked ? 'ĐÃ MỞ KHÓA' : 'ĐANG KHÓA'}).`, portal.unlocked ? 'ok' : 'warn');
      await scanPlanSeatsOnce(false);
      log('Quét xong sĩ số toàn bộ kế hoạch.', 'ok', true);
      renderManageTab();
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('Đã dừng quét.', 'warn');
      else log(`Lỗi quét: ${e.message}`, 'err', true);
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusUI();
    }
  }

  function stopLiveWatch() {
    if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
    isWatching = false;
    const btn = $('mbk-btn-watch');
    if (btn) btn.classList.remove('active');
    const lbl = $('mbk-watch-lbl');
    if (lbl) lbl.textContent = 'Theo dõi';
  }

  async function toggleLiveWatch() {
    if (isWatching) {
      stopLiveWatch();
      log('Đã tắt Theo dõi sĩ số.', 'info', true);
      return;
    }
    if (isRunning) return;
    if (!isOnEditPage()) {
      const navOk = await navigateToEditPage();
      if (!navOk) return;
    }
    isWatching = true;
    stopRequested = false;
    const btn = $('mbk-btn-watch');
    if (btn) btn.classList.add('active');
    const lbl = $('mbk-watch-lbl');
    if (lbl) lbl.textContent = 'Đang dõi…';
    log('Bật Theo dõi sĩ số (10s/vòng, siêu nhẹ).', 'step', true);

    const loop = async () => {
      if (!isWatching || stopRequested) { stopLiveWatch(); return; }
      if (!isRunning) {
        isRunning = true;
        updateRunningUI(true);
        try {
          await scanPlanSeatsOnce(true);
        } catch (e) {
          if (e.message === 'USER_STOPPED') { stopLiveWatch(); return; }
          log(`Lỗi vòng theo dõi: ${e.message}`, 'warn');
        } finally {
          isRunning = false;
          updateRunningUI(false);
          updateStatusUI();
        }
      }
      if (isWatching && !stopRequested) watchTimer = setTimeout(loop, 10000);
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

    // Chuyển sang Live Activity "Flight Deck" để nhìn rõ trang myBK đang chạy thực tế!
    setIslandMode('live');
    updateLiveBar('INIT', 'Đang chuẩn bị mở cổng HK262_D2...', 'Kiểm tra trạng thái khóa phiếu đăng ký', 8, 'running');

    try {
      if (!isOnEditPage()) {
        const navOk = await navigateToEditPage();
        if (!navOk) { setIslandMode('studio'); return; }
      }

      await waitLoadingDone(8000);
      const portal = getPortalLockState();
      if (!portal.unlocked) {
        if (autoRetryLeft > 0) {
          updateLiveBar('WAIT', `Phiếu còn khóa — thử mở lại sau 3s`, `Còn ${autoRetryLeft} lượt thử (server myBK có thể chậm vài giây)`, 14, 'running');
          log(`Phiếu vẫn khóa — tải lại sau 3s (còn ${autoRetryLeft} lần)...`, 'warn');
          await sleep(3000);
          checkStopped();
          storeSet(K_FIRE, String(autoRetryLeft - 1));
          location.reload();
          return;
        }
        playTone('err');
        log(`Phiếu đăng ký đang KHÓA. Hãy F5 lúc ${targetTimeStr} rồi bấm chạy lại.`, 'err', true);
        setIslandMode('studio');
        return;
      }

      const plan = getActivePlan();
      const total = plan.steps.length;
      log(`Bắt đầu chạy gói [${plan.label}] (${total} bước)...`, 'step');
      const failedSteps = [];

      for (let i = 0; i < total; i++) {
        checkStopped();
        const step = plan.steps[i];
        const code = step.code || step.primary.code;
        const cname = getCourseName(code, step.name);
        updateLiveBar(
          `${i + 1}/${total}`,
          `${code} · ${cname}`,
          `${step.note || 'Đang kiểm tra chỗ trống & đăng ký an toàn...'}`,
          Math.round(((i + 0.35) / total) * 100),
          'running'
        );
        log(`=== Bước ${i + 1}/${total}: ${code} ${cname} ===`, 'step');
        const res = await executeSingleStep(step);
        updateLiveBar(
          `${i + 1}/${total}`,
          `${code} · ${cname} — ${res.ok ? 'Xong' : 'Chưa vào được'}`,
          res.ok ? `Đã ghi nhận vào Phiếu đăng ký` : `Giữ nguyên trạng thái an toàn`,
          Math.round(((i + 1) / total) * 100),
          res.ok ? 'ok' : 'err'
        );

        if (!res.ok) {
          failedSteps.push(step);
          if (step.criticalGate) {
            playTone('err');
            log(`DỪNG AN TOÀN: Bước mở khóa lịch (${code}) chưa xong → tránh trùng tiết các bước sau.`, 'err', true);
            setIslandMode('studio');
            return;
          }
        }
      }

      // Auto-snipe nhẹ sau 10:00 nếu được bật
      if (failedSteps.length > 0 && autoSnipeEnabled) {
        log(`Auto-snipe: thử lại nhẹ ${failedSteps.length} bước lỗi mỗi 8s (tối đa 15 vòng)...`, 'warn', true);
        let pending = [...failedSteps];
        for (let round = 1; round <= 15 && pending.length > 0; round++) {
          updateLiveBar(`SNIPE ${round}/15`, `Chờ 8s thử lại ${pending.map((s) => s.code || s.primary.code).join(', ')}`, 'Auto-snipe nhẹ (bấm Esc để dừng)', 92, 'running');
          await sleep(8000);
          checkStopped();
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
      log(`Hoàn tất! Phiếu hiện có ${finalRegs.length} môn: ${finalRegs.map((r) => `${r.code}(${r.group})`).join(', ')}`, 'ok');
      playTone(failedSteps.length === 0 ? 'done' : 'warn');
      updateLiveBar('XONG', `Hoàn tất • Hiện có ${finalRegs.length} môn trong Phiếu`, 'Tự mở lại Studio sau 2 giây...', 100, failedSteps.length === 0 ? 'ok' : 'err');
      renderManageTab();
      await sleep(2000);
      if (islandMode === 'live') setIslandMode('studio');
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('Đã dừng khẩn cấp.', 'warn', true);
      else { playTone('err'); log(`Lỗi: ${e.message}`, 'err', true); }
      setIslandMode('studio');
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusUI();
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
      const code = step.code || step.primary.code;
      log(`Chạy riêng bước: ${code} ${getCourseName(code, step.name)}...`, 'step');
      await executeSingleStep(step);
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('Đã dừng.', 'warn');
      else log(`Lỗi: ${e.message}`, 'err', true);
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusUI();
      renderManageTab();
    }
  }

  async function runQuickCustomAction(mode) {
    if (isRunning) return;
    const codeEl = $('mbk-quick-code');
    const grpEl = $('mbk-quick-group');
    const code = norm(codeEl ? codeEl.value : '').toUpperCase();
    const groups = norm(grpEl ? grpEl.value : '').split(/[\s,/;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
    if (!code) { showSonner('Nhập Mã môn trước (vd: IM1031)', 'warn'); return; }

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
        log(`Tra nhanh các nhóm của ${code}...`, 'step');
        const info = await searchAndExpand(code);
        if (!info.found) { log(`Không thấy môn ${code}.`, 'err', true); return; }
        const ccGroups = info.groups.filter((g) => /^CC/i.test(g.group));
        const list = ccGroups.length ? ccGroups : info.groups;
        list.forEach((g) => log(`• ${code} ${g.group}: ${g.dk}/${g.max} (còn ${g.seatsLeft})`, g.seatsLeft > 0 ? 'ok' : 'warn'));
        showSonner(`${code}: tìm thấy ${list.length} nhóm (${list.filter((x) => x.seatsLeft > 0).length} còn chỗ)`, 'ok');
      } else {
        if (!groups.length) { showSonner('Nhập nhóm lớp (vd: CC02)', 'warn'); return; }
        log(`Đăng ký / đổi nhanh ${code} → ${groups.join(' / ')}...`, 'step');
        await safeSwitchCourse(code, groups);
      }
    } catch (e) {
      if (e.message === 'USER_STOPPED') log('Đã dừng.', 'warn');
      else log(`Lỗi: ${e.message}`, 'err', true);
    } finally {
      isRunning = false;
      updateRunningUI(false);
      updateStatusUI();
      renderManageTab();
    }
  }

  // =========================================================================
  // 12. SHADOW DOM DYNAMIC ISLAND + CRON-STYLE STUDIO UI (ZERO AI SLOP)
  // =========================================================================
  const SHADOW_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    .root {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI Variable', 'Segoe UI', Inter, Roboto, sans-serif;
      -webkit-font-smoothing: antialiased;
      font-size: 12.5px;
      line-height: 1.4;
      color: #F4F4F5;
    }
    .mono { font-family: 'Cascadia Mono', 'SF Mono', Consolas, monospace; font-variant-numeric: tabular-nums; }
    .anchor {
      position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%);
      z-index: 2147483647; display: flex; flex-direction: column; align-items: center; gap: 9px;
      pointer-events: none; max-width: calc(100vw - 20px);
    }
    .anchor > * { pointer-events: auto; }

    /* Spring & Tactile Physics */
    .spring {
      transition:
        width 360ms cubic-bezier(0.32, 0.72, 0, 1),
        border-radius 360ms cubic-bezier(0.32, 0.72, 0, 1),
        transform 240ms cubic-bezier(0.32, 0.72, 0, 1),
        background-color 180ms ease,
        border-color 180ms ease,
        box-shadow 220ms ease;
    }
    .tactile {
      transition: transform 110ms cubic-bezier(0.2, 0, 0, 1), background-color 130ms ease, color 130ms ease, border-color 130ms ease, opacity 130ms ease;
      cursor: pointer;
    }
    .tactile:active:not(:disabled) { transform: scale(0.965); }
    button:disabled { opacity: 0.42; cursor: not-allowed !important; }

    /* Mechanical Keycap */
    .kbd {
      display: inline-flex; align-items: center; justify-content: center;
      height: 18px; min-width: 19px; padding: 0 5px; border-radius: 5px;
      font-family: 'Cascadia Mono', Consolas, monospace; font-size: 10px; font-weight: 600;
      border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.68);
      box-shadow: inset 0 -1px 0 rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08);
    }
    .light .kbd {
      border-color: rgba(0,0,0,0.13); background: #F4F4F5; color: #52525B;
      box-shadow: inset 0 -1px 0 rgba(0,0,0,0.08), inset 0 1px 0 #FFF;
    }

    /* Sonner Micro-Toasts */
    .toasts { display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; }
    .mbk-toast {
      background: #141416; color: #F4F4F5; border: 1px solid rgba(255,255,255,0.11);
      box-shadow: 0 1px 2px rgba(0,0,0,0.3), 0 10px 28px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.09);
      border-radius: 999px; padding: 6px 13px; font-size: 12px; display: inline-flex; align-items: center; gap: 8px;
      animation: toastIn 240ms cubic-bezier(0.32, 0.72, 0, 1) forwards;
      transition: opacity 200ms ease, transform 200ms ease;
      max-width: 90vw;
    }
    .light .mbk-toast {
      background: #FFFFFF; color: #111113; border-color: rgba(0,0,0,0.1);
      box-shadow: 0 2px 6px rgba(0,0,0,0.06), 0 12px 28px rgba(0,0,0,0.1);
    }
    .mbk-toast.out { opacity: 0; transform: translateY(-6px) scale(0.96); }
    .mbk-tdot { width: 7px; height: 7px; border-radius: 50%; flex: none; }
    @keyframes toastIn { from { opacity: 0; transform: translateY(10px) scale(0.95); } to { opacity: 1; transform: translateY(0) scale(1); } }

    /* Core Island Surface — True Neutral Obsidian #111113 & Ceramic #FFFFFF */
    .island {
      position: relative;
      background: rgba(17, 17, 19, 0.95);
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      color: #F4F4F5;
      border: 1px solid rgba(255,255,255,0.11);
      box-shadow:
        0 1px 1px rgba(0,0,0,0.3),
        0 10px 28px rgba(0,0,0,0.3),
        0 26px 60px rgba(0,0,0,0.36),
        inset 0 1px 0 rgba(255,255,255,0.12);
      overflow: hidden;
    }
    .light .island {
      background: rgba(255, 255, 255, 0.95);
      color: #111113;
      border-color: rgba(0,0,0,0.11);
      box-shadow:
        0 1px 2px rgba(0,0,0,0.06),
        0 12px 30px rgba(0,0,0,0.11),
        0 26px 60px rgba(0,0,0,0.14),
        inset 0 1px 0 #FFFFFF;
    }

    .island.mode-pill { width: 368px; border-radius: 999px; cursor: pointer; }
    .island.mode-pill:hover { border-color: rgba(255,255,255,0.22); transform: translateY(-2px); }
    .light .island.mode-pill:hover { border-color: rgba(0,0,0,0.22); }
    .island.mode-live { width: 510px; max-width: calc(100vw - 24px); border-radius: 18px; }
    .island.mode-studio { width: min(800px, calc(100vw - 24px)); border-radius: 15px; max-height: calc(100vh - 38px); display: flex; flex-direction: column; }

    /* Breathing Telemetry Dot */
    .pdot { width: 7px; height: 7px; border-radius: 50%; position: relative; flex: none; display: inline-block; }
    .pdot::after {
      content: ''; position: absolute; inset: -3px; border-radius: 50%;
      border: 1.5px solid currentColor; opacity: 0;
      animation: ringPulse 2.2s cubic-bezier(0.2, 0.8, 0.2, 1) infinite;
    }
    @keyframes ringPulse { 0% { transform: scale(0.75); opacity: 0.55; } 100% { transform: scale(1.9); opacity: 0; } }

    .beam-track { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: rgba(255,255,255,0.06); }
    .light .beam-track { background: rgba(0,0,0,0.06); }
    .beam-fill { height: 100%; background: #FAFAFA; transition: width 360ms cubic-bezier(0.32, 0.72, 0, 1); }
    .light .beam-fill { background: #111113; }

    .hl-b { border-bottom: 1px solid rgba(255,255,255,0.08); }
    .hl-t { border-top: 1px solid rgba(255,255,255,0.08); }
    .hl-r { border-right: 1px solid rgba(255,255,255,0.08); }
    .light .hl-b { border-bottom-color: rgba(0,0,0,0.08); }
    .light .hl-t { border-top-color: rgba(0,0,0,0.08); }
    .light .hl-r { border-right-color: rgba(0,0,0,0.08); }
    .muted { color: #8E8E93; }
    .light .muted { color: #71717A; }

    /* Header & Segmented Controls */
    .hdr { padding: 9px 13px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .hdr-left, .hdr-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .status-chip {
      font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 999px;
      background: rgba(255,255,255,0.07); color: #D4D4D8; white-space: nowrap;
    }
    .light .status-chip { background: #F1F1F3; color: #3F3F46; }
    .status-chip.open { background: rgba(34,197,94,0.16); color: #4ADE80; }
    .light .status-chip.open { background: #DCFCE7; color: #15803D; }
    .status-chip.lock { background: rgba(245,158,11,0.16); color: #FBBF24; }
    .light .status-chip.lock { background: #FEF3C7; color: #B45309; }
    .status-chip.expired { background: rgba(239,68,68,0.24); color: #FCA5A5; }

    .seg {
      display: inline-flex; padding: 2px; border-radius: 7px;
      background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.06);
      max-width: 100%; overflow-x: auto;
    }
    .light .seg { background: #F1F1F3; border-color: rgba(0,0,0,0.06); }
    .seg-btn {
      padding: 4px 8px; font-size: 11.2px; font-weight: 600; border-radius: 5px;
      border: none; background: transparent; color: #8E8E93; cursor: pointer; white-space: nowrap;
    }
    .seg-btn.active { background: #27272A; color: #FAFAFA; box-shadow: 0 1px 2px rgba(0,0,0,0.3); }
    .light .seg-btn.active { background: #FFFFFF; color: #111113; box-shadow: 0 1px 2px rgba(0,0,0,0.08); }

    .icon-btn {
      background: rgba(255,255,255,0.06); color: #D4D4D8; border: 1px solid rgba(255,255,255,0.09);
      border-radius: 7px; width: 27px; height: 27px; display: inline-flex; align-items: center; justify-content: center;
    }
    .icon-btn:hover { background: rgba(255,255,255,0.12); color: #FFF; }
    .light .icon-btn { background: #F4F4F5; color: #3F3F46; border-color: rgba(0,0,0,0.09); }
    .light .icon-btn:hover { background: #E4E4E7; color: #111; }

    /* Dual-Pane Studio Body */
    .studio-grid { display: grid; grid-template-columns: 1fr 296px; overflow-y: auto; }
    @media (max-width: 740px) {
      .studio-grid { grid-template-columns: 1fr; }
      .studio-grid > .hl-r { border-right: none; border-bottom: 1px solid rgba(255,255,255,0.08); }
      .light .studio-grid > .hl-r { border-bottom-color: rgba(0,0,0,0.08); }
    }
    .left-pane { padding: 10px 11px 11px; display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
    .right-pane { padding: 10px 12px 11px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }

    /* Sub-tabs inside left pane */
    .subtabs { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; gap: 8px; }
    .subtab-links { display: flex; gap: 14px; }
    .subtab {
      background: none; border: none; padding: 3px 0; font-size: 11.5px; font-weight: 600;
      color: #8E8E93; border-bottom: 1.5px solid transparent; cursor: pointer;
    }
    .subtab.active { color: #FAFAFA; border-bottom-color: #FAFAFA; }
    .light .subtab.active { color: #111113; border-bottom-color: #111113; }

    /* Step Rows (Clean, Zero Card-in-Card) */
    .steps-list { display: flex; flex-direction: column; gap: 2px; }
    .step-row {
      padding: 7px 8px; border-radius: 8px;
      transition: background-color 130ms ease;
    }
    .step-row:hover { background: rgba(255,255,255,0.055); }
    .light .step-row:hover { background: rgba(0,0,0,0.04); }
    .step-row.running { background: rgba(56,189,248,0.09); }
    .step-row.error { background: rgba(239,68,68,0.08); }
    .step-main { display: grid; grid-template-columns: 20px 1fr auto auto; align-items: center; gap: 9px; }
    .step-name-line { display: flex; align-items: baseline; gap: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .step-code { font-weight: 700; font-size: 12.2px; flex: none; }
    .step-cname { font-size: 11.8px; opacity: 0.88; overflow: hidden; text-overflow: ellipsis; }
    .step-sub { font-size: 10.8px; margin-top: 1.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .step-cap { text-align: right; flex: none; }
    .step-meter { width: 38px; height: 2.5px; background: rgba(128,128,128,0.22); border-radius: 2px; margin-top: 3px; margin-left: auto; overflow: hidden; }
    .step-meter-fill { height: 100%; border-radius: 2px; }
    .step-acts { display: flex; gap: 3px; opacity: 0.38; transition: opacity 120ms ease; }
    .step-row:hover .step-acts { opacity: 1; }
    .mini-btn {
      background: rgba(255,255,255,0.08); color: #E4E4E7; border: none; border-radius: 5px;
      width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center;
    }
    .mini-btn:hover:not(:disabled) { background: rgba(255,255,255,0.18); }
    .light .mini-btn { background: #E4E4E7; color: #27272A; }
    .light .mini-btn:hover:not(:disabled) { background: #D4D4D8; }

    /* Inline Inputs */
    .inp {
      background: rgba(255,255,255,0.06); color: #FAFAFA; border: 1px solid rgba(255,255,255,0.13);
      border-radius: 6px; padding: 5px 8px; font-size: 11.8px; outline: none; font-family: inherit;
    }
    .inp:focus { border-color: rgba(255,255,255,0.38); }
    .light .inp { background: #FAFAFA; color: #111113; border-color: rgba(0,0,0,0.14); }
    .light .inp:focus { border-color: #111113; }

    /* Action Buttons */
    .footer-bar { margin-top: 10px; padding-top: 9px; display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: nowrap; }
    .cta-primary {
      background: #FAFAFA; color: #09090B; border: 1px solid #FAFAFA;
      border-radius: 8px; padding: 6px 11px; font-size: 11.8px; font-weight: 700;
      display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
    }
    .cta-primary:hover:not(:disabled) { background: #E4E4E7; }
    .light .cta-primary { background: #111113; color: #FAFAFA; border-color: #111113; }
    .light .cta-primary:hover:not(:disabled) { background: #27272A; }

    .cta-ghost {
      background: rgba(255,255,255,0.06); color: #E4E4E7; border: 1px solid rgba(255,255,255,0.1);
      border-radius: 8px; padding: 6px 8px; font-size: 11.2px; font-weight: 600;
      display: inline-flex; align-items: center; gap: 5px; white-space: nowrap;
    }
    .cta-ghost:hover:not(:disabled) { background: rgba(255,255,255,0.12); }
    .cta-ghost.active { background: rgba(245,158,11,0.18); border-color: rgba(245,158,11,0.5); color: #FBBF24; }
    .light .cta-ghost { background: #F4F4F5; color: #27272A; border-color: rgba(0,0,0,0.1); }
    .light .cta-ghost:hover:not(:disabled) { background: #E4E4E7; }
    .light .cta-ghost.active { background: #FEF3C7; border-color: #F59E0B; color: #B45309; }

    .cta-danger {
      background: #DC2626; color: #FFF; border: 1px solid #EF4444;
      border-radius: 8px; padding: 6px 11px; font-size: 11.8px; font-weight: 700;
      display: inline-flex; align-items: center; gap: 6px;
    }

    /* Cron / Amie Weekly Timetable Grid */
    .tt-days { display: grid; grid-template-columns: 24px repeat(5, 1fr); text-align: center; font-size: 10px; font-weight: 700; }
    .tt-wrap { position: relative; display: grid; grid-template-columns: 24px repeat(5, 1fr); height: 242px; user-select: none; }
    .tt-col { position: relative; border-left: 1px solid rgba(255,255,255,0.055); }
    .light .tt-col { border-left-color: rgba(0,0,0,0.06); }
    .tt-hline { position: absolute; left: 24px; right: 0; height: 1px; background: rgba(255,255,255,0.045); pointer-events: none; }
    .light .tt-hline { background: rgba(0,0,0,0.045); }
    .tt-blk {
      position: absolute; left: 3px; right: 3px; border-radius: 5px; padding: 3px 4px;
      font-size: 9.5px; line-height: 1.2; overflow: hidden;
      border-left: 2.5px solid var(--ac); background: var(--bgd); color: var(--fgd);
      transition: opacity 180ms ease, transform 180ms cubic-bezier(0.32, 0.72, 0, 1), box-shadow 180ms ease;
    }
    .light .tt-blk { background: var(--bgl); color: var(--fgl); }
    .tt-blk.dashed { border-top: 1px dashed rgba(255,255,255,0.15); border-right: 1px dashed rgba(255,255,255,0.15); border-bottom: 1px dashed rgba(255,255,255,0.15); }
    .light .tt-blk.dashed { border-top-color: rgba(0,0,0,0.14); border-right-color: rgba(0,0,0,0.14); border-bottom-color: rgba(0,0,0,0.14); }
    .tt-blk.dimmed { opacity: 0.22; }
    .tt-blk.lit { opacity: 1; transform: scale(1.03); z-index: 5; box-shadow: 0 4px 16px rgba(0,0,0,0.35), 0 0 0 1px var(--ac); }
    .light .tt-blk.lit { box-shadow: 0 4px 14px rgba(0,0,0,0.12), 0 0 0 1px var(--ac); }

    /* Bottom Single-Line Ticker & Collapsible Log */
    .ticker {
      padding: 6px 13px; font-size: 11px; display: flex; align-items: center; justify-content: space-between; gap: 10px;
      background: rgba(0,0,0,0.22);
    }
    .light .ticker { background: #FAFAFA; }
    .ticker-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }
    .log-drawer {
      display: none; padding: 8px 13px 10px; background: rgba(0,0,0,0.35); max-height: 150px; overflow-y: auto;
    }
    .light .log-drawer { background: #F4F4F5; }
    .log-drawer.open { display: block; }
    .mbk-log-line { font-size: 11px; line-height: 1.45; margin: 1.5px 0; word-break: break-word; }

    /* Manage & Settings Sections */
    .sec-box { padding: 8px 9px; border-radius: 8px; background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.07); margin-bottom: 7px; }
    .light .sec-box { background: #FAFAFA; border-color: rgba(0,0,0,0.08); }
    .reg-chip {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 4px 7px; border-radius: 6px; background: rgba(255,255,255,0.04); font-size: 11.2px;
    }
    .light .reg-chip { background: #FFFFFF; border: 1px solid rgba(0,0,0,0.07); }
    .chk-row { display: flex; align-items: center; gap: 8px; font-size: 11.8px; cursor: pointer; margin: 6px 0; }
  `;

  // Crisp inline 1.5px Lucide SVGs (zero emojis)
  const SVG = {
    sync: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>',
    sunMoon: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
    volOn: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
    volOff: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    chevDown: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="6 9 12 15 18 9"/></svg>',
    search: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
    eye: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>',
    clock: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>',
    edit: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    play: '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22C55E" stroke-width="2.4"><polyline points="20 6 9 17 4 12"/></svg>',
    share: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  };

  function setIslandMode(next) {
    islandMode = next;
    const island = $('mbk-island');
    if (!island) return;
    island.classList.remove('mode-pill', 'mode-studio', 'mode-live');
    island.classList.add(`mode-${next}`);
    const vPill = $('mbk-view-pill');
    const vLive = $('mbk-view-live');
    const vStudio = $('mbk-view-studio');
    if (vPill) vPill.style.display = next === 'pill' ? 'flex' : 'none';
    if (vLive) vLive.style.display = next === 'live' ? 'flex' : 'none';
    if (vStudio) vStudio.style.display = next === 'studio' ? 'flex' : 'none';
  }

  function renderPlanPills() {
    const wrap = $('mbk-plan-seg');
    if (!wrap) return;
    const plans = Object.values(getAllPlans());
    wrap.innerHTML = plans.map((p) => `
      <button class="seg-btn ${p.id === currentPlanId ? 'active' : ''}" data-plan-id="${escapeHtml(p.id)}">${escapeHtml(p.shortLabel || p.label)}</button>
    `).join('');
    wrap.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.onclick = () => {
        if (isRunning) return;
        currentPlanId = btn.getAttribute('data-plan-id');
        storeSet(K_PLAN, currentPlanId);
        stepStates = {};
        editingStepId = null;
        renderPlanPills();
        renderSteps();
        renderTimetable();
        updatePrimaryCTA();
        const plan = getActivePlan();
        const pillPlan = $('mbk-pill-plan');
        if (pillPlan) pillPlan.textContent = plan.shortLabel || plan.label;
        log(`Đổi kế hoạch sang: ${plan.label}`, 'info');
      };
    });
  }

  function renderSteps() {
    const wrap = $('mbk-steps-list');
    if (!wrap) return;
    const plan = getActivePlan();

    wrap.innerHTML = plan.steps.map((s, idx) => {
      let st = stepStates[s.id] || { status: 'idle', seatText: '' };
      const mainCode = s.code || s.primary.code;
      const cname = getCourseName(mainCode, s.name || (s.primary && s.primary.name));

      if (st.status === 'idle' && isOnEditPage()) {
        if (s.type === 'switch' || s.type === 'add') {
          const cur = findRegistered(s.code);
          if (cur && s.targets.includes(cur.group)) st = { status: 'done', seatText: `Đã đúng ${cur.group}` };
        } else if (s.type === 'add_with_fallback') {
          const rp = findRegistered(s.primary.code);
          const rf = findRegistered(s.fallback.code);
          if (rp) st = { status: 'done', seatText: `Đã có ${rp.group}` };
          else if (rf) st = { status: 'backup', seatText: `Dự phòng ${rf.code} ${rf.group}` };
        }
      }

      let actionText = '';
      let editDefaultVal = '';
      let editPh = '';
      if (s.type === 'add_with_fallback') {
        actionText = `+ ${s.primary.target} · fb ${s.fallback.code} ${getCourseShort(s.fallback.code)} ${s.fallback.target}`;
        editDefaultVal = `${s.primary.target}, ${s.fallback.target}`;
        editPh = 'Nhóm chính, Nhóm backup';
      } else if (s.type === 'switch_sp') {
        actionText = `→ ${s.ifPrimary} · ${s.ifFallback} nếu dùng IM3001`;
        editDefaultVal = `${s.ifPrimary}, ${s.ifFallback}`;
        editPh = 'Nếu IM1031, Nếu IM3001';
      } else {
        actionText = `${s.type === 'add' ? '+' : '→'} ${s.targets.join(' / ')}`;
        editDefaultVal = s.targets.join(', ');
        editPh = 'CC02_CC03, CC02_CC04 (trống = mặc định)';
      }

      const iconHtml = st.status === 'done'
        ? SVG.check
        : st.status === 'running'
          ? '<span class="pdot" style="background:#38BDF8;color:#38BDF8;"></span>'
          : st.status === 'error'
            ? '<span class="mono" style="color:#EF4444;font-weight:700;font-size:11px;">!</span>'
            : `<span class="mono muted" style="font-size:10.8px;font-weight:700;">0${idx + 1}</span>`;

      const hasCap = typeof st.dk === 'number' && typeof st.max === 'number' && st.max > 0;
      const pct = hasCap ? Math.min(100, Math.round((st.dk / st.max) * 100)) : (st.status === 'done' ? 100 : 0);
      const isHot = hasCap && st.left <= 5 && st.left > 0;
      const isFull = hasCap && st.left <= 0;
      const capColor = st.status === 'done' ? '#22C55E' : isFull || st.status === 'error' ? '#EF4444' : isHot || st.status === 'backup' ? '#F59E0B' : 'inherit';
      const rightTop = hasCap ? `${st.dk}/${st.max}` : (st.status === 'done' ? 'Xong' : st.status === 'backup' ? 'Backup' : st.status === 'error' ? 'Lỗi' : '—');
      const subDisplay = st.seatText && !hasCap ? `${actionText} · ${st.seatText}` : actionText;

      const isEditing = editingStepId === s.id;
      const editRow = isEditing ? `
        <div style="display:flex;gap:5px;margin-top:6px;padding-left:29px;">
          <input class="inp mbk-edit-inp" data-step-id="${s.id}" value="${escapeHtml(editDefaultVal)}" placeholder="${escapeHtml(editPh)}" style="flex:1;" />
          <button class="cta-primary tactile mbk-edit-save" data-step-id="${s.id}" style="padding:4px 9px;font-size:11px;">Lưu</button>
          <button class="cta-ghost tactile mbk-edit-cancel" data-step-id="${s.id}" style="padding:4px 8px;font-size:11px;">Hủy</button>
        </div>
      ` : '';

      return `
        <div class="step-row ${st.status}" data-code="${escapeHtml(mainCode)}">
          <div class="step-main">
            <div style="display:flex;align-items:center;justify-content:center;">${iconHtml}</div>
            <div style="min-width:0;">
              <div class="step-name-line">
                <span class="mono step-code">${escapeHtml(mainCode)}</span>
                <span class="step-cname">${escapeHtml(cname)}</span>
              </div>
              <div class="mono muted step-sub">${escapeHtml(subDisplay)}</div>
            </div>
            <div class="step-cap">
              <div class="mono" style="font-size:11.2px;font-weight:700;color:${capColor};">${escapeHtml(rightTop)}</div>
              ${hasCap ? `<div class="step-meter"><div class="step-meter-fill" style="width:${pct}%;background:${capColor === 'inherit' ? 'currentColor' : capColor};opacity:${capColor === 'inherit' ? '0.5' : '1'};"></div></div>` : ''}
            </div>
            <div class="step-acts">
              <button class="mini-btn tactile mbk-step-edit" data-step-id="${s.id}" title="Sửa nhóm mục tiêu" ${isRunning ? 'disabled' : ''}>${SVG.edit}</button>
              <button class="mini-btn tactile mbk-step-run" data-step-id="${s.id}" title="Chạy riêng bước này" ${isRunning ? 'disabled' : ''}>${SVG.play}</button>
            </div>
          </div>
          ${editRow}
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('.step-row').forEach((row) => {
      const code = row.getAttribute('data-code');
      row.addEventListener('mouseenter', () => { hoveredCode = code; updateTimetableHighlight(); });
      row.addEventListener('mouseleave', () => { hoveredCode = null; updateTimetableHighlight(); });
    });
    wrap.querySelectorAll('.mbk-step-run').forEach((btn) => {
      btn.onclick = (e) => { e.stopPropagation(); runOneStepManual(btn.getAttribute('data-step-id')); };
    });
    wrap.querySelectorAll('.mbk-step-edit').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const sid = btn.getAttribute('data-step-id');
        editingStepId = editingStepId === sid ? null : sid;
        renderSteps();
        const inp = shadow.querySelector(`.mbk-edit-inp[data-step-id="${sid}"]`);
        if (inp) { inp.focus(); inp.select(); }
      };
    });
    wrap.querySelectorAll('.mbk-edit-cancel').forEach((btn) => {
      btn.onclick = () => { editingStepId = null; renderSteps(); };
    });
    wrap.querySelectorAll('.mbk-edit-save').forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.getAttribute('data-step-id');
        const inp = shadow.querySelector(`.mbk-edit-inp[data-step-id="${sid}"]`);
        applyStepTargetEdit(sid, inp ? inp.value : '');
      };
    });
    wrap.querySelectorAll('.mbk-edit-inp').forEach((inp) => {
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') applyStepTargetEdit(inp.getAttribute('data-step-id'), inp.value);
        else if (e.key === 'Escape') { e.stopPropagation(); editingStepId = null; renderSteps(); }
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
    renderSteps();
    log(`Đã cập nhật mục tiêu bước ${step.code || step.primary.code}.`, 'ok', true);
  }

  function renderTimetable() {
    const grid = $('mbk-tt-grid');
    if (!grid) return;
    const plan = getActivePlan();
    const blocks = diffMode === 'before' ? BEFORE_BLOCKS : (plan.blocks || []);
    const totalPeriods = 11; // Tiết 2 -> 12
    const rowH = 242 / totalPeriods;

    let html = '<div style="position:relative;">';
    for (let p = 2; p <= 12; p++) {
      html += `<div class="mono muted" style="position:absolute;top:${(p - 2) * rowH + 2}px;right:5px;font-size:9px;">${p}</div>`;
    }
    html += '</div>';

    for (let d = 0; d < 5; d++) {
      const dayBlocks = blocks.filter((b) => b.day === d);
      html += `<div class="tt-col">`;
      if (dayBlocks.length === 0 && blocks.length > 0) {
        html += `<div class="mono" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:9.5px;color:#22C55E;opacity:0.75;">Nghỉ</div>`;
      }
      dayBlocks.forEach((b) => {
        const c = getCourseColor(b.code);
        const top = (b.start - 2) * rowH + 2;
        const height = (b.end - b.start + 1) * rowH - 4;
        html += `
          <div class="tt-blk ${b.dashed ? 'dashed' : ''}" data-code="${escapeHtml(b.code)}"
            title="${escapeHtml(b.code)} — ${escapeHtml(getCourseName(b.code))} (Tiết ${b.start}–${b.end}, ${escapeHtml(b.tag)})"
            style="top:${top}px;height:${height}px;--ac:${c.accent};--bgd:${c.bgDark};--fgd:${c.fgDark};--bgl:${c.bgLight};--fgl:${c.fgLight};">
            <div class="mono" style="font-weight:700;font-size:9px;line-height:1.12;">${escapeHtml(b.code)}</div>
            <div style="font-size:8.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px;">${escapeHtml(getCourseShort(b.code))}</div>
            ${height > 52 ? `<div style="font-size:8px;opacity:0.75;margin-top:1px;">${escapeHtml(b.tag)}</div>` : ''}
          </div>
        `;
      });
      html += '</div>';
    }

    for (let p = 2; p <= 12; p++) {
      html += `<div class="tt-hline" style="top:${(p - 2) * rowH}px;"></div>`;
    }
    if (blocks.length === 0) {
      html += `<div class="muted" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px;text-align:center;padding:12px;">Gói tùy chỉnh chưa gắn dữ liệu lưới TKB.</div>`;
    }
    grid.innerHTML = html;
    updateTimetableHighlight();
  }

  function updateTimetableHighlight() {
    $$('.tt-blk').forEach((el) => {
      const code = el.getAttribute('data-code');
      el.classList.toggle('lit', !!hoveredCode && code === hoveredCode);
      el.classList.toggle('dimmed', !!hoveredCode && code !== hoveredCode);
    });
    const sumEl = $('mbk-tt-summary');
    if (!sumEl) return;
    const plan = getActivePlan();
    if (hoveredCode) {
      sumEl.textContent = `${hoveredCode} · ${getCourseName(hoveredCode)}`;
    } else {
      sumEl.textContent = diffMode === 'before' ? 'Hiện tại: 14 TC • 5 ngày' : (plan.summary || plan.label);
    }
  }

  function renderManageTab() {
    const regBox = $('mbk-reg-audit');
    if (regBox) {
      if (!isOnEditPage()) {
        regBox.innerHTML = '<div class="muted" style="font-size:11.2px;">Chưa vào trang ĐK/HC — bấm "Vào HK262_D2" để đọc phiếu.</div>';
      } else {
        const st = getPortalLockState();
        if (!st.regs.length) {
          regBox.innerHTML = '<div class="muted" style="font-size:11.2px;">Chưa thấy môn nào trong Phiếu đăng ký.</div>';
        } else {
          regBox.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:11.2px;">
              <span>Phiếu hiện tại: <strong>${st.regs.length} môn</strong></span>
              <span class="mono" style="color:${st.unlocked ? '#22C55E' : '#F59E0B'};font-weight:700;">${st.unlocked ? 'ĐÃ MỞ' : 'ĐANG KHÓA'}</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
              ${st.regs.map((r) => `
                <div class="reg-chip">
                  <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                    <strong class="mono">${escapeHtml(r.code)}</strong>
                    <span class="muted" style="font-size:10.5px;"> ${escapeHtml(getCourseShort(r.code))}</span>
                  </span>
                  <span class="mono" style="font-size:10.5px;font-weight:700;flex:none;">${escapeHtml(r.group)}</span>
                </div>
              `).join('')}
            </div>
          `;
        }
      }
    }
  }

  function updatePrimaryCTA() {
    const btn = $('mbk-btn-primary');
    const lbl = $('mbk-primary-lbl');
    if (!btn || !lbl) return;
    if (!isOnEditPage()) {
      lbl.textContent = 'Vào HK262_D2';
    } else {
      const plan = getActivePlan();
      lbl.textContent = `Chạy đăng ký (${plan.steps.length})`;
    }
  }

  function updateStatusUI() {
    const chip = $('mbk-status-chip');
    const dot = $('mbk-hdr-dot');
    const pillDot = $('mbk-pill-dot');
    const syncEl = $('mbk-srv-meta');

    if (syncEl) {
      syncEl.textContent = serverSynced
        ? `Srv ${serverOffsetMs >= 0 ? '+' : ''}${(serverOffsetMs / 1000).toFixed(1)}s`
        : 'Giờ máy';
    }

    let text = 'Chưa vào ĐK/HC';
    let cls = 'status-chip';
    let dotColor = '#94A3B8';

    if (sessionExpiredAlert) {
      text = 'Hết phiên SSO!';
      cls = 'status-chip expired';
      dotColor = '#EF4444';
    } else if (isRunning) {
      text = isWatching ? 'Đang theo dõi…' : 'Đang thực thi…';
      cls = 'status-chip';
      dotColor = '#38BDF8';
    } else if (isOnEditPage()) {
      const st = getPortalLockState();
      if (st.unlocked) {
        text = `Đã mở • ${st.regs.length} môn`;
        cls = 'status-chip open';
        dotColor = '#22C55E';
      } else {
        text = `Đang khóa • ${st.regs.length} môn`;
        cls = 'status-chip lock';
        dotColor = '#F59E0B';
      }
    }

    if (chip) { chip.textContent = text; chip.className = cls; }
    if (dot) { dot.style.background = dotColor; dot.style.color = dotColor; }
    if (pillDot) { pillDot.style.background = dotColor; pillDot.style.color = dotColor; }
    updatePrimaryCTA();
  }

  function updateRunningUI(running) {
    ['mbk-btn-dry', 'mbk-btn-primary', 'mbk-quick-check', 'mbk-quick-go'].forEach((id) => {
      const el = $(id);
      if (el) el.disabled = running;
    });
    renderSteps();
    updateStatusUI();
  }

  function switchStudioTab(tab) {
    studioTab = tab;
    $$('.subtab').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === tab));
    ['plan', 'manage', 'settings'].forEach((t) => {
      const pane = $(`mbk-tab-${t}`);
      if (pane) pane.style.display = t === tab ? 'block' : 'none';
    });
    if (tab === 'manage') renderManageTab();
  }

  function parseTargetDate(nowDate) {
    const [hh, mm, ss] = targetTimeStr.split(':').map((n) => parseInt(n, 10));
    const target = new Date(nowDate);
    target.setHours(hh || 10, mm || 0, ss || 1, 0);
    return target;
  }

  function mountUI() {
    if (document.getElementById('mybk-helper-host') || !document.body) return;

    const host = document.createElement('div');
    host.id = 'mybk-helper-host';
    document.body.appendChild(host);
    shadow = host.attachShadow({ mode: 'open' });

    const plan = getActivePlan();
    shadow.innerHTML = `
      <style>${SHADOW_CSS}</style>
      <div id="mbk-root" class="root ${lightTheme ? 'light' : ''}">
        <div class="anchor">
          <div id="mbk-toasts" class="toasts"></div>

          <div id="mbk-island" class="island spring mode-studio">
            <!-- STATE 1: COMPACT DYNAMIC ISLAND PILL -->
            <div id="mbk-view-pill" style="display:none;padding:8px 11px 8px 14px;align-items:center;justify-content:space-between;gap:12px;">
              <div style="display:flex;align-items:center;gap:9px;">
                <span id="mbk-pill-dot" class="pdot" style="background:#22C55E;color:#22C55E;"></span>
                <span id="mbk-pill-clock" class="mono" style="font-weight:700;font-size:12.8px;">--:--:--</span>
                <span id="mbk-pill-cd" class="mono" style="font-size:11.2px;color:#F59E0B;font-weight:600;"></span>
              </div>
              <div style="display:flex;align-items:center;gap:7px;">
                <span id="mbk-pill-plan" class="muted" style="font-size:11.2px;font-weight:600;">${escapeHtml(plan.shortLabel || plan.label)}</span>
                <span class="kbd">Ctrl K</span>
              </div>
            </div>

            <!-- STATE 2: LIVE ACTIVITY FLIGHT DECK -->
            <div id="mbk-view-live" style="display:none;padding:10px 14px 12px;align-items:center;justify-content:space-between;gap:12px;">
              <div style="display:flex;align-items:center;gap:11px;min-width:0;">
                <span id="mbk-live-dot" class="pdot" style="background:#38BDF8;color:#38BDF8;"></span>
                <div style="min-width:0;">
                  <div style="display:flex;align-items:center;gap:7px;">
                    <span id="mbk-live-tag" class="mono" style="font-size:10.5px;font-weight:700;opacity:0.65;">1/5</span>
                    <span id="mbk-live-title" style="font-size:12.8px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Đang chuẩn bị...</span>
                  </div>
                  <div id="mbk-live-sub" class="muted mono" style="font-size:10.8px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Kiểm tra chỗ trống → Đăng ký an toàn</div>
                </div>
              </div>
              <button id="mbk-btn-abort" class="cta-danger tactile" style="flex:none;">
                <span>Dừng</span><span class="kbd" style="border-color:rgba(255,255,255,0.3);color:#FFF;">Esc</span>
              </button>
              <div class="beam-track"><div id="mbk-live-beam" class="beam-fill" style="width:10%;"></div></div>
            </div>

            <!-- STATE 3: EXPANDED DUAL-PANE STUDIO -->
            <div id="mbk-view-studio" style="display:flex;flex-direction:column;min-height:0;">
              <!-- Header -->
              <div class="hdr hl-b">
                <div class="hdr-left">
                  <span id="mbk-hdr-dot" class="pdot" style="background:#94A3B8;color:#94A3B8;"></span>
                  <span style="font-weight:700;font-size:13px;letter-spacing:-0.01em;">myBK Pro</span>
                  <span id="mbk-status-chip" class="status-chip">...</span>
                  <span id="mbk-srv-meta" class="mono muted" style="font-size:10.8px;"></span>
                  <span class="muted" style="opacity:0.35;">|</span>
                  <span id="mbk-studio-clock" class="mono" style="font-size:12px;font-weight:700;">--:--:--</span>
                  <span id="mbk-studio-cd" class="mono" style="font-size:11px;color:#F59E0B;font-weight:600;"></span>
                </div>
                <div class="hdr-right">
                  <button id="mbk-btn-sync" class="icon-btn tactile" title="Đồng bộ lại giờ server myBK">${SVG.sync}</button>
                  <button id="mbk-btn-theme" class="icon-btn tactile" title="Đổi Obsidian Dark / Ceramic Light">${SVG.sunMoon}</button>
                  <button id="mbk-btn-sound" class="icon-btn tactile" title="Bật / Tắt âm thanh">${soundEnabled ? SVG.volOn : SVG.volOff}</button>
                  <button id="mbk-btn-collapse" class="icon-btn tactile" title="Thu gọn thành Island (Esc / Ctrl+K)">${SVG.chevDown}</button>
                </div>
              </div>

              <!-- Plan Switcher Strip -->
              <div class="hl-b" style="padding:7px 13px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div id="mbk-plan-seg" class="seg"></div>
                <button id="mbk-btn-json-toggle" class="muted tactile" style="background:none;border:none;font-size:11px;font-weight:600;display:inline-flex;align-items:center;gap:4px;">
                  ${SVG.share}<span>Share / Nhập JSON</span>
                </button>
              </div>

              <!-- Collapsible JSON Share / Import Strip -->
              <div id="mbk-json-strip" class="hl-b" style="display:none;padding:8px 13px;">
                <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">
                  <input id="mbk-json-io" class="inp mono" style="flex:1;font-size:11px;" placeholder="Dán chuỗi JSON gói lịch của bạn bè vào đây rồi bấm Nhập..." />
                  <button id="mbk-json-copy" class="cta-ghost tactile" style="padding:5px 8px;">Copy gói hiện tại</button>
                  <button id="mbk-json-import" class="cta-primary tactile" style="padding:5px 9px;">Nhập gói</button>
                </div>
                <div class="muted" style="font-size:10.5px;">Mẹo: Gửi chuỗi JSON này cho bạn bè để import nhanh đúng trình tự môn/nhóm lớp.</div>
              </div>

              <!-- Main Dual Pane -->
              <div class="studio-grid">
                <!-- Left Pane -->
                <div class="left-pane hl-r">
                  <div>
                    <div class="subtabs">
                      <div class="subtab-links">
                        <button class="subtab active" data-tab="plan">Kế hoạch</button>
                        <button class="subtab" data-tab="manage">Phiếu &amp; Tạo mới</button>
                        <button class="subtab" data-tab="settings">Hẹn giờ &amp; Cài đặt</button>
                      </div>
                    </div>

                    <!-- Tab 1: Sequence -->
                    <div id="mbk-tab-plan">
                      <div id="mbk-steps-list" class="steps-list"></div>
                    </div>

                    <!-- Tab 2: Audit + Quick Action + Custom Plan Builder -->
                    <div id="mbk-tab-manage" style="display:none;">
                      <div id="mbk-reg-audit" class="sec-box"></div>
                      <div class="sec-box">
                        <div style="font-weight:700;font-size:11.5px;margin-bottom:6px;">Tra cứu / Đổi nhanh 1 môn bất kỳ</div>
                        <div style="display:flex;gap:6px;margin-bottom:6px;">
                          <input id="mbk-quick-code" class="inp mono" placeholder="Mã môn (vd: IM1031)" style="width:42%;" />
                          <input id="mbk-quick-group" class="inp mono" placeholder="Nhóm (vd: CC02, CC01)" style="flex:1;" />
                        </div>
                        <div style="display:flex;gap:6px;">
                          <button id="mbk-quick-check" class="cta-ghost tactile" style="flex:1;justify-content:center;">Xem lớp mở</button>
                          <button id="mbk-quick-go" class="cta-primary tactile" style="flex:1;justify-content:center;">ĐK / Đổi an toàn</button>
                        </div>
                      </div>
                      <div class="sec-box" style="margin-bottom:0;">
                        <div style="font-weight:700;font-size:11.5px;margin-bottom:5px;">Tạo gói lịch riêng (cho bạn bè)</div>
                        <input id="mbk-newplan-name" class="inp" placeholder="Tên gói (vd: Lịch 16TC của tôi)" style="width:100%;margin-bottom:5px;" />
                        <textarea id="mbk-newplan-lines" class="inp mono" rows="3" style="width:100%;resize:vertical;font-size:11px;" placeholder="Mỗi dòng 1 bước: MÃ_MÔN NHÓM1,NHÓM2&#10;vd: CO2003 CC01&#10;MT2013 CC02,CC03"></textarea>
                        <div style="display:flex;gap:6px;margin-top:5px;">
                          <button id="mbk-newplan-save" class="cta-primary tactile" style="flex:1;justify-content:center;">Lưu &amp; chọn gói mới</button>
                        </div>
                      </div>
                    </div>

                    <!-- Tab 3: Settings -->
                    <div id="mbk-tab-settings" style="display:none;">
                      <div class="sec-box">
                        <div style="font-weight:700;font-size:11.5px;margin-bottom:6px;">Giờ tự F5 mở khóa &amp; chạy (giờ Server)</div>
                        <div style="display:flex;gap:6px;margin-bottom:5px;">
                          <input id="mbk-target-time" class="inp mono" value="${escapeHtml(targetTimeStr)}" style="width:105px;text-align:center;" />
                          <button id="mbk-save-time" class="cta-ghost tactile" style="flex:1;justify-content:center;">Lưu giờ kích hoạt</button>
                        </div>
                        <div class="muted" style="font-size:10.8px;">Khi tới giờ sẽ tự F5 → vào HK262_D2 → thử mở khóa tối đa 12 lượt × 3s (36s).</div>
                      </div>
                      <div class="sec-box" style="margin-bottom:0;">
                        <label class="chk-row">
                          <input type="checkbox" id="mbk-chk-keepalive" ${keepAliveEnabled ? 'checked' : ''} />
                          <span>Giữ phiên CAS tự động (ping nhẹ 4 phút/lần)</span>
                        </label>
                        <label class="chk-row" style="margin-bottom:0;">
                          <input type="checkbox" id="mbk-chk-snipe" ${autoSnipeEnabled ? 'checked' : ''} />
                          <span>Auto-snipe nhẹ bước bị full sau 10:00 (8s × 15 vòng)</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  <!-- Context-Aware Footer Bar -->
                  <div class="footer-bar hl-t">
                    <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                      <button id="mbk-btn-dry" class="cta-ghost tactile" title="Alt+Shift+Q">${SVG.search}<span>Quét</span></button>
                      <button id="mbk-btn-watch" class="cta-ghost tactile" title="Quét tự động nhẹ 10s/vòng">${SVG.eye}<span id="mbk-watch-lbl">Theo dõi</span></button>
                      <button id="mbk-btn-arm" class="cta-ghost tactile ${autoRunArmed ? 'active' : ''}" title="Tự F5 mở khóa & chạy đúng giờ">
                        ${SVG.clock}<span id="mbk-arm-lbl">${autoRunArmed ? `Đã hẹn ${targetTimeStr}` : `Hẹn ${targetTimeStr}`}</span>
                      </button>
                    </div>
                    <button id="mbk-btn-primary" class="cta-primary tactile">
                      <span id="mbk-primary-lbl">Chạy đăng ký</span>
                      <span class="kbd" style="border-color:rgba(128,128,128,0.35);background:rgba(128,128,128,0.16);color:inherit;">↵</span>
                    </button>
                  </div>
                </div>

                <!-- Right Pane: Living Cron/Amie Weekly Timetable -->
                <div class="right-pane">
                  <div style="display:flex;align-items:center;justify-content:space-between;">
                    <span class="muted" style="font-size:10.8px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">Lịch tuần</span>
                    <div class="seg" id="mbk-diff-seg">
                      <button class="seg-btn" data-diff="before">Hiện tại</button>
                      <button class="seg-btn active" data-diff="after">Sau khi chạy</button>
                    </div>
                  </div>
                  <div class="tt-days mono muted">
                    <span></span><span>T2</span><span>T3</span><span>T4</span><span>T5</span><span>T6</span>
                  </div>
                  <div id="mbk-tt-grid" class="tt-wrap"></div>
                  <div style="display:flex;align-items:center;justify-content:space-between;font-size:11px;gap:6px;">
                    <span id="mbk-tt-summary" class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></span>
                    <span class="mono" style="color:#22C55E;font-weight:700;flex:none;">0% trùng</span>
                  </div>
                </div>
              </div>

              <!-- Single-Line Live Status Ticker + Expandable Log Drawer -->
              <div class="ticker hl-t mono">
                <span id="mbk-ticker-text" class="muted ticker-text">Sẵn sàng v${VERSION} • Nhấn Ctrl+K để thu gọn thành Island.</span>
                <div style="display:flex;gap:10px;flex:none;">
                  <button id="mbk-log-copy" class="muted tactile" style="background:none;border:none;font-size:10.8px;font-family:inherit;">Copy</button>
                  <button id="mbk-log-clear" class="muted tactile" style="background:none;border:none;font-size:10.8px;font-family:inherit;">Xóa</button>
                  <button id="mbk-log-toggle" class="tactile" style="background:none;border:none;color:inherit;font-weight:700;font-size:10.8px;font-family:inherit;">Log ▴</button>
                </div>
              </div>
              <div id="mbk-log-drawer" class="log-drawer hl-t mono">
                <div id="mbk-log-box"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Bindings
    $('mbk-view-pill').onclick = () => setIslandMode('studio');
    $('mbk-btn-collapse').onclick = () => setIslandMode('pill');
    $('mbk-btn-sync').onclick = () => syncServerTime(false);

    $('mbk-btn-theme').onclick = () => {
      lightTheme = !lightTheme;
      persistSet(K_THEME, lightTheme ? 'light' : 'dark');
      $('mbk-root').classList.toggle('light', lightTheme);
      showSonner(lightTheme ? 'Ceramic Light Mode' : 'Obsidian Dark Mode', 'info');
    };

    $('mbk-btn-sound').onclick = () => {
      soundEnabled = !soundEnabled;
      storeSet(K_SOUND, soundEnabled ? '1' : '0');
      $('mbk-btn-sound').innerHTML = soundEnabled ? SVG.volOn : SVG.volOff;
      if (soundEnabled) playTone('ok');
    };

    $('mbk-btn-json-toggle').onclick = () => {
      showJsonPanel = !showJsonPanel;
      $('mbk-json-strip').style.display = showJsonPanel ? 'block' : 'none';
    };

    $('mbk-json-copy').onclick = () => {
      const payload = JSON.stringify(getActivePlan());
      $('mbk-json-io').value = payload;
      if (navigator.clipboard) navigator.clipboard.writeText(payload).catch(() => {});
      showSonner('Đã copy JSON gói lịch vào Clipboard', 'ok');
    };

    $('mbk-json-import').onclick = () => {
      try {
        const raw = norm($('mbk-json-io').value);
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.steps) || parsed.steps.length === 0) throw new Error('Thiếu mảng steps');
        const id = `custom_${Date.now().toString(36)}`;
        customPlans[id] = {
          id,
          shortLabel: parsed.shortLabel || (parsed.label ? parsed.label.slice(0, 14) : 'Gói nhập'),
          label: parsed.label || 'Gói nhập từ JSON',
          summary: parsed.summary || `${parsed.steps.length} bước tùy chỉnh`,
          blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
          steps: parsed.steps.map((s, i) => ({ ...s, id: s.id || `cs${i + 1}` })),
        };
        saveCustomPlans();
        currentPlanId = id;
        storeSet(K_PLAN, id);
        stepStates = {};
        renderPlanPills();
        renderSteps();
        renderTimetable();
        showSonner(`Đã nhập gói "${customPlans[id].shortLabel}"`, 'ok');
      } catch (e) {
        showSonner(`JSON không hợp lệ: ${e.message}`, 'err');
      }
    };

    $('mbk-newplan-save').onclick = () => {
      const name = norm($('mbk-newplan-name').value) || 'Gói của tôi';
      const lines = ($('mbk-newplan-lines').value || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const steps = [];
      lines.forEach((line, idx) => {
        const m = line.match(/^([A-Za-z]{2,4}\d{4})\s+(.+)$/);
        if (!m) return;
        const code = m[1].toUpperCase();
        const targets = m[2].split(/[\s,/;]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
        if (targets.length) steps.push({ id: `u${idx + 1}`, type: 'switch', code, name: getCourseName(code), targets, note: 'Tùy chỉnh' });
      });
      if (!steps.length) {
        showSonner('Nhập ít nhất 1 dòng dạng: EE2003 CC03_CC03', 'warn');
        return;
      }
      const id = `user_${Date.now().toString(36)}`;
      customPlans[id] = {
        id,
        shortLabel: name.length > 15 ? name.slice(0, 14) + '…' : name,
        label: name,
        summary: `${steps.length} bước tùy chỉnh`,
        blocks: [],
        steps,
      };
      saveCustomPlans();
      currentPlanId = id;
      storeSet(K_PLAN, id);
      stepStates = {};
      renderPlanPills();
      renderSteps();
      renderTimetable();
      switchStudioTab('plan');
      showSonner(`Đã lưu gói "${name}" (${steps.length} bước)`, 'ok');
    };

    $$('.subtab').forEach((btn) => {
      btn.onclick = () => switchStudioTab(btn.getAttribute('data-tab'));
    });

    $$('#mbk-diff-seg .seg-btn').forEach((btn) => {
      btn.onclick = () => {
        diffMode = btn.getAttribute('data-diff');
        $$('#mbk-diff-seg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderTimetable();
      };
    });

    $('mbk-save-time').onclick = () => {
      const val = norm($('mbk-target-time').value);
      if (!/^\d{2}:\d{2}:\d{2}$/.test(val)) { showSonner('Sai định dạng HH:MM:SS (vd 10:00:01)', 'warn'); return; }
      targetTimeStr = val;
      storeSet(K_TARGET_TIME, targetTimeStr);
      $('mbk-arm-lbl').textContent = autoRunArmed ? `Đã hẹn ${targetTimeStr}` : `Hẹn ${targetTimeStr}`;
      log(`Đã đặt giờ kích hoạt: ${targetTimeStr} (giờ Server).`, 'ok', true);
    };

    $('mbk-chk-keepalive').onchange = (e) => {
      keepAliveEnabled = e.target.checked;
      storeSet(K_KEEPALIVE, keepAliveEnabled ? '1' : '0');
      showSonner(keepAliveEnabled ? 'Đã bật Giữ phiên CAS (4 phút/lần)' : 'Đã tắt Giữ phiên CAS', 'info');
    };

    $('mbk-chk-snipe').onchange = (e) => {
      autoSnipeEnabled = e.target.checked;
      storeSet(K_SNIPE, autoSnipeEnabled ? '1' : '0');
      showSonner(autoSnipeEnabled ? 'Đã bật Auto-snipe nhẹ sau 10:00' : 'Đã tắt Auto-snipe', 'info');
    };

    $('mbk-btn-dry').onclick = () => runDryCheck();
    $('mbk-btn-watch').onclick = () => toggleLiveWatch();
    $('mbk-quick-check').onclick = () => runQuickCustomAction('check');
    $('mbk-quick-go').onclick = () => runQuickCustomAction('go');

    $('mbk-btn-arm').onclick = () => {
      const next = !autoRunArmed;
      if (next) {
        const diff = parseTargetDate(nowServer()) - nowServer();
        if (diff <= 0) {
          showSonner(`Đã qua ${targetTimeStr} — hãy bấm Chạy đăng ký hoặc đổi giờ ở Cài đặt`, 'warn');
          return;
        }
      }
      autoRunArmed = next;
      storeSet(K_AUTORUN, autoRunArmed ? '1' : '0');
      $('mbk-btn-arm').classList.toggle('active', autoRunArmed);
      $('mbk-arm-lbl').textContent = autoRunArmed ? `Đã hẹn ${targetTimeStr}` : `Hẹn ${targetTimeStr}`;
      if (autoRunArmed) {
        playTone('ok');
        log(`ĐÃ BẬT HẸN GIỜ: đúng ${targetTimeStr} (giờ Server) tự F5 mở khóa & chạy!`, 'warn', true);
      } else {
        log('Đã tắt hẹn giờ.', 'info', true);
      }
    };

    $('mbk-btn-primary').onclick = async () => {
      if (isRunning) return;
      if (!isOnEditPage()) {
        isRunning = true;
        updateRunningUI(true);
        try { await navigateToEditPage(); } finally { isRunning = false; updateRunningUI(false); }
        return;
      }
      runRegistration(0);
    };

    const emergencyStop = () => {
      stopRequested = true;
      stopLiveWatch();
      autoRunArmed = false;
      storeSet(K_AUTORUN, '0');
      storeDel(K_FIRE);
      const armBtn = $('mbk-btn-arm');
      if (armBtn) armBtn.classList.remove('active');
      const armLbl = $('mbk-arm-lbl');
      if (armLbl) armLbl.textContent = `Hẹn ${targetTimeStr}`;
      playTone('warn');
      log('Đã kích hoạt DỪNG KHẨN CẤP!', 'warn', true);
    };
    $('mbk-btn-abort').onclick = emergencyStop;

    $('mbk-log-toggle').onclick = () => {
      const d = $('mbk-log-drawer');
      const open = d.classList.toggle('open');
      $('mbk-log-toggle').textContent = open ? 'Log ▾' : 'Log ▴';
      if (open) { const box = $('mbk-log-box'); if (box) box.scrollTop = box.scrollHeight; }
    };
    $('mbk-log-clear').onclick = () => clearLog();
    $('mbk-log-copy').onclick = () => {
      const text = logBuffer.map((x) => `[${x.time}] ${x.msg}`).join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => showSonner('Đã copy nhật ký', 'ok')).catch(() => {});
    };

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const activeEl = document.activeElement;
      const inInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') && activeEl.id !== 'mybk-helper-host';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (islandMode !== 'live') setIslandMode(islandMode === 'studio' ? 'pill' : 'studio');
        return;
      }
      if (e.key === 'Escape') {
        if (isRunning) { emergencyStop(); return; }
        if (editingStepId) { editingStepId = null; renderSteps(); return; }
        if (islandMode === 'studio') setIslandMode('pill');
        return;
      }
      if (inInput) return;
      if (e.altKey && e.shiftKey) {
        const k = (e.key || '').toUpperCase();
        if (k === 'S') { e.preventDefault(); emergencyStop(); }
        else if (k === 'Q') { e.preventDefault(); runDryCheck(); }
        else if (k === 'H') { e.preventDefault(); if (islandMode !== 'live') setIslandMode(islandMode === 'studio' ? 'pill' : 'studio'); }
      }
    });

    renderPlanPills();
    renderSteps();
    renderTimetable();
    renderManageTab();
    hydrateLogDOM();
    updateStatusUI();

    syncServerTime(false);

    // Keep-Alive CAS nhẹ mỗi 4 phút
    setInterval(() => {
      if (keepAliveEnabled && !isRunning) {
        syncServerTime(true).then((ok) => {
          if (ok && !sessionExpiredAlert) {
            log(`Keep-alive CAS OK (lệch ${(serverOffsetMs / 1000).toFixed(2)}s, RTT ${lastRttMs ?? '?'}ms).`, 'info');
          }
        });
      }
    }, 240000);

    // Đồng hồ 250ms theo giờ Server + Trigger đúng giờ
    let firedReload = false;
    setInterval(() => {
      const now = nowServer();
      const target = parseTargetDate(now);
      const diffMs = target - now;
      const diffSec = Math.ceil(diffMs / 1000);
      const clockStr = now.toLocaleTimeString('vi-VN', { hour12: false });

      const sClk = $('mbk-studio-clock');
      const pClk = $('mbk-pill-clock');
      const sCd = $('mbk-studio-cd');
      const pCd = $('mbk-pill-cd');
      if (sClk) sClk.textContent = clockStr;
      if (pClk) pClk.textContent = clockStr;

      if (diffMs > 0) {
        const m = Math.floor(diffSec / 60);
        const s = diffSec % 60;
        const cdStr = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        const cdColor = diffSec <= 10 ? '#EF4444' : diffSec <= 120 ? '#F59E0B' : '#8E8E93';
        if (sCd) { sCd.textContent = `T-${cdStr}`; sCd.style.color = cdColor; }
        if (pCd) { pCd.textContent = `-${cdStr}`; pCd.style.color = cdColor; }

        if (diffSec <= 60 && diffSec >= 55 && !autoResyncedT60 && !isRunning) {
          autoResyncedT60 = true;
          syncServerTime(false);
        }
        if (autoRunArmed && (diffSec === 30 || diffSec === 10 || (diffSec <= 3 && diffSec >= 1)) && lastCountdownBeepSec !== diffSec) {
          lastCountdownBeepSec = diffSec;
          playTone('tick');
        }
      } else {
        if (sCd) { sCd.textContent = 'ĐÃ MỞ'; sCd.style.color = '#22C55E'; }
        if (pCd) { pCd.textContent = 'MỞ'; pCd.style.color = '#22C55E'; }

        if (autoRunArmed && !firedReload && !isRunning && diffMs >= -300000) {
          firedReload = true;
          autoRunArmed = false;
          storeSet(K_AUTORUN, '0');
          storeSet(K_FIRE, '12');
          playTone('ok');
          log(`ĐÚNG ${targetTimeStr}! Đang tự F5 mở khóa Phiếu đăng ký...`, 'step');
          location.reload();
        }
      }
      updateStatusUI();
    }, 250);

    // Tự chạy ngay sau khi reload lúc 10:00
    const fireFlag = storeGet(K_FIRE);
    if (fireFlag !== null) {
      storeDel(K_FIRE);
      const retriesLeft = parseInt(fireFlag, 10) || 0;
      log(`Đã tải lại lúc mở cổng — tự chạy đăng ký sau 0.8s (còn ${retriesLeft} lượt mở khóa)...`, 'step');
      setTimeout(() => runRegistration(retriesLeft), 800);
    }
  }

  function ensureMounted() {
    if (!document.body) return;
    if (!document.getElementById('mybk-helper-host')) mountUI();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureMounted);
  else ensureMounted();
  window.addEventListener('load', ensureMounted);
  setInterval(ensureMounted, 1500);
})();
