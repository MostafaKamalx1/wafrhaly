import React from 'react';

export function NotificationBell({ unreadCount = 0, onClick }) {
  const hasUnread = unreadCount > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="الإشعارات"
      className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#1a1a1a] text-white border border-[#38bdf8]/40 hover:border-[#ea580c] transition cursor-pointer"
    >
      <span className="text-lg leading-none" aria-hidden="true">
        🔔
      </span>
      {hasUnread && (
        <span className="absolute -top-1 -left-1 min-w-[20px] h-5 px-1 rounded-full bg-[#ea580c] text-white text-[11px] font-bold flex items-center justify-center shadow">
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
}