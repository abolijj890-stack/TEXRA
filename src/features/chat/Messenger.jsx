import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import './messenger.css';

function formatTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function initials(name = '') {
  return name.trim().slice(0, 1) || 'T';
}

export default function Messenger({ session }) {
  const user = session.user;
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [loadingChats, setLoadingChats] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const activeChat = chats.find(chat => chat.id === activeId) || null;
  const visibleChats = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return chats.filter(chat => !normalized || chat.name.toLocaleLowerCase().includes(normalized) || (chat.preview || '').toLocaleLowerCase().includes(normalized));
  }, [chats, query]);

  const loadChats = useCallback(async () => {
    setLoadingChats(true);
    setError('');
    try {
      const { data: memberships, error: memberError } = await supabase
        .from('conversation_members')
        .select('conversation_id,last_read_at')
        .eq('user_id', user.id);
      if (memberError) throw memberError;

      const ids = [...new Set((memberships || []).map(row => row.conversation_id).filter(Boolean))];
      if (!ids.length) {
        setChats([]);
        setActiveId(null);
        return;
      }

      const { data: conversations, error: conversationError } = await supabase
        .from('conversations')
        .select('id,title,conversation_type,created_at,avatar_url,has_messages')
        .in('id', ids)
        .order('created_at', { ascending: false });
      if (conversationError) throw conversationError;

      const valid = conversations || [];
      const conversationIds = valid.map(row => row.id);
      const { data: members, error: membersError } = await supabase
        .from('conversation_members')
        .select('conversation_id,user_id')
        .in('conversation_id', conversationIds);
      if (membersError) throw membersError;

      const otherUserIds = [...new Set(valid
        .filter(row => row.conversation_type === 'personal')
        .map(row => (members || []).find(member => member.conversation_id === row.id && member.user_id !== user.id)?.user_id)
        .filter(Boolean))];

      const { data: profiles, error: profilesError } = otherUserIds.length
        ? await supabase.from('texra_profiles').select('user_id,display_name,username,avatar_url').in('user_id', otherUserIds)
        : { data: [], error: null };
      if (profilesError) throw profilesError;

      const profileMap = new Map((profiles || []).map(profile => [profile.user_id, profile]));
      const latestResults = await Promise.all(valid.map(async conversation => {
        const result = await supabase.from('messages')
          .select('body,created_at')
          .eq('conversation_id', conversation.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (result.error) throw result.error;
        return [conversation.id, result.data];
      }));
      const latestMap = new Map(latestResults);
      const readMap = new Map((memberships || []).map(row => [row.conversation_id, row.last_read_at]));

      const next = valid.map(row => {
        const otherId = (members || []).find(member => member.conversation_id === row.id && member.user_id !== user.id)?.user_id;
        const profile = otherId ? profileMap.get(otherId) : null;
        const type = row.conversation_type === 'personal' ? 'personal' : row.conversation_type === 'channel' ? 'channels' : 'groups';
        const last = latestMap.get(row.id);
        return {
          id: row.id,
          name: type === 'personal' ? (profile?.display_name || profile?.username || 'کاربر TEXRA') : (row.title || 'گفتگوی جدید'),
          type,
          otherUserId: otherId || null,
          avatar: profile?.avatar_url || row.avatar_url || '',
          preview: last?.body || 'هنوز پیامی ارسال نشده',
          time: last?.created_at || row.created_at,
          lastReadAt: readMap.get(row.id) || null,
          hasMessages: Boolean(row.has_messages || last),
        };
      });
      setChats(next);
      setActiveId(current => current && next.some(chat => chat.id === current) ? current : null);
    } catch (loadError) {
      setError(loadError?.message || 'دریافت گفتگوها ناموفق بود.');
    } finally {
      setLoadingChats(false);
    }
  }, [user.id]);

  const loadMessages = useCallback(async (conversationId) => {
    if (!conversationId) return;
    setLoadingMessages(true);
    setError('');
    try {
      const { data, error: messageError } = await supabase
        .from('messages')
        .select('id,conversation_id,sender_id,body,created_at,message_type,media_url,media_name,reply_to,edited_at,forwarded_from,deleted_for_all_at')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })
        .limit(300);
      if (messageError) throw messageError;
      setMessages((data || []).filter(message => !message.deleted_for_all_at));
      await supabase.rpc('texra_mark_conversation_read', { p_conversation_id: conversationId });
      setChats(current => current.map(chat => chat.id === conversationId
        ? { ...chat, preview: data?.filter(message => !message.deleted_for_all_at).at(-1)?.body || 'هنوز پیامی ارسال نشده' }
        : chat));
    } catch (loadError) {
      setError(loadError?.message || 'دریافت پیام‌ها ناموفق بود.');
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => { loadChats(); }, [loadChats]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return undefined;
    }
    loadMessages(activeId);
    const channel = supabase.channel('texra-react-messages-' + activeId)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'messages',
        filter: 'conversation_id=eq.' + activeId,
      }, payload => {
        if (payload.eventType === 'INSERT') {
          setMessages(current => current.some(message => message.id === payload.new.id) ? current : [...current, payload.new]);
          setChats(current => current.map(chat => chat.id === activeId
            ? { ...chat, preview: payload.new.body || 'رسانه', time: payload.new.created_at }
            : chat));
        } else if (payload.eventType === 'UPDATE') {
          setMessages(current => current.map(message => message.id === payload.new.id ? payload.new : message).filter(message => !message.deleted_for_all_at));
        } else if (payload.eventType === 'DELETE') {
          setMessages(current => current.filter(message => message.id !== payload.old.id));
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeId, loadMessages]);

  async function sendMessage(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !activeId || sending) return;
    setSending(true);
    setError('');
    try {
      const { error: sendError } = await supabase.from('messages').insert({
        conversation_id: activeId,
        sender_id: user.id,
        body,
        message_type: 'text',
      });
      if (sendError) throw sendError;
      setDraft('');
    } catch (sendError) {
      setError(sendError?.message || 'ارسال پیام انجام نشد.');
    } finally {
      setSending(false);
    }
  }

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) setError(signOutError.message);
  }

  function selectChat(chat) {
    setActiveId(chat.id);
    setMobileChatOpen(true);
  }

  return (
    <main className={`texra-messenger ${mobileChatOpen ? 'mobile-chat-open' : ''}`} dir="rtl">
      <aside className="tm-sidebar">
        <header className="tm-brand-row">
          <div className="tm-brand-mark">T</div>
          <div><strong>TEXRA</strong><small>THE FUTURE OF CONNECTION</small></div>
          <button className="tm-icon-button" onClick={signOut} title="خروج از حساب" aria-label="خروج">↪</button>
        </header>
        <div className="tm-search-wrap">
          <span>⌕</span>
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="جستجو در گفتگوها..." aria-label="جستجوی گفتگوها" />
        </div>
        <div className="tm-list-heading"><strong>گفتگوها</strong><button onClick={loadChats} disabled={loadingChats} title="بروزرسانی">↻</button></div>
        <section className="tm-chat-list">
          {loadingChats ? <div className="tm-empty">در حال دریافت گفتگوها...</div> : visibleChats.length ? visibleChats.map(chat => (
            <button key={chat.id} className={`tm-chat-item ${chat.id === activeId ? 'active' : ''}`} onClick={() => selectChat(chat)}>
              <span className="tm-avatar">{chat.avatar ? <img src={chat.avatar} alt="" /> : initials(chat.name)}</span>
              <span className="tm-chat-copy"><strong>{chat.name}</strong><small>{chat.preview}</small></span>
              <time>{formatTime(chat.time)}</time>
            </button>
          )) : <div className="tm-empty">{chats.length ? 'گفتگویی با این جستجو پیدا نشد.' : 'هنوز گفتگویی نداری.'}</div>}
        </section>
        <footer className="tm-account"><span className="tm-avatar">{initials(user.user_metadata?.display_name || user.email)}</span><span><strong>{user.user_metadata?.display_name || user.email?.split('@')[0] || 'کاربر TEXRA'}</strong><small>{user.email}</small></span></footer>
      </aside>

      <section className="tm-chat-panel">
        {activeChat ? <>
          <header className="tm-chat-header">
            <button className="tm-back-button" onClick={() => setMobileChatOpen(false)} aria-label="بازگشت به گفتگوها">‹</button>
            <span className="tm-avatar">{activeChat.avatar ? <img src={activeChat.avatar} alt="" /> : initials(activeChat.name)}</span>
            <div><strong>{activeChat.name}</strong><small>{activeChat.type === 'groups' ? 'گروه TEXRA' : activeChat.type === 'channels' ? 'کانال TEXRA' : 'گفتگوی خصوصی'}</small></div>
          </header>
          <div className="tm-messages" aria-live="polite">
            {loadingMessages && !messages.length ? <div className="tm-empty">در حال بارگذاری پیام‌ها...</div> : null}
            {!loadingMessages && !messages.length ? <div className="tm-empty tm-welcome">هنوز پیامی در این گفتگو نیست.<small>اولین پیام را ارسال کن.</small></div> : null}
            {messages.map(message => (
              <article key={message.id} className={`tm-bubble ${message.sender_id === user.id ? 'outgoing' : 'incoming'}`}>
                {message.reply_to ? <small className="tm-reply-label">پاسخ به پیام قبلی</small> : null}
                {message.media_url ? <a href={message.media_url} target="_blank" rel="noreferrer">📎 {message.media_name || 'فایل پیوست'}</a> : <p>{message.body}</p>}
                <time>{formatTime(message.created_at)}{message.edited_at ? ' · ویرایش‌شده' : ''}</time>
              </article>
            ))}
          </div>
          <form className="tm-composer" onSubmit={sendMessage}>
            <input value={draft} onChange={event => setDraft(event.target.value)} placeholder="پیامت را بنویس..." aria-label="متن پیام" />
            <button type="submit" disabled={!draft.trim() || sending}>{sending ? '…' : '➤'}</button>
          </form>
        </> : <div className="tm-empty-state"><div className="tm-empty-logo">T</div><h2>به TEXRA خوش آمدی</h2><p>برای شروع، یکی از گفتگوها را انتخاب کن.</p></div>}
      </section>
      {error ? <div className="tm-error" role="alert">{error}<button onClick={() => setError('')}>×</button></div> : null}
    </main>
  );
}
