import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './src/supabase';
import LoginScreen from './src/LoginScreen';

type Screen = 'chats' | 'contacts' | 'settings' | 'profile';
type Chat = { id: string; title: string; kind: 'personal' | 'groups' | 'channels'; avatar?: string | null; preview: string; time: string; otherUserId?: string | null; unread: number };
type Message = { id: string; body: string | null; sender_id: string; created_at: string };

const blue = '#1685df';
const palette = {
  light: { bg: '#e9efff', surface: 'rgba(255,255,255,0.76)', surface2: 'rgba(255,255,255,0.48)', text: '#17263b', muted: '#78869d', line: 'rgba(255,255,255,0.55)', accent: blue, mine: '#d9f0ff' },
  dark: { bg: '#081326', surface: 'rgba(18,29,52,0.92)', surface2: 'rgba(34,49,78,0.78)', text: '#f2f5ff', muted: '#a0acc5', line: 'rgba(135,157,197,0.17)', accent: '#1685ed', mine: '#174d69' },
};

// زمان پیام عمداً فقط ساعت و دقیقه است؛ ثانیه نمایش داده نمی‌شود.
const faTime = (value: string) => new Date(value).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false });

export default function App() { return <AppContent />; }

function AppContent() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState<Screen>('chats');
  const [dark, setDark] = useState(true);
  const [profileName, setProfileName] = useState('کاربر TEXRA');
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChat, setActiveChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const c = dark ? palette.dark : palette.light;

  const loadChats = useCallback(async (userId: string) => {
    const { data: memberships, error: memberError } = await supabase.from('conversation_members').select('conversation_id').eq('user_id', userId);
    if (memberError) { Alert.alert('خطا در دریافت گفتگوها', memberError.message); return; }
    const ids = (memberships || []).map(x => x.conversation_id).filter(Boolean);
    if (!ids.length) { setChats([]); return; }
    const { data: rows, error } = await supabase.from('conversations').select('id,title,conversation_type,avatar_url,created_at').in('id', ids).order('created_at', { ascending: false });
    if (error) { Alert.alert('خطا در فهرست گفتگوها', error.message); return; }
    const conversationIds = (rows || []).map(x => x.id);
    const [{ data: members }, latestResults, { data: unreadRows }] = await Promise.all([
      supabase.from('conversation_members').select('conversation_id,user_id').in('conversation_id', conversationIds),
      Promise.all(conversationIds.map(async id => {
        const result = await supabase.from('messages').select('conversation_id,body,created_at').eq('conversation_id', id).order('created_at', { ascending: false }).limit(1);
        return result.data?.[0] || null;
      })),
      supabase.rpc('texra_unread_counts'),
    ]);
    const memberMap = new Map<string, string[]>();
    (members || []).forEach(m => memberMap.set(m.conversation_id, [...(memberMap.get(m.conversation_id) || []), m.user_id]));
    const otherIds = [...new Set((rows || []).filter(r => r.conversation_type === 'personal').map(r => (memberMap.get(r.id) || []).find(id => id !== userId)).filter(Boolean))] as string[];
    const { data: profiles } = otherIds.length ? await supabase.from('texra_profiles').select('user_id,display_name,username,avatar_url').in('user_id', otherIds) : { data: [] as any[] };
    const profileMap = new Map((profiles || []).map(p => [p.user_id, p]));
    const unreadMap = new Map((unreadRows || []).map((r: any) => [r.conversation_id, Number(r.unread_count) || 0]));
    const latestMap = new Map((latestResults.filter(Boolean) as any[]).map(m => [m.conversation_id, m]));
    const result: Chat[] = (rows || []).map(row => {
      const kind = row.conversation_type === 'personal' ? 'personal' : row.conversation_type === 'channel' ? 'channels' : 'groups';
      const other = (memberMap.get(row.id) || []).find(id => id !== userId);
      const profile = other ? profileMap.get(other) : null;
      const last: any = latestMap.get(row.id);
      return {
        id: row.id,
        title: kind === 'personal' ? (profile?.display_name || profile?.username || 'کاربر TEXRA') : (row.title || (kind === 'channels' ? 'کانال بدون نام' : 'گروه جدید')),
        kind, avatar: kind === 'personal' ? profile?.avatar_url : row.avatar_url,
        preview: last?.body || 'هنوز پیامی ارسال نشده',
        time: last?.created_at ? faTime(last.created_at) : '',
        otherUserId: other || null, unread: unreadMap.get(row.id) || 0,
      };
    });
    setChats(result);
  }, []);

  const loadMessages = useCallback(async (chat: Chat) => {
    setChatLoading(true);
    const { data, error } = await supabase.from('messages').select('id,body,sender_id,created_at').eq('conversation_id', chat.id).order('created_at', { ascending: true }).limit(500);
    setChatLoading(false);
    if (error) { Alert.alert('خطا در دریافت پیام‌ها', error.message); return; }
    setMessages((data || []) as Message[]);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session?.user) {
        const { data: profile } = await supabase.from('texra_profiles').select('display_name').eq('user_id', data.session.user.id).maybeSingle();
        if (profile?.display_name) setProfileName(profile.display_name);
        await loadChats(data.session.user.id);
      }
      if (alive) setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next?.user) loadChats(next.user.id);
      else { setChats([]); setActiveChat(null); setMessages([]); }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, [loadChats]);

  useEffect(() => { if (activeChat && session?.user) loadMessages(activeChat); }, [activeChat?.id, session?.user?.id, loadMessages]);

  useEffect(() => {
    if (!activeChat || !session?.user) return;
    const channel = supabase.channel(`native-chat-${activeChat.id}`).on('postgres_changes', {
      event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${activeChat.id}`,
    }, async () => {
      await loadMessages(activeChat);
      await loadChats(session.user.id);
    }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [activeChat?.id, session?.user?.id, loadMessages, loadChats]);

  const visibleChats = useMemo(() => chats.filter(chat =>
    chat.title.toLowerCase().includes(search.trim().toLowerCase()) ||
    chat.preview.toLowerCase().includes(search.trim().toLowerCase())
  ), [chats, search]);

  const sendMessage = async () => {
    const body = draft.trim();
    if (!body || !activeChat || !session?.user || sending) return;
    setSending(true);
    const { error } = await supabase.from('messages').insert({ conversation_id: activeChat.id, sender_id: session.user.id, body });
    setSending(false);
    if (error) { Alert.alert('ارسال پیام ناموفق بود', error.message); return; }
    setDraft('');
    await loadMessages(activeChat);
    await loadChats(session.user.id);
  };

  const tabs: { key: Screen; label: string; icon: string }[] = [
    { key: 'chats', label: 'گفتگوها', icon: '●' },
    { key: 'contacts', label: 'مخاطبین', icon: '♙' },
    { key: 'settings', label: 'تنظیمات', icon: '⚙' },
    { key: 'profile', label: 'پروفایل', icon: '◉' },
  ];

  if (loading) return <View style={[s.center, { backgroundColor: c.bg }]}><ActivityIndicator size="large" color={c.accent}/><Text style={[s.muted, { color: c.muted }]}>در حال آماده‌سازی TEXRA…</Text></View>;

  if (!session) return <LoginScreen />;\n\n  if (activeChat) return <View style={[s.safe, { backgroundColor: c.bg, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0 }]}>
    <StatusBar barStyle="light-content" backgroundColor={dark ? '#081326' : '#e9efff'} />
    <View style={[s.chatHeader, { backgroundColor: c.surface, borderColor: c.line }]}>
      <Pressable onPress={() => { setActiveChat(null); setMessages([]); }} style={s.back}><Text style={{ color: c.accent, fontSize: 27 }}>‹</Text></Pressable>
      <Avatar uri={activeChat.avatar} title={activeChat.title} size={43} c={c}/>
      <View style={{ flex: 1 }}><Text style={[s.chatTitle, { color: c.text }]}>{activeChat.title}</Text><Text style={[s.muted, { color: c.muted }]}>{activeChat.kind === 'personal' ? 'گفتگوی خصوصی' : activeChat.kind === 'groups' ? 'گفتگوی گروهی' : 'کانال'}</Text></View>
    </View>
    <FlatList data={messages} keyExtractor={item => item.id} contentContainerStyle={s.messageList} ListEmptyComponent={<Text style={[s.emptyText, { color: c.muted }]}>{chatLoading ? 'در حال دریافت پیام‌ها…' : 'هنوز پیامی وجود ندارد'}</Text>} renderItem={({ item }) => {
      const mine = item.sender_id === session?.user?.id;
      return <View style={[s.messageBubble, { alignSelf: mine ? 'flex-start' : 'flex-end', backgroundColor: mine ? c.mine : c.surface, borderColor: c.line }]}><Text style={{ color: c.text, fontSize: 14, lineHeight: 23 }}>{item.body || 'پیام چندرسانه‌ای'}</Text><Text style={[s.messageTime, { color: c.muted }]}>{faTime(item.created_at)}</Text></View>;
    }} />
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.composer, { backgroundColor: c.surface, borderColor: c.line }]}>
        <TextInput value={draft} onChangeText={setDraft} placeholder="پیام بنویسید..." placeholderTextColor={c.muted} multiline style={[s.messageInput, { color: c.text }]} />
        <Pressable onPress={sendMessage} disabled={!draft.trim() || sending} style={[s.send, { backgroundColor: c.accent, opacity: !draft.trim() || sending ? .5 : 1 }]}><Text style={{ color: '#fff', fontWeight: '800' }}>{sending ? '…' : '➤'}</Text></Pressable>
      </View>
    </KeyboardAvoidingView>
  </View>;

  return <SafeAreaView style={[s.safe, { backgroundColor: c.bg }]}>
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={c.bg} />
    <View style={s.page}>
      <View style={s.topHeader}>
        <View style={s.brandWrap}>
          <View style={s.logo}><Text style={s.logoText}>T</Text></View>
          <Text style={[s.brand, { color: c.text }]}>TEXRA</Text>
        </View>
        <Pressable onPress={() => setScreen('settings')} hitSlop={10} style={s.more}><Text style={{ color: c.text, fontSize: 25, lineHeight: 27 }}>⋮</Text></Pressable>
      </View>

      {screen === 'chats' && <>
        <View style={[s.searchBox, { backgroundColor: c.surface2, borderColor: c.line }]}>
          <Text style={[s.searchIcon, { color: c.muted }]}>⌕</Text>
          <TextInput value={search} onChangeText={setSearch} placeholder="جستجوی گفتگوها" placeholderTextColor={c.muted} style={[s.searchInput, { color: c.text }]} />
        </View>
        {session ? <FlatList data={visibleChats} keyExtractor={item => item.id} contentContainerStyle={s.chatList} showsVerticalScrollIndicator={false}
          ListEmptyComponent={<View style={s.empty}><Text style={[s.emptyIcon, { color: c.accent }]}>✉</Text><Text style={[s.sectionTitle, { color: c.text }]}>هنوز گفتگویی نداری</Text><Text style={[s.muted, { color: c.muted, textAlign: 'center' }]}>گفتگوها، گروه‌ها و کانال‌هایی که به آن‌ها دسترسی داری اینجا نمایش داده می‌شوند.</Text></View>}
          renderItem={({ item }) => <Pressable onPress={() => setActiveChat(item)} style={[s.chatRow, { backgroundColor: c.surface, borderColor: c.line }]}>
            <Avatar uri={item.avatar} title={item.title} size={54} c={c}/>
            <View style={s.chatInfo}>
              <View style={s.chatRowTop}>
                <Text style={[s.chatTitle, { color: c.text }]} numberOfLines={1}>{item.title}</Text>
                <Text style={[s.time, { color: c.muted }]}>{item.time}</Text>
              </View>
              <View style={s.previewRow}>
                <Text style={[s.preview, { color: c.muted }]} numberOfLines={1}>{item.preview}</Text>
                {item.unread > 0 && <View style={[s.unread, { backgroundColor: c.accent }]}><Text style={{ color: '#fff', fontSize: 10 }}>{item.unread}</Text></View>}
              </View>
            </View>
          </Pressable>} /> : <View style={s.empty}><Text style={[s.emptyIcon, { color: c.accent }]}>✉</Text><Text style={[s.sectionTitle, { color: c.text }]}>گفتگوهای TEXRA</Text><Text style={[s.muted, { color: c.muted, textAlign: 'center' }]}>برای نمایش گفتگوهای حساب، ابتدا وارد شوید.</Text></View>}
        <Pressable onPress={() => setScreen('contacts')} style={[s.compose, { backgroundColor: c.accent }]}><Text style={s.composeText}>✎</Text></Pressable>
      </>}
      {screen === 'contacts' && <View style={s.empty}><Text style={[s.emptyIcon, { color: c.accent }]}>♙</Text><Text style={[s.sectionTitle, { color: c.text }]}>مخاطبین</Text><Text style={[s.muted, { color: c.muted, textAlign: 'center' }]}>این بخش در حال آماده‌سازی است.</Text></View>}
      {screen === 'settings' && <View style={s.content}><Text style={[s.sectionTitle, { color: c.text }]}>تنظیمات</Text><View style={[s.panel, { backgroundColor: c.surface, borderColor: c.line }]}><Pressable onPress={() => setDark(!dark)} style={s.settingRow}><Text style={{ color: c.text }}>حالت نمایش</Text><Text style={{ color: c.accent, fontWeight: '700' }}>{dark ? 'تاریک · تغییر به روشن' : 'روشن · تغییر به تاریک'}</Text></Pressable><View style={s.settingRow}><Text style={{ color: c.text }}>حساب</Text><Text style={{ color: c.muted }}>{session?.user?.email || 'بدون ورود'}</Text></View></View></View>}
      {screen === 'profile' && <View style={s.content}><View style={[s.panel, { backgroundColor: c.surface, borderColor: c.line, alignItems: 'center' }]}><Avatar title={profileName} size={76} c={c}/><Text style={[s.sectionTitle, { color: c.text, marginTop: 12 }]}>{profileName}</Text><Text style={{ color: c.muted }}>{session?.user?.email || 'بدون ورود'}</Text></View></View>}
      <View style={[s.nav, { backgroundColor: c.surface, borderColor: c.line }]}>{tabs.map(t => <Pressable key={t.key} onPress={() => setScreen(t.key)} style={s.navItem}><Text style={{ fontSize: 21, color: screen === t.key ? c.accent : c.muted }}>{t.icon}</Text><Text style={{ fontSize: 10, fontWeight: screen === t.key ? '800' : '500', color: screen === t.key ? c.accent : c.muted }}>{t.label}</Text></Pressable>)}</View>
    </View>
  </SafeAreaView>;
}

function Avatar({ uri, title, size, c }: { uri?: string | null; title: string; size: number; c: typeof palette.dark | typeof palette.light }) {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface2 }} />;
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.accent, fontSize: size * .42, fontWeight: '800' }}>{title.slice(0, 1)}</Text></View>;
}

const s = StyleSheet.create({
  safe: { flex: 1 }, page: { flex: 1, paddingHorizontal: 13, paddingTop: 5 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22 },
  topHeader: { height: 66, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  brandWrap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#087be8', alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#fff', fontSize: 35, fontWeight: '900', lineHeight: 40, fontStyle: 'italic' },
  brand: { fontSize: 22, fontWeight: '900', letterSpacing: 1.2 },
  more: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  searchBox: { height: 53, borderRadius: 20, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, marginBottom: 13 },
  searchIcon: { fontSize: 25, width: 30, textAlign: 'left' },
  searchInput: { flex: 1, textAlign: 'right', fontSize: 14, paddingVertical: 0 },
  chatList: { paddingBottom: 92, gap: 7 },
  chatRow: { minHeight: 79, borderWidth: 1, borderRadius: 22, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 11 },
  chatInfo: { flex: 1, minWidth: 0, gap: 6 },
  chatRowTop: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  chatTitle: { fontSize: 14, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  time: { fontSize: 10, minWidth: 42, textAlign: 'left' },
  previewRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  preview: { flex: 1, textAlign: 'right', fontSize: 12 },
  unread: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, paddingBottom: 45, gap: 8 },
  emptyIcon: { fontSize: 42, marginBottom: 7 }, sectionTitle: { fontSize: 18, fontWeight: '800', marginBottom: 3 },
  nav: { position: 'absolute', bottom: 7, left: 0, right: 0, minHeight: 68, borderWidth: 1, borderRadius: 23, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 5, paddingVertical: 4 },
  navItem: { flex: 1, minHeight: 56, borderRadius: 17, alignItems: 'center', justifyContent: 'center', gap: 3 },
  compose: { position: 'absolute', bottom: 88, right: 10, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 5 },
  composeText: { color: '#fff', fontSize: 27, fontWeight: '600', marginTop: -3 },
  content: { flex: 1, padding: 8 }, panel: { padding: 17, borderWidth: 1, borderRadius: 20, marginTop: 13 },
  settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 15 },
  muted: { fontSize: 12, marginTop: 4, lineHeight: 20 },
  chatHeader: { minHeight: 67, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 9, borderBottomWidth: 1 },
  back: { width: 34, alignItems: 'center' },
  messageList: { padding: 12, flexGrow: 1, justifyContent: 'flex-end', gap: 8 },
  messageBubble: { maxWidth: '84%', paddingHorizontal: 13, paddingVertical: 9, borderRadius: 16, borderWidth: 1 },
  messageTime: { fontSize: 9, textAlign: 'left', marginTop: 4 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, margin: 10, padding: 7, borderWidth: 1, borderRadius: 18 },
  messageInput: { flex: 1, minHeight: 42, maxHeight: 110, textAlign: 'right', paddingHorizontal: 10, paddingTop: 10 },
  send: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', marginTop: 35, fontSize: 13 },
});
