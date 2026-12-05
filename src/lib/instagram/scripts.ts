/**
 * JavaScript that runs inside the instagram.com WebView.
 * Everything talks back to the app with window.ReactNativeWebView.postMessage.
 */

/** Injected before every page load: tells the app whether the user is logged in. */
export const BOOT_SCRIPT = `
(function () {
  if (window.__reeler) return;
  window.__reeler = true;
  var post = function (o) { try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {} };

  function report() {
    var m = document.cookie.match(/(?:^|; )ds_user_id=([^;]+)/);
    post({ type: 'auth', loggedIn: !!m, userId: m ? m[1] : null });
  }
  setInterval(report, 1500);
  document.addEventListener('DOMContentLoaded', report);

})();
true;
`;

/** REST call to instagram.com/api/v1 using the logged-in cookies. */
export function restScript(id: string, path: string, method: 'GET' | 'POST', body?: Record<string, string>) {
  return `
(function () {
  var post = function (o) { window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
  var m = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/);
  var claim = '0';
  try { claim = sessionStorage.getItem('www-claim-v2') || '0'; } catch (e) {}
  var headers = {
    'X-IG-App-ID': '936619743392459',
    'X-CSRFToken': m ? m[1] : '',
    'X-Requested-With': 'XMLHttpRequest',
    'X-IG-WWW-Claim': claim,
    'X-ASBD-ID': '129477',
    'X-Instagram-AJAX': '1'
  };
  var opts = { method: ${JSON.stringify(method)}, credentials: 'include', headers: headers };
  var body = ${JSON.stringify(body ?? null)};
  if (body) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    opts.body = new URLSearchParams(body).toString();
  }
  fetch(${JSON.stringify(path)}, opts)
    .then(function (r) { return r.text().then(function (t) { post({ type: 'res', id: ${JSON.stringify(id)}, status: r.status, body: t }); }); })
    .catch(function (e) { post({ type: 'res', id: ${JSON.stringify(id)}, status: 0, body: String(e && e.message || e) }); });
})();
true;
`;
}

/** GraphQL call the same way instagram.com does it (tokens read from the live page). */
export function graphqlScript(id: string, name: string, variables: string, docIdFallback = '') {
  return `
(function () {
  var post = function (o) { window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
  (async function () {
    var R = window.require, html = null;
    function fromHtml(re) { html = html || document.documentElement.innerHTML; var m = html.match(re); return m ? m[1] : null; }
    function read(fn, re) { try { var v = fn(); if (v) return String(v); } catch (e) {} return re ? fromHtml(re) : null; }
    var actor = read(function () { return R('CurrentUserInitialData').NON_FACEBOOK_USER_ID; }, /"NON_FACEBOOK_USER_ID":"(\\d+)"/)
      || fromHtml(/"actorID":"(\\d+)"/);
    var dtsg = read(function () { return R('DTSGInitialData').token; }, /"DTSGInitialData",\\[\\],\\{"token":"([^"]+)"/);
    var lsd = read(function () { return R('LSD').token; }, /"LSD",\\[\\],\\{"token":"([^"]+)"/);
    var csrf = (document.cookie.match(/(?:^|; )csrftoken=([^;]+)/) || [])[1] || '';
    if (!actor || !dtsg) return { status: 0, body: 'TOKENS_MISSING' };
    // Instagram's current request id for this operation, read from the page's own modules.
    var mod = ${JSON.stringify(name)} + '_instagramRelayOperation';
    var docId = read(function () { return R(mod); });
    if (!docId && window.requireLazy) {
      // Not loaded on this page yet: ask Instagram's module loader for it.
      docId = await new Promise(function (res) {
        var t = setTimeout(function () { res(null); }, 6000);
        try { window.requireLazy([mod], function (m) { clearTimeout(t); res(m ? String(m) : null); }); }
        catch (e) { clearTimeout(t); res(null); }
      });
    }
    docId = docId || ${JSON.stringify(docIdFallback)};
    if (!docId) return { status: 0, body: 'DOC_ID_MISSING' };
    var body = new URLSearchParams({
      av: actor, __a: '1', __comet_req: '7', fb_dtsg: dtsg, lsd: lsd || '',
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: ${JSON.stringify(name)},
      server_timestamps: 'true', variables: ${JSON.stringify(variables)}.split('__ACTOR__').join(actor),
      doc_id: docId
    });
    var res = await fetch('/api/graphql', {
      method: 'POST', credentials: 'include', body: body.toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-CSRFToken': csrf, 'X-IG-App-ID': '936619743392459',
        'X-FB-LSD': lsd || '', 'X-FB-Friendly-Name': ${JSON.stringify(name)}, 'X-ASBD-ID': '359341'
      }
    });
    return { status: res.status, body: (await res.text()).slice(0, 4000) };
  })().then(
    function (v) { post({ type: 'res', id: ${JSON.stringify(id)}, status: v.status, body: v.body }); },
    function (e) { post({ type: 'res', id: ${JSON.stringify(id)}, status: 0, body: String(e) }); }
  );
})();
true;
`;
}

export const LOGOUT_SCRIPT = `location.href = 'https://www.instagram.com/accounts/logout/'; true;`;
