import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

/**
 * يحسب الرسائل الواردة غير المقروءة لكل محادثة ويحدّثها في Supabase + Realtime.
 */
export function useUnreadNotifications({ currentUserId, activeConversationId }) {
  const [unreadByConv, setUnreadByConv] = useState({});
  const activeConvRef = useRef(activeConversationId);
  const markingRef = useRef(new Set());

  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  const syncUnreadCounts = useCallback(async () => {
    if (!currentUserId) {
      setUnreadByConv({});
      return;
    }

    const { data, error } = await supabase
      .from('messages')
      .select('conversation_id')
      .neq('sender_id', currentUserId)
      .eq('is_read', false);

    if (error) {
      console.error('[useUnreadNotifications] fetch failed:', error);
      return;
    }

    const counts = {};
    for (const row of data || []) {
      if (!row.conversation_id) continue;
      counts[row.conversation_id] = (counts[row.conversation_id] || 0) + 1;
    }
    setUnreadByConv(counts);
  }, [currentUserId]);

  useEffect(() => {
    syncUnreadCounts();
  }, [syncUnreadCounts]);

  const markAsRead = useCallback(
    async (conversationId) => {
      const targetId = conversationId ?? activeConvRef.current;
      if (!targetId || !currentUserId) return;

      if (markingRef.current.has(targetId)) return;
      markingRef.current.add(targetId);

      // تصفير فوري في الواجهة لمنع بقاء الجرس معلقاً
      setUnreadByConv((prev) => {
        if (!prev[targetId]) return prev;
        const next = { ...prev };
        delete next[targetId];
        return next;
      });

      try {
        const { error } = await supabase
          .from('messages')
          .update({
            is_read: true,
            read_at: new Date().toISOString(),
          })
          .eq('conversation_id', targetId)
          .neq('sender_id', currentUserId)
          .eq('is_read', false);

        if (error) {
          console.error('[useUnreadNotifications] markAsRead failed:', error);
          await syncUnreadCounts();
        }
      } finally {
        markingRef.current.delete(targetId);
      }
    },
    [currentUserId, syncUnreadCounts]
  );

  useEffect(() => {
    if (activeConversationId && currentUserId) {
      markAsRead(activeConversationId);
    }
  }, [activeConversationId, currentUserId, markAsRead]);

  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel(`wafrhaly-unread-${currentUserId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        async (payload) => {
          const msg = payload.new;
          if (!msg || msg.sender_id === currentUserId) return;

          if (activeConvRef.current && msg.conversation_id === activeConvRef.current) {
            await markAsRead(msg.conversation_id);
            return;
          }

          if (msg.is_read === false) {
            setUnreadByConv((prev) => ({
              ...prev,
              [msg.conversation_id]: (prev[msg.conversation_id] || 0) + 1,
            }));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        async (payload) => {
          const updated = payload.new;
          if (updated?.conversation_id && updated.is_read === true) {
            setUnreadByConv((prev) => {
              const next = { ...prev };
              delete next[updated.conversation_id];
              return next;
            });
          }
          await syncUnreadCounts();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserId, markAsRead, syncUnreadCounts]);

  const unreadCount = useMemo(
    () => Object.values(unreadByConv).reduce((sum, n) => sum + (Number(n) || 0), 0),
    [unreadByConv]
  );

  return {
    unreadCount,
    unreadByConv,
    markAsRead,
    syncUnreadCounts,
  };
}