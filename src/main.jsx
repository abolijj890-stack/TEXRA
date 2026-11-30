import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

function MigrationShell() {
  return (
    <main className="min-h-screen bg-[#17212b] px-4 py-10 text-white">
      <section className="mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#0e1621] p-8 text-center shadow-2xl">
        <div className="mb-5 grid h-16 w-16 place-items-center rounded-full bg-[#24A1DE] text-3xl font-extrabold shadow-lg shadow-sky-500/20">T</div>
        <p className="text-xs font-semibold tracking-[0.28em] text-[#7d8b99]">THE FUTURE OF CONNECTION</p>
        <h1 className="mt-3 text-3xl font-extrabold">TEXRA</h1>
        <h2 className="mt-8 text-xl font-bold">زیرساخت نسخه جدید آماده است</h2>
        <p className="mt-3 max-w-xl text-sm leading-8 text-[#aab7c4]">
          این محیط برای انتقال مرحله‌ای TEXRA به React و Tailwind ساخته شده است.
          نسخه فعلی پیام‌رسان، ورود ایمیلی و اطلاعات Supabase در این مرحله تغییر نکرده‌اند.
        </p>
        <div className="mt-8 grid w-full gap-3 text-right sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <strong className="text-[#24A1DE]">React + Vite</strong>
            <p className="mt-1 text-xs leading-6 text-[#7d8b99]">ساختار کامپوننتی و ابزار توسعه</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <strong className="text-[#24A1DE]">Tailwind CSS</strong>
            <p className="mt-1 text-xs leading-6 text-[#7d8b99]">سیستم استایل‌دهی جدید</p>
          </div>
        </div>
        <p className="mt-8 text-xs text-[#7d8b99]">مرحله اول مهاجرت — نسخه آزمایشی مستقل</p>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<MigrationShell />);