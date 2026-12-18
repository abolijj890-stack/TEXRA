import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StatusBar, StyleSheet, Text, TextInput, View, Image } from 'react-native';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './src/supabase';

type Screen = 'chats' | 'contacts' | 'settings' | 'profile';
type Chat = { id: string; title: string; kind: 'personal' | 'groups' | 'channels'; avatar?: string | null; preview: string; time: string; sortAt?: string; otherUserId?: string | null; unread: number; presenceLabel?: string };
type Message = { id: string; body: string | null; sender_id: string; created_at: string };
const blue = '#1685df';
const palette = {
  light: { bg: '#f3f7fc', surface: '#ffffff', surface2: '#edf4fb', text: '#193650', muted: '#8296aa', line: '#e1eaf3', accent: blue, bubble: '#e7f2fc', mine: '#d9f0ff' },
  dark: { bg: '#0e1621', surface: '#17212b', surface2: '#202d3a', text: '#f1f5f9', muted: '#91a0ae', line: '#2b3947', accent: '#24a1de', bubble: '#202d3a', mine: '#174d69' },
};

const faTime = (value: string) => new Date(value).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
const lastSeenLabel = (value?: string | null) => {
  if (!value) return 'آخرین بازدید نامشخص';
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  if (elapsed < 2 * 60 * 1000) return 'آنلاین';
  if (elapsed < 60 * 60 * 1000) return `آخرین بازدید ${Math.max(1, Math.floor(elapsed / 60000))} دقیقه پیش`;
  if (elapsed < 24 * 60 * 60 * 1000) return `آخرین بازدید ${Math.floor(elapsed / 3600000)} ساعت پیش`;
  return `آخرین بازدید ${new Date(value).toLocaleDateString('fa-IR')}`;
};

export default function App() { return <AppContent />; }

