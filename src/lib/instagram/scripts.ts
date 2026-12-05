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
export function graphqlScript(id: string, name: string, variables: string, fill?: { mediaId: string }) {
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
    // Load one of Instagram's own modules (already loaded, or fetched by their loader).
    function lazy(m) {
      return new Promise(function (res) {
        try { var v = R(m); if (v) return res(v); } catch (e) {}
        var t = setTimeout(function () { res(null); }, 6000);
        try { window.requireLazy([m], function (x) { clearTimeout(t); res(x); }); } catch (e) { clearTimeout(t); res(null); }
      });
    }
    var opName = ${JSON.stringify(name)};
    var docId = await lazy(opName + '_instagramRelayOperation');
    docId = docId ? String(docId) : null;
    if (!docId) return { status: 0, body: 'DOC_ID_MISSING' };

    var vars = JSON.parse(${JSON.stringify(variables)}.split('__ACTOR__').join(actor));
    var fill = ${JSON.stringify(fill ?? null)};
    var defNames = '';
    if (fill) {
      // Read the exact variables this mutation needs from Instagram's compiled query, and fill them in.
      var g = await lazy(opName + '.graphql');
      var op = g && (g.default || g);
      var defs = (op && ((op.fragment && op.fragment.argumentDefinitions) || (op.operation && op.operation.argumentDefinitions))) || [];
      defNames = defs.map(function (d) { return d.name; }).join(',');
      var uuid = function () { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); };
      defs.forEach(function (d) {
        var n = d.name;
        if (vars[n] !== undefined) return;
        if (/media/i.test(n) && /(id|pk)$/i.test(n)) vars[n] = fill.mediaId;
        else if (/^(id|post_id|item_id|target_id)$/i.test(n)) vars[n] = fill.mediaId;
        else if (/container_module|module/i.test(n)) vars[n] = 'feed_contextual_saved';
        else if (/actor|viewer|user_id/i.test(n)) vars[n] = actor;
        else if (/mutation_token|client_mutation|request_id|client_context/i.test(n)) vars[n] = uuid();
        else if (/^input$/i.test(n)) vars[n] = { media_id: fill.mediaId, container_module: 'feed_contextual_saved' };
        else if (d.defaultValue !== undefined && d.defaultValue !== null) vars[n] = d.defaultValue;
        else vars[n] = null;
      });
    }
    var body = new URLSearchParams({
      av: actor, __a: '1', __comet_req: '7', fb_dtsg: dtsg, lsd: lsd || '',
      fb_api_caller_class: 'RelayModern', fb_api_req_friendly_name: ${JSON.stringify(name)},
      server_timestamps: 'true', variables: JSON.stringify(vars),
      doc_id: docId
    });
    async function send(v) {
      body.set('variables', JSON.stringify(v));
      var r = await fetch('/api/graphql', {
        method: 'POST', credentials: 'include', body: body.toString(),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-CSRFToken': csrf, 'X-IG-App-ID': '936619743392459',
          'X-FB-LSD': lsd || '', 'X-FB-Friendly-Name': opName, 'X-ASBD-ID': '359341'
        }
      });
      return { status: r.status, text: (await r.text()).slice(0, 3000) };
    }
    var out = await send(vars);
    // Instagram says a field is missing: fill every empty field with sensible values and try once more.
    if (/missing_required_variable_value/.test(out.text)) {
      Object.keys(vars).forEach(function (k) {
        if (vars[k] !== null && vars[k] !== undefined) return;
        if (/nav_chain|token|source|ranking|logging|analytics|tracking/i.test(k)) vars[k] = '';
        else if (/^is_|^has_|enabled$/i.test(k)) vars[k] = false;
        else vars[k] = '';
      });
      out = await send(vars);
    }
    var text = out.text;
    if (/"errors"/.test(text)) text = '##DEFS ' + defNames + ' ##SENT ' + JSON.stringify(vars) + ' ## ' + text;
    return { status: out.status, body: text };
  })().then(
    function (v) { post({ type: 'res', id: ${JSON.stringify(id)}, status: v.status, body: v.body }); },
    function (e) { post({ type: 'res', id: ${JSON.stringify(id)}, status: 0, body: String(e) }); }
  );
})();
true;
`;
}

export const LOGOUT_SCRIPT = `location.href = 'https://www.instagram.com/accounts/logout/'; true;`;
