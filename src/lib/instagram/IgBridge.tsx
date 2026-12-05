import { Ionicons } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { useStore } from '../localStore';
import { toast } from '../toast';
import { BOOT_SCRIPT, graphqlScript, LOGOUT_SCRIPT, restScript } from './scripts';

export type IgResponse = { status: number; body: string; json?: any };

type Mode = 'hidden' | 'login' | 'capture';

type IgCtx = {
  loggedIn: boolean;
  userId: string | null;
  rest: (path: string, method?: 'GET' | 'POST', body?: Record<string, string>) => Promise<IgResponse>;
  graphql: (name: string, docId: string, variables: string) => Promise<IgResponse>;
  showLogin: () => void;
  startCapture: () => void;
  logout: () => void;
};

const Ctx = createContext<IgCtx | null>(null);
const HOME = 'https://www.instagram.com/';
const TIMEOUT = 30000;

/**
 * Keeps a logged-in instagram.com page alive in the background and runs requests inside it.
 * The same WebView is shown full screen for login and for capture mode.
 */
export function IgBridgeProvider({ children }: { children: React.ReactNode }) {
  const web = useRef<any>(null);
  const pending = useRef(new Map<string, (r: IgResponse) => void>());
  const seq = useRef(0);
  const [loggedIn, setLoggedIn] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('hidden');
  const [captureUrl, setCaptureUrl] = useState(HOME);
  const { set } = useStore();

  const run = useCallback((build: (id: string) => string) => {
    const id = `r${++seq.current}`;
    return new Promise<IgResponse>((resolve) => {
      const timer = setTimeout(() => {
        pending.current.delete(id);
        resolve({ status: 0, body: 'TIMEOUT' });
      }, TIMEOUT);
      pending.current.set(id, (r) => {
        clearTimeout(timer);
        let json: any;
        try {
          json = JSON.parse(r.body);
        } catch {}
        resolve({ ...r, json });
      });
      web.current?.injectJavaScript(build(id));
    });
  }, []);

  const rest = useCallback<IgCtx['rest']>(
    (path, method = 'GET', body) => run((id) => restScript(id, path, method, body)),
    [run],
  );
  const graphql = useCallback<IgCtx['graphql']>(
    (name, docId, variables) => run((id) => graphqlScript(id, name, docId, variables)),
    [run],
  );

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      let msg: any;
      try {
        msg = JSON.parse(e.nativeEvent.data);
      } catch {
        return;
      }
      if (msg.type === 'auth') {
        setLoggedIn(!!msg.loggedIn);
        setUserId(msg.userId ?? null);
        if (msg.loggedIn) setMode((m) => (m === 'login' ? 'hidden' : m));
      } else if (msg.type === 'res') {
        const cb = pending.current.get(msg.id);
        if (cb) {
          pending.current.delete(msg.id);
          cb({ status: msg.status, body: msg.body });
        }
      } else if (msg.type === 'captured') {
        set((s) => ({
          captured: {
            ...s.captured,
            [msg.name]: { name: msg.name, docId: msg.docId, variables: templatize(msg.variables), at: Date.now() },
          },
        }));
        if (/like|save|share|send/i.test(msg.name)) toast(`Captured: ${msg.name}`);
      }
    },
    [set],
  );

  const value = useMemo<IgCtx>(
    () => ({
      loggedIn,
      userId,
      rest,
      graphql,
      showLogin: () => setMode('login'),
      startCapture: () => {
        setCaptureUrl(HOME + 'reels/');
        setMode('capture');
      },
      logout: () => {
        web.current?.injectJavaScript(LOGOUT_SCRIPT);
        setLoggedIn(false);
        setUserId(null);
      },
    }),
    [loggedIn, userId, rest, graphql],
  );

  const visible = mode !== 'hidden';

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* One WebView, kept mounted. Hidden as a 1px view, or shown inside the modal. */}
      <Modal visible={visible} animationType="slide" onRequestClose={() => setMode('hidden')}>
        <SafeAreaView style={styles.sheet}>
          <View style={styles.bar}>
            <Text style={styles.title}>
              {mode === 'capture' ? 'Capture: like, save or share any post' : 'Log in to Instagram'}
            </Text>
            <Pressable onPress={() => setMode('hidden')} hitSlop={12}>
              <Ionicons name="close" size={26} color="#fff" />
            </Pressable>
          </View>
          {mode === 'capture' && (
            <Text style={styles.hint}>
              Tap like, save or share on any post here. The app learns Instagram's new request and uses it from now on.
            </Text>
          )}
          <View style={{ flex: 1 }}>{visible && renderWeb()}</View>
        </SafeAreaView>
      </Modal>
      {!visible && <View style={styles.hidden}>{renderWeb()}</View>}
    </Ctx.Provider>
  );

  function renderWeb() {
    return (
      <WebView
        ref={web}
        source={{ uri: mode === 'capture' ? captureUrl : HOME }}
        injectedJavaScriptBeforeContentLoaded={BOOT_SCRIPT}
        onMessage={onMessage}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        domStorageEnabled
        javaScriptEnabled
        mediaPlaybackRequiresUserAction
        setSupportMultipleWindows={false}
        userAgent="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
      />
    );
  }
}

/** Replace media ids in captured variables with a placeholder so the op can be replayed for any reel. */
function templatize(variables: string): string {
  try {
    const v = JSON.parse(variables);
    const walk = (o: any): any => {
      if (Array.isArray(o)) return o.map(walk);
      if (o && typeof o === 'object') {
        const out: any = {};
        for (const [k, val] of Object.entries(o)) {
          out[k] = /media|post_id|^id$/i.test(k) && (typeof val === 'string' || typeof val === 'number') ? '__MEDIA__' : walk(val);
        }
        return out;
      }
      return o;
    };
    return JSON.stringify(walk(v));
  } catch {
    return variables;
  }
}

export function useIg() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useIg outside IgBridgeProvider');
  return c;
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, left: -10, top: -10 },
  sheet: { flex: 1, backgroundColor: '#000' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 },
  title: { color: '#fff', fontSize: 17, fontWeight: '700', flex: 1 },
  hint: { color: '#aaa', fontSize: 13, paddingHorizontal: 14, paddingBottom: 10 },
});
