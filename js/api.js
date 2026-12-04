/* Talks to the Google Apps Script web app (which reads/writes the Google Sheet).
   If SU_CONFIG.API_URL is empty the app runs in demo mode with local sample data. */
(function (global) {
  'use strict';
  const SU = (global.SU = global.SU || {});
  const CFG = global.SU_CONFIG || {};
  const ID = CFG.APP_ID || 'c10';
  const DEMO_KEY = 'su_demo_marks_v1_' + ID;

  const api = (SU.api = {
    demo: !CFG.API_URL,
    pin: sessionStorage.getItem('su_pin_' + ID) || '',
    user: localStorage.getItem('su_user') || '',
  });

  api.setAuth = function (pin, user) {
    api.pin = pin; api.user = user;
    sessionStorage.setItem('su_pin_' + ID, pin);
    localStorage.setItem('su_user', user);
  };
  api.logout = function () { sessionStorage.removeItem('su_pin_' + ID); api.pin = ''; };

  async function post(action, payload) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      // text/plain keeps this a "simple" request so the browser sends no CORS preflight (Apps Script can't answer one)
      const res = await fetch(CFG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action, pin: api.pin, user: api.user }, payload || {})),
        signal: ctrl.signal,
        redirect: 'follow',
      });
      const data = await res.json();
      if (!data.ok) {
        const e = new Error(data.error || 'Server error');
        e.code = data.code || '';
        throw e;
      }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Request timed out');
      if (err instanceof TypeError) throw new Error('Cannot reach the server. Check internet / API_URL in config.js');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  api.masters = async function () {
    if (api.demo) {
      const d = JSON.parse(JSON.stringify(global.SU_DEMO));
      try {
        const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}');
        Object.keys(saved).forEach((reg) => (d.marks[reg] = Object.assign(d.marks[reg] || {}, saved[reg])));
      } catch (e) { /* ignore */ }
      return d;
    }
    return post('masters');
  };

  // rows: [{reg, values:{KEY:value}}]
  api.save = async function (rows) {
    if (api.demo) {
      const saved = JSON.parse(localStorage.getItem(DEMO_KEY) || '{}');
      rows.forEach((r) => (saved[r.reg] = Object.assign(saved[r.reg] || {}, r.values)));
      localStorage.setItem(DEMO_KEY, JSON.stringify(saved));
      return { ok: true, saved: rows.length };
    }
    return post('save', { rows });
  };
})(window);