function AppContent() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState<Screen>('chats');
  const [dark, setDark] = useState(false);
  const [profileName, setProfileName] = useState('کاربر TEXRA');
  const [profileAvatar, setProfileAvatar] = useState<string | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChat, setActiveChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'groups' | 'channels'>('all');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [activePresenceLabel, setActivePresenceLabel] = useState('');
  const [otherReadAt, setOtherReadAt] = useState<string | null>(null);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(false);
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
    const { data: presenceRows } = otherIds.length ? await supabase.from('texra_user_presence').select('user_id,last_seen_at').in('user_id', otherIds) : { data: [] as any[] };
    const presenceMap = new Map((presenceRows || []).map(p => [p.user_id, p.last_seen_at]));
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
        sortAt: last?.created_at || row.created_at,
        otherUserId: other || null, unread: unreadMap.get(row.id) || 0,
        presenceLabel: kind === 'personal' && other ? lastSeenLabel(presenceMap.get(other)) : undefined,
      };
    });
    setChats(result.sort((a, b) => new Date(b.sortAt || 0).getTime() - new Date(a.sortAt || 0).getTime()));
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
        const { data: profile } = await supabase.from('texra_profiles').select('display_name,avatar_url').eq('user_id', data.session.user.id).maybeSingle();
        if (profile?.display_name) setProfileName(profile.display_name);
        if (profile?.avatar_url) setProfileAvatar(profile.avatar_url);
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

  useEffect(() => {
    if (!activeChat || !session?.user) return;
    let alive = true;
    const markAndRefreshReadState = async () => {
      await supabase.rpc('texra_mark_conversation_read', { p_conversation_id: activeChat.id });
      const [{ data: members }, { data: enabled }] = await Promise.all([
        supabase.from('conversation_members').select('user_id,last_read_at').eq('conversation_id', activeChat.id),
        supabase.rpc('texra_get_chat_read_receipts_enabled', { p_conversation_id: activeChat.id }),
      ]);
      if (!alive) return;
      const peer = (members || []).find(member => member.user_id !== session.user.id);
      setOtherReadAt(peer?.last_read_at || null);
      setReadReceiptsEnabled(activeChat.kind === 'personal' && enabled === true);
      await loadMessages(activeChat);
      await loadChats(session.user.id);
    };
    void markAndRefreshReadState();
    const timer = setInterval(async () => {
      const [{ data: members }, { data: enabled }] = await Promise.all([
        supabase.from('conversation_members').select('user_id,last_read_at').eq('conversation_id', activeChat.id),
        supabase.rpc('texra_get_chat_read_receipts_enabled', { p_conversation_id: activeChat.id }),
      ]);
      if (!alive) return;
      const peer = (members || []).find(member => member.user_id !== session.user.id);
      setOtherReadAt(peer?.last_read_at || null);
      setReadReceiptsEnabled(activeChat.kind === 'personal' && enabled === true);
    }, 15000);
    return () => { alive = false; clearInterval(timer); };
  }, [activeChat?.id, session?.user?.id, loadMessages, loadChats]);

  // Update chat previews and unread badges while the user is on the chat list.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    const channel = supabase
      .channel(`texra-chat-list-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const incoming = payload.new as Message & { conversation_id: string };
          if (!incoming?.id || !incoming.conversation_id) return;
          setChats(current => {
            if (!current.some(chat => chat.id === incoming.conversation_id)) return current;
            const isOpen = activeChat?.id === incoming.conversation_id;
            const updated = current.map(chat => chat.id === incoming.conversation_id
              ? {
                  ...chat,
                  preview: incoming.body || 'پیام چندرسانه‌ای',
                  time: faTime(incoming.created_at),
                  sortAt: incoming.created_at,
                  unread: incoming.sender_id === userId || isOpen ? chat.unread : chat.unread + 1,
                }
              : chat
            );
            return updated.sort((a, b) => new Date(b.sortAt || 0).getTime() - new Date(a.sortAt || 0).getTime());
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [session?.user?.id, activeChat?.id]);

  // Keep the currently open conversation synchronized with new database messages.
  useEffect(() => {
    if (!activeChat?.id) return;
    const channel = supabase
      .channel(`texra-chat-${activeChat.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${activeChat.id}`,
        },
        (payload) => {
          const incoming = payload.new as Message;
          if (!incoming?.id) return;
          setMessages(current => {
            if (current.some(message => message.id === incoming.id)) return current;
            return [...current, incoming].sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
          });
          setChats(current => current.map(chat => chat.id === activeChat.id
            ? { ...chat, preview: incoming.body || 'پیام چندرسانه‌ای', time: faTime(incoming.created_at), unread: 0 }
            : chat
          ));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [activeChat?.id]);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    let mounted = true;
    const touchPresence = async () => {
      if (AppState.currentState !== 'active') return;
      await supabase.from('texra_user_presence').upsert({ user_id: userId, last_seen_at: new Date().toISOString() }, { onConflict: 'user_id' });
    };
    touchPresence();
    const timer = setInterval(touchPresence, 45000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') touchPresence();
      else if (mounted) supabase.from('texra_user_presence').upsert({ user_id: userId, last_seen_at: new Date().toISOString() }, { onConflict: 'user_id' });
    });
    return () => { mounted = false; clearInterval(timer); subscription.remove(); };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!activeChat?.otherUserId) { setActivePresenceLabel(''); return; }
    let alive = true;
    const refresh = async () => {
      const { data } = await supabase.from('texra_user_presence').select('last_seen_at').eq('user_id', activeChat.otherUserId!).maybeSingle();
      if (alive) setActivePresenceLabel(lastSeenLabel(data?.last_seen_at));
    };
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, [activeChat?.otherUserId]);

  const visibleChats = useMemo(() => chats.filter(chat => {
    const matches = chat.title.toLowerCase().includes(search.trim().toLowerCase());
    const matchesFilter = filter === 'all' || (filter === 'unread' ? chat.unread > 0 : chat.kind === filter);
    return matches && matchesFilter;
  }), [chats, search, filter]);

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
    { key: 'chats', label: 'گفتگوها', icon: '▤' },
    { key: 'contacts', label: 'مخاطبین', icon: '♙' },
    { key: 'settings', label: 'تنظیمات', icon: '⚙' },
    { key: 'profile', label: 'پروفایل', icon: '●' },
  ];

  if (loading) return <View style={[s.center, { backgroundColor: c.bg }]}><ActivityIndicator size="large" color={c.accent}/><Text style={[s.muted, { color: c.muted }]}>در حال آماده‌سازی TEXRA…</Text></View>;

  if (activeChat) return <View style={[s.safe, { backgroundColor: c.bg, paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0, paddingBottom: Platform.OS === 'android' ? 26 : 0 }]}>
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} backgroundColor={c.surface} translucent={false} />
    <View style={[s.chatHeader, { backgroundColor: c.surface, borderColor: c.line }]}>
      <Pressable onPress={() => { setActiveChat(null); setMessages([]); }} style={s.back}><Text style={{ color: c.accent, fontSize: 24 }}>‹</Text></Pressable>
      <View style={[s.avatar, { backgroundColor: c.surface2, overflow: 'hidden' }]}>{activeChat.avatar ? <Image source={{ uri: activeChat.avatar }} style={s.avatarImage} /> : <Text style={{ color: c.accent, fontWeight: '800' }}>{activeChat.title.slice(0, 1)}</Text>}</View>
      <View style={{ flex: 1 }}><Text style={[s.chatTitle, { color: c.text }]}>{activeChat.title}</Text><Text style={[s.muted, { color: c.muted }]}>{activeChat.kind === 'personal' ? (activePresenceLabel || 'گفتگوی خصوصی') : activeChat.kind === 'groups' ? 'گفتگوی گروهی' : 'کانال'}</Text></View>
    </View>
    <FlatList data={messages} keyExtractor={item => item.id} contentContainerStyle={s.messageList} ListEmptyComponent={<Text style={[s.emptyText, { color: c.muted }]}>{chatLoading ? 'در حال دریافت پیام‌ها…' : 'هنوز پیامی وجود ندارد'}</Text>} renderItem={({ item }) => {
      const mine = item.sender_id === session?.user?.id;
      const wasRead = mine && readReceiptsEnabled && !!otherReadAt && new Date(otherReadAt).getTime() >= new Date(item.created_at).getTime();\n      return <View style={[s.messageBubble, { alignSelf: mine ? 'flex-end' : 'flex-start', backgroundColor: mine ? c.mine : c.surface, borderColor: c.line }]}><Text style={{ color: c.text, fontSize: 14, lineHeight: 23 }}>{item.body || 'پیام چندرسانه‌ای'}</Text><View style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'flex-start', gap: 4 }}><Text style={[s.messageTime, { color: c.muted }]}>{faTime(item.created_at)}</Text>{mine && <Text style={{ color: wasRead ? '#1685df' : c.muted, fontSize: 12, fontWeight: '800' }}>{wasRead ? '✓✓' : '✓'}</Text>}</View></View>;
    }} />
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.composer, { backgroundColor: c.surface, borderColor: c.line }]}>
        <TextInput value={draft} onChangeText={setDraft} placeholder="پیام بنویسید..." placeholderTextColor={c.muted} multiline style={[s.messageInput, { color: c.text }]} />
        <Pressable onPress={sendMessage} disabled={!draft.trim() || sending} style={[s.send, { backgroundColor: c.accent, opacity: !draft.trim() || sending ? .5 : 1 }]}><Text style={{ color: '#fff', fontWeight: '800' }}>{sending ? '…' : '➤'}</Text></Pressable>
      </View>
    </KeyboardAvoidingView>
  </View>;

  return <SafeAreaView style={[s.safe, { backgroundColor: c.bg }]}>
    <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
    <View style={[s.header, { backgroundColor: c.surface, borderColor: c.line }]}>
      <View><Text style={[s.brand, { color: c.text }]}>TEXRA</Text><Text style={[s.muted, { color: c.muted }]}>{screen === 'chats' ? 'ارتباطاتت، یک‌جا' : screen === 'contacts' ? 'مخاطبین' : screen === 'settings' ? 'تنظیمات' : 'پروفایل'}</Text></View>
      <Pressable onPress={() => setScreen('profile')} style={[s.avatar, { backgroundColor: c.surface2, overflow: 'hidden' }]}>{profileAvatar ? <Image source={{ uri: profileAvatar }} style={s.avatarImage} /> : <Text style={{ color: c.accent, fontWeight: '800' }}>{profileName.slice(0, 1)}</Text>}</Pressable>
    </View>
    {screen === 'chats' && <>
      <View style={s.listTop}>
        <TextInput value={search} onChangeText={setSearch} placeholder="جستجو در گفتگوها..." placeholderTextColor={c.muted} style={[s.search, { backgroundColor: c.surface, color: c.text, borderColor: c.line }]} />
        <View style={s.filters}>{([{key:'all',label:'همه'},{key:'unread',label:'خوانده‌نشده'},{key:'groups',label:'گروه‌ها'},{key:'channels',label:'کانال‌ها'}] as const).map(item => <Pressable key={item.key} onPress={() => setFilter(item.key)} style={[s.filter, { backgroundColor: filter === item.key ? c.accent : c.surface2 }]}><Text style={{ color: filter === item.key ? '#fff' : c.muted, fontSize: 11 }}>{item.label}</Text></Pressable>)}</View>
      </View>
      {session ? <FlatList data={visibleChats} keyExtractor={item => item.id} contentContainerStyle={s.chatList} ListEmptyComponent={<View style={s.empty}><Text style={[s.emptyIcon, { color: c.accent }]}>✉</Text><Text style={[s.sectionTitle, { color: c.text }]}>هنوز گفتگویی نداری</Text><Text style={[s.muted, { color: c.muted, textAlign: 'center' }]}>گفتگوها، گروه‌ها و کانال‌هایی که به آن‌ها دسترسی داری اینجا نمایش داده می‌شوند.</Text></View>} renderItem={({ item }) => <Pressable onPress={() => setActiveChat(item)} style={[s.chatRow, { backgroundColor: c.surface, borderColor: c.line }]}><View style={[s.avatar, { backgroundColor: c.surface2, overflow: 'hidden' }]}>{item.avatar ? <Image source={{ uri: item.avatar }} style={s.avatarImage} /> : <Text style={{ color: c.accent, fontWeight: '800' }}>{item.title.slice(0, 1)}</Text>}</View><View style={{ flex: 1 }}><View style={s.chatRowTop}><Text style={[s.chatTitle, { color: c.text }]} numberOfLines={1}>{item.title}</Text><View style={{ alignItems: 'flex-start' }}><Text style={[s.muted, { color: c.muted, fontSize: 10 }]}>{item.time}</Text>{item.kind === 'personal' && item.presenceLabel === 'آنلاین' && <Text style={{ color: '#20b879', fontSize: 9, marginTop: 2 }}>آنلاین</Text>}</View></View><View style={s.chatRowTop}><Text style={[s.muted, { color: c.muted, flex: 1 }]} numberOfLines={1}>{item.preview}</Text>{item.unread > 0 && <View style={[s.unread, { backgroundColor: c.accent }]}><Text style={{ color: '#fff', fontSize: 10 }}>{item.unread}</Text></View>}</View></View></Pressable>} /> : <View style={s.empty}><Text style={[s.emptyIcon, { color: c.accent }]}>✉</Text><Text style={[s.sectionTitle, { color: c.text }]}>محیط گفتگوهای TEXRA</Text><Text style={[s.muted, { color: c.muted, textAlign: 'center' }]}>صفحهٔ ورود فعلاً طبق درخواستت نمایش داده نمی‌شود. برای دیدن گفتگوهای حساب، بعداً ورود را دوباره فعال می‌کنیم.</Text></View>}
    </>}
    {screen === 'contacts' && <View style={s.empty}><Text style={[s.emptyIcon, { color: c.accent }]}>♙</Text><Text style={[s.sectionTitle, { color: c.text }]}>مخاطبین</Text><Text style={[s.muted, { color: c.muted, textAlign: 'center' }]}>بخش مخاطبین در مرحلهٔ انتقال از نسخهٔ وب است.</Text></View>}
    {screen === 'settings' && <View style={s.content}><Text style={[s.sectionTitle, { color: c.text }]}>ظاهر برنامه</Text><View style={[s.panel, { backgroundColor: c.surface, borderColor: c.line }]}><Pressable onPress={() => setDark(!dark)} style={s.settingRow}><Text style={{ color: c.text }}>حالت نمایش</Text><Text style={{ color: c.accent, fontWeight: '700' }}>{dark ? 'تاریک' : 'روشن'} · تغییر</Text></Pressable><View style={s.settingRow}><Text style={{ color: c.text }}>حساب</Text><Text style={{ color: c.muted }}>{session?.user?.email || 'بدون ورود'}</Text></View></View></View>}
    {screen === 'profile' && <View style={s.content}><View style={[s.panel, { backgroundColor: c.surface, borderColor: c.line, alignItems: 'center' }]}><View style={[s.avatar, { width: 76, height: 76, borderRadius: 38, backgroundColor: c.surface2, overflow: 'hidden' }]}>{profileAvatar ? <Image source={{ uri: profileAvatar }} style={s.avatarImage} /> : <Text style={{ color: c.accent, fontSize: 28, fontWeight: '800' }}>{profileName.slice(0, 1)}</Text>}</View><Text style={[s.sectionTitle, { color: c.text }]}>{profileName}</Text><Text style={{ color: c.muted }}>{session?.user?.email || 'بدون ورود · حالت پیش‌نمایش'}</Text></View></View>}
    <View style={[s.nav, { backgroundColor: c.surface, borderColor: c.line }]}>{tabs.map(t => <Pressable key={t.key} onPress={() => setScreen(t.key)} style={[s.navItem, screen === t.key && { backgroundColor: c.surface2 }]}><Text style={{ fontSize: 19, color: screen === t.key ? c.accent : c.muted }}>{t.icon}</Text><Text style={{ fontSize: 10, color: screen === t.key ? c.accent : c.muted }}>{t.label}</Text></Pressable>)}</View>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  safe: { flex: 1 }, center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22 },
  header: { minHeight: 78, paddingHorizontal: 18, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth },
  brand: { fontSize: 21, fontWeight: '900', letterSpacing: 1.5 }, muted: { fontSize: 12, marginTop: 4, lineHeight: 20 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: '100%', height: '100%', borderRadius: 999 },
  listTop: { paddingHorizontal: 14, paddingTop: 13, paddingBottom: 8 }, search: { height: 46, borderWidth: 1, borderRadius: 15, paddingHorizontal: 14, textAlign: 'right', writingDirection: 'rtl', fontSize: 13 },
  filters: { flexDirection: 'row-reverse', gap: 7, marginTop: 11, justifyContent: 'flex-start' }, filter: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18 },
  chatList: { paddingHorizontal: 12, paddingBottom: 16 }, chatRow: { minHeight: 76, flexDirection: 'row-reverse', alignItems: 'center', gap: 11, padding: 11, borderWidth: 1, borderRadius: 17, marginBottom: 8 },
  chatRowTop: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, chatTitle: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  unread: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, paddingBottom: 45, gap: 8 }, emptyIcon: { fontSize: 42, marginBottom: 7 }, sectionTitle: { fontSize: 18, fontWeight: '800', marginBottom: 3 },
  nav: { minHeight: 70, marginHorizontal: 13, marginBottom: 7, borderWidth: 1, borderRadius: 22, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-around', padding: 5 },
  navItem: { flex: 1, minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 3 },
  content: { flex: 1, padding: 16 }, panel: { padding: 17, borderWidth: 1, borderRadius: 18, marginTop: 13 }, settingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 15 },
  chatHeader: { minHeight: 70, paddingHorizontal: 10, flexDirection: 'row-reverse', alignItems: 'center', gap: 9, borderBottomWidth: 1 }, back: { width: 34, alignItems: 'center' },
  messageList: { padding: 12, flexGrow: 1, justifyContent: 'flex-end', gap: 8 }, messageBubble: { maxWidth: '84%', paddingHorizontal: 13, paddingVertical: 9, borderRadius: 16, borderWidth: 1 },
  messageTime: { fontSize: 9, textAlign: 'left', marginTop: 4 }, composer: { flexDirection: 'row-reverse', alignItems: 'flex-end', gap: 8, margin: 10, padding: 7, borderWidth: 1, borderRadius: 18 },
  messageInput: { flex: 1, minHeight: 42, maxHeight: 110, textAlign: 'right', writingDirection: 'rtl', paddingHorizontal: 10, paddingTop: 10 }, send: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', marginTop: 35, fontSize: 13 },
});
