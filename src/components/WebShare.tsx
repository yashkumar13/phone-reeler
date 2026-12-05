import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { logError } from '../lib/errorLog';

export type WebShareHandle = { send: (code: string, username: string) => Promise<boolean> };

type Job = { code: string; username: string; resolve: (ok: boolean) => void };

/**
 * Sends a reel to a person exactly like instagram.com does: opens the reel page in a hidden
 * WebView (same login cookies), taps Share, searches the username, ticks them and taps Send.
 */
function script(username: string): string {
  return `
(function () {
  var post = function (o) { window.ReactNativeWebView.postMessage(JSON.stringify(o)); };
  var want = ${JSON.stringify(username.toLowerCase())};
  var step = 'share button', t0 = Date.now(), typed = false, picked = false, sent = false;
  var vis = function (el) { var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  var clickable = function (el) { return el.closest('[role=button],button,a,label,[tabindex]') || el; };
  var tap = function (el) {
    ['pointerdown','mousedown','pointerup','mouseup','click'].forEach(function (n) {
      el.dispatchEvent(new MouseEvent(n, { bubbles: true, cancelable: true, view: window }));
    });
  };
  var dialog = function () { var d = document.querySelectorAll('[role=dialog]'); return d.length ? d[d.length - 1] : null; };
  var tick = function () {
    if (Date.now() - t0 > 30000) { post({ type: 'share', ok: false, step: step }); return; }
    try {
      var d = dialog();
      if (!d || !d.querySelector('input')) {
        if (sent) { post({ type: 'share', ok: true }); return; }
        step = 'share button';
        var icons = Array.prototype.slice.call(document.querySelectorAll('svg[aria-label]')).filter(function (s) {
          return /^(share|share post|send post|direct)$/i.test(s.getAttribute('aria-label')) && vis(s);
        });
        if (icons.length) tap(clickable(icons[0]));
      } else if (!typed) {
        step = 'search box';
        var inp = d.querySelector('input[name=queryBox]') || d.querySelector('input[placeholder]') || d.querySelector('input');
        var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        inp.focus(); setter.call(inp, want);
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        typed = true;
      } else if (!picked) {
        step = 'find @' + want;
        var spans = Array.prototype.slice.call(d.querySelectorAll('span,div')).filter(function (s) {
          return s.childElementCount === 0 && (s.textContent || '').trim().toLowerCase() === want && vis(s);
        });
        if (spans.length) {
          var row = spans[0].closest('[role=button],label,[role=checkbox]') || spans[0].parentElement;
          var box = row.querySelector('input[type=checkbox],[role=checkbox]');
          tap(box || row);
          picked = true;
        }
      } else if (!sent) {
        step = 'send button';
        var btns = Array.prototype.slice.call(d.querySelectorAll('[role=button],button')).filter(function (b) {
          return /^send$/i.test((b.textContent || '').trim()) && b.getAttribute('aria-disabled') !== 'true' && !b.disabled && vis(b);
        });
        if (btns.length) { tap(btns[0]); sent = true; step = 'confirm'; setTimeout(function () { post({ type: 'share', ok: true }); }, 1200); return; }
      }
    } catch (e) { step = step + ' (' + e.message + ')'; }
    setTimeout(tick, 350);
  };
  setTimeout(tick, 700);
})();
true;
`;
}

export const WebShare = forwardRef<WebShareHandle>(function WebShare(_, ref) {
  const [job, setJob] = useState<Job | null>(null);
  const done = useRef(false);
  const timer = useRef<any>(null);

  const finish = (ok: boolean, why?: string) => {
    if (done.current || !job) return;
    done.current = true;
    clearTimeout(timer.current);
    if (!ok) logError('share', `web send stopped at: ${why}`);
    job.resolve(ok);
    setJob(null);
  };

  useImperativeHandle(ref, () => ({
    send: (code, username) =>
      new Promise<boolean>((resolve) => {
        done.current = false;
        setJob({ code, username, resolve });
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          if (!done.current) { done.current = true; logError('share', 'web send timed out (page load)'); resolve(false); setJob(null); }
        }, 45000);
      }),
  }));

  if (!job) return null;
  return (
    <View style={styles.hidden} pointerEvents="none">
      <WebView
        source={{ uri: `https://www.instagram.com/reel/${job.code}/` }}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        javaScriptEnabled
        domStorageEnabled
        mediaPlaybackRequiresUserAction
        injectedJavaScriptBeforeContentLoaded={`try{HTMLMediaElement.prototype.play=function(){return Promise.resolve()}}catch(e){};true;`}
        injectedJavaScript={script(job.username)}
        onMessage={(e: WebViewMessageEvent): void => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.type === 'share') finish(!!m.ok, m.step);
          } catch {}
        }}
        style={{ width: 400, height: 800 }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 400, height: 800, left: -1000, top: 0, opacity: 0 },
});
