import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentType, type Ref } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, View } from 'react-native';
import { Text, TextInput } from '../ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewNavigation, type WebViewProps } from 'react-native-webview';

type WebHandle = { goBack(): void; reload(): void; injectJavaScript(js: string): void };
// react-native-webview's class typing resolves props to `never` under React 19 types
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebHandle> }>;
import { extractLyricsFromHtml } from '../lib/extract';
import { isSyncedText } from '../lib/lrc';
import { useStore } from '../store';
import { toast } from '../ui/overlays';
import { Button, IconButton, Tag } from '../ui/components';
import { F, radius, space, useTheme } from '../ui/theme';

const GRAB = `(function(){
  try {
    var sel = (window.getSelection && window.getSelection().toString()) || '';
    window.ReactNativeWebView.postMessage(JSON.stringify({ sel: sel, html: document.documentElement.outerHTML, title: document.title }));
  } catch (e) { window.ReactNativeWebView.postMessage(JSON.stringify({ error: String(e) })); }
})(); true;`;

export default function WebLyrics() {
  const { id, q } = useLocalSearchParams<{ id: string; q: string }>();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const web = useRef<WebHandle>(null);
  const song = useStore((s) => s.songs.find((x) => x.key === id));
  const save = useStore((s) => s.save);
  const overwriteDefault = useStore((s) => s.settings.overwrite);

  const [url, setUrl] = useState(`https://www.google.com/search?q=${encodeURIComponent(q ?? '')}`);
  const [nav, setNav] = useState({ back: false, loading: true, host: 'google.com' });
  const [grabbing, setGrabbing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [fromSelection, setFromSelection] = useState(false);
  const [saving, setSaving] = useState(false);

  const onMessage = (e: WebViewMessageEvent) => {
    setGrabbing(false);
    try {
      const data = JSON.parse(e.nativeEvent.data);
      if (data.error) throw new Error(data.error);
      const sel = String(data.sel || '').trim();
      const text = sel.split('\n').length >= 2 ? sel : extractLyricsFromHtml(String(data.html || ''));
      setFromSelection(sel.split('\n').length >= 2);
      if (!text) {
        Alert.alert('No lyrics found on this page', 'Open a lyrics page first, or long-press to select the lyrics and try again.');
        return;
      }
      setDraft(text);
    } catch {
      Alert.alert('Couldn’t read this page', 'Try another result.');
    }
  };

  const doSave = async (overwrite: boolean) => {
    if (!song || draft === null) return;
    setSaving(true);
    try {
      await save(song.id, draft, { overwrite });
      toast('Saved lyrics from the web');
      setDraft(null);
      router.back();
    } catch (e) {
      if ((e as Error).message === 'EXISTS') {
        Alert.alert('Replace existing lyrics?', 'This song already has a .lrc file.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Replace', style: 'destructive', onPress: () => doSave(true) },
        ]);
      } else {
        Alert.alert('Couldn’t save', 'Lyrics Finder may have lost access to this folder.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* Top bar */}
      <View style={{ paddingTop: insets.top + space(1), paddingHorizontal: space(2), paddingBottom: space(2), flexDirection: 'row', alignItems: 'center', gap: space(1), borderBottomWidth: 1, borderColor: t.border }}>
        <IconButton icon="close" label="Close" onPress={() => router.back()} />
        <IconButton icon="arrow-back" label="Previous page" onPress={() => web.current?.goBack()} tint={nav.back ? t.text : t.faint} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: t.surface, borderRadius: radius.pill, paddingHorizontal: space(3), paddingVertical: space(2) }}>
          {nav.loading ? <ActivityIndicator size="small" color={t.muted} /> : <Ionicons name="lock-closed" size={13} color={t.muted} />}
          <Text style={{ color: t.muted, flex: 1, fontSize: 13.5 }} numberOfLines={1}>
            {nav.host}
          </Text>
        </View>
        <IconButton icon="refresh" label="Reload" onPress={() => web.current?.reload()} />
      </View>

      <WebView
        ref={web}
        source={{ uri: url }}
        onNavigationStateChange={(s: WebViewNavigation) => {
          const host = (/^[a-z]+:\/\/([^/?#]+)/i.exec(s.url)?.[1] ?? s.url).replace(/^www\./, '');
          setNav({ back: s.canGoBack, loading: s.loading, host });
        }}
        onMessage={onMessage}
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: t.bg }}
        startInLoadingState
        renderLoading={() => (
          <View style={{ ...StyleFill, alignItems: 'center', justifyContent: 'center', backgroundColor: t.bg }}>
            <ActivityIndicator color={t.accent} />
          </View>
        )}
        onError={() => setUrl(`https://duckduckgo.com/?q=${encodeURIComponent(q ?? '')}`)}
      />

      {/* Bottom action */}
      <View style={{ padding: space(4), paddingBottom: insets.bottom + space(3), gap: space(2), borderTopWidth: 1, borderColor: t.border, backgroundColor: t.bg }}>
        <Text style={{ color: t.muted, fontSize: 12.5, textAlign: 'center' }}>
          Open a lyrics page, then tap below. Tip: long-press to select just the lyrics for a cleaner result.
        </Text>
        <Button
          label="Use lyrics from this page"
          icon="arrow-down-circle"
          loading={grabbing}
          onPress={() => {
            setGrabbing(true);
            web.current?.injectJavaScript(GRAB);
            setTimeout(() => setGrabbing(false), 6000);
          }}
        />
      </View>

      {/* Review sheet */}
      <Modal visible={draft !== null} animationType="slide" onRequestClose={() => setDraft(null)}>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + space(2) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(2), gap: space(1) }}>
            <IconButton icon="close" label="Back to page" onPress={() => setDraft(null)} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.text, fontFamily: F[800], fontSize: 17 }}>Check the lyrics</Text>
              <Text style={{ color: t.muted, fontSize: 12.5 }} numberOfLines={1}>
                for {song?.title ?? 'this song'} · from {nav.host}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space(2), paddingHorizontal: space(5), paddingTop: space(3) }}>
            <Tag text={fromSelection ? 'Your selection' : 'Auto-extracted'} color={t.lilac} soft={t.lilacSoft} />
            <Tag text={draft && isSyncedText(draft) ? 'Synced' : 'Plain'} />
          </View>
          <Text style={{ color: t.muted, fontSize: 13, paddingHorizontal: space(5), paddingTop: space(2) }}>
            Remove anything that isn’t lyrics (headings, ads, credits) before saving.
          </Text>
          <TextInput
            value={draft ?? ''}
            onChangeText={setDraft}
            multiline
            textAlignVertical="top"
            style={{ flex: 1, color: t.text, fontSize: 15.5, lineHeight: 23, margin: space(4), padding: space(4), backgroundColor: t.surface, borderRadius: radius.md, borderWidth: 1, borderColor: t.border }}
          />
          <View style={{ flexDirection: 'row', gap: space(2), paddingHorizontal: space(4), paddingBottom: insets.bottom + space(4) }}>
            <Button style={{ flex: 1 }} variant="secondary" label="Try another page" onPress={() => setDraft(null)} />
            <Button
              style={{ flex: 1.3 }}
              label="Save lyrics"
              icon="download-outline"
              loading={saving}
              disabled={!draft?.trim()}
              onPress={() => doSave(overwriteDefault)}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const StyleFill = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
