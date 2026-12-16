// ==UserScript==
// @name         Lenovo IDOR test (own A/B accounts only)
// @namespace    muse-src-digging
// @version      1.9
// @description  One-shot: swap own address ID value (any field name) in fetch/XHR/form/beacon to second own account's test address. Logs address-like requests. Disable after test.
// @match        https://mbuy.lenovo.com.cn/*
// @match        https://buy.lenovo.com.cn/*
// @match        https://*.lenovo.com.cn/*
// @match        https://www.lenovo.com.cn/*
// @match        https://i.lenovo.com.cn/*
// @run-at       document-start
// @grant        unsafeWindow
// ==/UserScript==
(function () {
  'use strict';
  document.addEventListener('DOMContentLoaded',function(){var d=document.createElement('div');d.id='lenovo-idor-banner';d.textContent='lenovo-idor-running';d.style.cssText='position:fixed;top:0;left:0;z-index:99999;background:red;color:#fff;padding:8px';document.body.appendChild(d);});
  var OWN_ID = '12485826';    // first own account's test address
  var TARGET_ID = '12485806'; // second own account's test address
  var swapped = false;
  var alertedNoId=false;function show(m){try{var b=document.getElementById('lenovo-idor-banner');if(b)b.textContent=m;localStorage.setItem('lenovo-idor-last',m);}catch(e){}}
  var w = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : (typeof window !== 'undefined' ? window : globalThis);

  function note(msg) {
    try { console.log('[lenovo-idor] ' + msg); } catch (e) {}
    try { w.__lenovoIdorTest = msg; } catch (e) {}
    try {
      var k = 'lenovoIdorLog';
      var arr = JSON.parse(w.localStorage.getItem(k) || '[]');
      arr.push(new Date().toISOString() + ' ' + msg);
      w.localStorage.setItem(k, JSON.stringify(arr.slice(-50)));
    } catch (e) {}
  }

  function isAddressLike(url, bodyStr) {
    var s = String(url || '') + ' ' + String(bodyStr || '');
    return /consignee|address|deliver|useraddr/i.test(s);
  }

  // Value-based swap: replace OWN_ID wherever it stands alone, whatever the field is called.
  // This is the v1.3 fix: v1.2 only swapped a field literally named deliverid, and the
  // desktop save never matched (no "swapped" alert on 2026-12-17 00:54 and 01:07 CST).
  function swapString(s) {
    if (typeof s !== 'string' || s.indexOf(OWN_ID) === -1) return { body: s, changed: false };
    var re = new RegExp('(^|[^0-9])' + OWN_ID + '([^0-9]|$)', 'g');
    var out = s.replace(re, '$1' + TARGET_ID + '$2');
    return { body: out, changed: out !== s };
  }

  function bodyKeys(body) {
    try {
      if (typeof body === 'string') {
        if (body.trim().charAt(0) === '{') return Object.keys(JSON.parse(body)).join(',');
        return body.split('&').map(function (p) { return p.split('=')[0]; }).join(',');
      }
      if (body && typeof body.keys === 'function') return Array.from(body.keys()).join(',');
    } catch (e) {}
    return typeof body;
  }

  function swapBody(body) {
    if (body == null) return { body: body, changed: false };
    if (typeof body === 'string') return swapString(body);
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
      var changed = false;
      var copy = new URLSearchParams();
      body.forEach(function (v, k) {
        if (v === OWN_ID) { changed = true; copy.append(k, TARGET_ID); }
        else copy.append(k, v);
      });
      return { body: changed ? copy : body, changed: changed };
    }
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      var changedF = false;
      var fd = new FormData();
      body.forEach(function (v, k) {
        if (String(v) === OWN_ID) { changedF = true; fd.append(k, TARGET_ID); }
        else fd.append(k, v);
      });
      return { body: changedF ? fd : body, changed: changedF };
    }
    return { body: body, changed: false };
  }

  // Returns swapped body (or original). Alerts once on swap; alerts once with
  // path+keys if an address-like POST carries no OWN_ID, so the next version
  // can be aimed at the real field instead of guessing again.
  function inspect(kind, url, body) {
    if (swapped) return body;
    var bodyStr0 = typeof body === 'string' ? body : '';
    if (!/update|save|editconsignee/i.test(String(url||'')) && bodyStr0.indexOf('测试路')===-1 && !/deliverStreet|street/i.test(bodyStr0)) return body;
    var u = swapString(String(url || ''));
    var b = swapBody(body);
    if (u.changed || b.changed) {
      swapped = true;
      note(kind + ' swapped ' + OWN_ID + ' -> ' + TARGET_ID + ' url=' + String(url).split('?')[0] + ' keys=' + bodyKeys(body));
      try { show('SWAPPED'); } catch (e) {}
      return b.body;
    }
    var bodyStr = typeof body === 'string' ? body : '';
    if (!alertedNoId && isAddressLike(url, bodyStr) && !/get|list|query/i.test(String(url))) {
      alertedNoId = true;
      var info = kind + ' address-like, no own ID. path=' + String(url).split('?')[0] + ' keys=' + bodyKeys(body);
      note(info);
      try { show('NO-OWN-ID'); } catch (e) {}
    } else if (isAddressLike(url, bodyStr)) {
      note(kind + ' saw ' + String(url).split('?')[0] + ' keys=' + bodyKeys(body));
    }
    return body;
  }

  // fetch
  if (w.fetch) {
    var origFetch = w.fetch;
    w.fetch = function (input, init) {
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var before = swapped;
        var newBody = inspect('fetch', url, init && init.body);
        if (swapped && !before) {
          var u = swapString(url);
          if (typeof input === 'string') input = u.body;
          else if (u.changed) input = new Request(u.body, input);
          if (init && newBody !== init.body) init = Object.assign({}, init, { body: newBody });
        }
      } catch (e) { note('fetch hook error: ' + e); }
      return origFetch.call(this, input, init);
    };
  }

  // XHR (jQuery $.ajax goes through here too)
  if (w.XMLHttpRequest) {
    var origOpen = w.XMLHttpRequest.prototype.open;
    var origSend = w.XMLHttpRequest.prototype.send;
    w.XMLHttpRequest.prototype.open = function (method, url) {
      this.__idorUrl = url;
      this.__idorMethod = method;
      return origOpen.apply(this, arguments);
    };
    w.XMLHttpRequest.prototype.send = function (body) {
      try { body = inspect('xhr ' + (this.__idorMethod || ''), this.__idorUrl || '', body); }
      catch (e) { note('xhr hook error: ' + e); }
      return origSend.call(this, body);
    };
  }

  // sendBeacon
  try {
    if (w.navigator && w.navigator.sendBeacon) {
      var origBeacon = w.navigator.sendBeacon.bind(w.navigator);
      w.navigator.sendBeacon = function (url, data) {
        try { data = inspect('beacon', url, data); } catch (e) {}
        return origBeacon(url, data);
      };
    }
  } catch (e) {}

  // Native form submit: swap any input whose value is exactly OWN_ID,
  // whatever its name; also log the form action + field names.
  function handleForm(form, kind) {
    if (!form || swapped) return;
    try {
      var names = [];
      var els = form.querySelectorAll ? form.querySelectorAll('input,select,textarea') : [];
      var hit = null;
      for (var i = 0; i < els.length; i++) {
        names.push(els[i].name || els[i].id || '?');
        if (String(els[i].value) === OWN_ID) hit = els[i];
      }
      if (hit) {
        hit.value = TARGET_ID;
        swapped = true;
        note(kind + ' swapped input name=' + (hit.name || hit.id) + ' action=' + (form.action || '') + ' fields=' + names.join(','));
        try { show('SWAPPED'); } catch (e) {}
      } else if (isAddressLike(form.action, names.join(',')) && !alertedNoId) {
        alertedNoId = true;
        var info = kind + ' form, no own ID. action=' + (form.action || '') + ' fields=' + names.join(',');
        note(info);
        try { show('NO-OWN-ID'); } catch (e) {}
      }
    } catch (e) { note('form hook error: ' + e); }
  }

  try {
    if (w.document && w.document.addEventListener) {
      w.document.addEventListener('submit', function (ev) { handleForm(ev.target, 'submit'); }, true);
    }
    if (w.HTMLFormElement) {
      var origSubmit = w.HTMLFormElement.prototype.submit;
      w.HTMLFormElement.prototype.submit = function () {
        handleForm(this, 'form.submit');
        return origSubmit.call(this);
      };
    }
  } catch (e) {}

  show('ARMED');/*armed-alert*/note('armed v1.3, own ' + OWN_ID + ' -> target ' + TARGET_ID + ', one-shot');

  // For local unit tests only; harmless in Tampermonkey.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { swapString: swapString, swapBody: swapBody, bodyKeys: bodyKeys };
  }
})();
