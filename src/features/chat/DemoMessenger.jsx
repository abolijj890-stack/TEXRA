import React, { useMemo, useState } from 'react';
import './messenger.css';

const initialChats = [
  { id: 'general', name: 'گفتگوی آزمایشی', type: 'گفتگوی خصوصی', preview: 'به محیط آزمایشی TEXRA خوش آمدی.', time: '۲۰:۱۵', avatar: 'T' },
  { id: 'channel', name: 'کانال TEXRA', type: 'کانال', preview: 'اینجا نمای کانال را بررسی می‌کنیم.', time: '۱۹:۴۲', avatar: 'T' },
  { id: 'team', name: 'تیم توسعه', type: 'گروه', preview: 'نسخه آزمایشی رابط کاربری آماده است.', time: '۱۸:۳۰', avatar: 'ت' },
];

const initialMessages = {
  general: [
    { id: 1, sender_id: 'other', body: 'به محیط آزمایشی TEXRA خوش آمدی! 👋', created_at: new Date(Date.now() - 600000).toISOString() },
    { id: 2, sender_id: 'demo', body: 'اینجا می‌توانی ظاهر گفتگو و ارسال پیام را بررسی کنی.', created_at: new Date(Date.now() - 300000).toISOString() },
  ],
  channel: [
    { id: 3, sender_id: 'other', body: 'این یک کانال نمونه برای تست رابط کاربری است.', created_at: new Date(Date.now() - 900000).toISOString() },
  ],
  team: [
    { id: 4, sender_id: 'other', body: 'بخش‌های بعدی TEXRA به‌مرور اضافه می‌شوند.', created_at: new Date(Date.now() - 1200000).toISOString() },
  ],
};

function time(value) {
  return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

export default function DemoMessenger() {
  const [chats, setChats] = useState(initialChats);
  const [activeId, setActiveId] = useState('general');
  const [messages, setMessages] = useState(initialMessages);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const activeChat = chats.find(chat => chat.id === activeId);
  const visibleChats = useMemo(() => chats.filter(chat => chat.name.includes(query.trim())), [chats, query]);
  const activeMessages = messages[activeId] || [];

  function sendMessage(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    const message = { id: Date.now(), sender_id: 'demo', body, created_at: new Date().toISOString() };
    setMessages(current => ({ ...current, [activeId]: [...(current[activeId] || []), message] }));
    setChats(current => current.map(chat => chat.id === activeId ? { ...chat, preview: body, time: time(message.created_at) } : chat));
    setDraft('');
  }

  return (
    <main className={`texra-messenger ${mobileChatOpen ? 'mobile-chat-open' : ''}`} dir="rtl">
      <aside className="tm-sidebar">
        <header className="tm-brand-row">
          <div className="tm-brand-mark">T</div>
          <div><strong>TEXRA</strong><small>THE FUTURE OF CONNECTION</small></div>
          <span className="tm-demo-pill">DEMO</span>
        </header>
        <div className="tm-demo-notice">حالت آزمایشی فعال است؛ پیام‌ها فقط در همین صفحه نگه داشته می‌شوند.</div>
        <div className="tm-search-wrap"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="جستجو در گفتگوها..." aria-label="جستجوی گفتگوها" /></div>
        <div className="tm-list-heading"><strong>گفتگوها</strong><span>۳ نمونه</span></div>
        <section className="tm-chat-list">
          {visibleChats.map(chat => (
            <button key={chat.id} className={`tm-chat-item ${chat.id === activeId ? 'active' : ''}`} onClick={() => { setActiveId(chat.id); setMobileChatOpen(true); }}>
              <span className="tm-avatar">{chat.avatar}</span>
              <span className="tm-chat-copy"><strong>{chat.name}</strong><small>{chat.preview}</small></span>
              <time>{chat.time}</time>
            </button>
          ))}
          {!visibleChats.length ? <div className="tm-empty">گفتگویی پیدا نشد.</div> : null}
        </section>
        <footer className="tm-account"><span className="tm-avatar">A</span><span><strong>کاربر آزمایشی</strong><small>بدون ورود به حساب</small></span></footer>
      </aside>

      <section className="tm-chat-panel">
        {activeChat ? <>
          <header className="tm-chat-header">
            <button className="tm-back-button" onClick={() => setMobileChatOpen(false)} aria-label="بازگشت به گفتگوها">‹</button>
            <span className="tm-avatar">{activeChat.avatar}</span>
            <div><strong>{activeChat.name}</strong><small>{activeChat.type} · محیط آزمایشی</small></div>
          </header>
          <div className="tm-messages" aria-live="polite">
            {activeMessages.map(message => (
              <article key={message.id} className={`tm-bubble ${message.sender_id === 'demo' ? 'outgoing' : 'incoming'}`}>
                <p>{message.body}</p><time>{time(message.created_at)}</time>
              </article>
            ))}
          </div>
          <form className="tm-composer" onSubmit={sendMessage}>
            <input value={draft} onChange={event => setDraft(event.target.value)} placeholder="پیام آزمایشی بنویس..." aria-label="متن پیام" />
            <button type="submit" disabled={!draft.trim()}>➤</button>
          </form>
        </> : <div className="tm-empty-state"><div className="tm-empty-logo">T</div><h2>به TEXRA خوش آمدی</h2></div>}
      </section>
    </main>
  );
}
