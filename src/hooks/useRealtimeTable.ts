import { useEffect, useMemo, useRef, useState } from 'react';
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { mapOrderRow } from '../services/api';
import type { Order } from '../types';
import type { RealtimeStatus } from '../utils/realtime';

export type RealtimeTableEvent = 'INSERT' | 'UPDATE' | 'DELETE' | '*';

export interface UseRealtimeTableOptions<TRow extends Record<string, unknown> = Record<string, unknown>> {
  table: string;
  schema?: string;
  event?: RealtimeTableEvent;
  filter?: string;
  enabled?: boolean;
  channelKey?: string;
  onChange?: (payload: RealtimePostgresChangesPayload<TRow>) => void;
  onInsert?: (row: TRow) => void;
  onUpdate?: (row: TRow, oldRow: Partial<TRow> | null) => void;
  onDelete?: (oldRow: Partial<TRow>) => void;
  onReconnect?: () => void;
}

/**
 * Reusable Supabase Realtime (`postgres_changes`) hook with:
 * - Stable ref callbacks (never tears down channels on parent re-renders)
 * - Automatic `supabase.removeChannel(channel)` cleanup on unmount
 * - Online/offline and tab-visibility reconnect recovery with `onReconnect` state sync
 */
export function useRealtimeTable<TRow extends Record<string, unknown> = Record<string, unknown>>(
  options: UseRealtimeTableOptions<TRow>
): RealtimeStatus {
  const {
    table,
    schema = 'public',
    event = '*',
    filter,
    enabled = true,
    channelKey,
    onChange,
    onInsert,
    onUpdate,
    onDelete,
    onReconnect,
  } = options;

  const [status, setStatus] = useState<RealtimeStatus>(() =>
    !enabled || !isSupabaseConfigured || !supabase
      ? 'offline'
      : typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'offline'
        : 'connecting'
  );

  const handlersRef = useRef({ onChange, onInsert, onUpdate, onDelete, onReconnect });
  handlersRef.current = { onChange, onInsert, onUpdate, onDelete, onReconnect };

  const hadSubscribedOnceRef = useRef(false);

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || !supabase || !table) {
      setStatus(isSupabaseConfigured ? 'connecting' : 'offline');
      return;
    }

    const client = supabase;
    let active = true;
    hadSubscribedOnceRef.current = false;
    setStatus(
      typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'connecting'
    );

    const uniqueSuffix = Math.random().toString(36).slice(2, 8);
    const topic = `duklo-rt-${channelKey || table}${filter ? `-${filter.replace(/[^a-zA-Z0-9_-]/g, '_')}` : ''}-${uniqueSuffix}`;

    const config: {
      event: RealtimeTableEvent;
      schema: string;
      table: string;
      filter?: string;
    } = { event, schema, table };
    if (filter) {
      config.filter = filter;
    }

    const channel: RealtimeChannel = client
      .channel(topic)
      .on(
        'postgres_changes' as 'postgres_changes',
        config as { event: '*'; schema: string; table: string; filter?: string },
        (rawPayload: unknown) => {
          if (!active) return;
          const payload = rawPayload as RealtimePostgresChangesPayload<TRow>;
          const { onChange: ch, onInsert: ins, onUpdate: upd, onDelete: del } = handlersRef.current;
          ch?.(payload);
          if (payload.eventType === 'INSERT' && payload.new && typeof payload.new === 'object') {
            ins?.(payload.new as TRow);
          } else if (
            payload.eventType === 'UPDATE' &&
            payload.new &&
            typeof payload.new === 'object'
          ) {
            upd?.(
              payload.new as TRow,
              payload.old && typeof payload.old === 'object'
                ? (payload.old as Partial<TRow>)
                : null
            );
          } else if (payload.eventType === 'DELETE') {
            del?.(
              payload.old && typeof payload.old === 'object'
                ? (payload.old as Partial<TRow>)
                : {}
            );
          }
        }
      )
      .subscribe((subStatus) => {
        if (!active) return;
        if (subStatus === 'SUBSCRIBED') {
          setStatus('live');
          if (hadSubscribedOnceRef.current) {
            handlersRef.current.onReconnect?.();
          }
          hadSubscribedOnceRef.current = true;
        } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT') {
          setStatus(
            typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'offline'
              : 'reconnecting'
          );
        } else if (subStatus === 'CLOSED') {
          setStatus(
            typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'offline'
              : 'reconnecting'
          );
        }
      });

    const handleOffline = () => {
      if (active) setStatus('offline');
    };

    const handleOnline = () => {
      if (!active) return;
      setStatus('reconnecting');
      handlersRef.current.onReconnect?.();
    };

    const handleVisibility = () => {
      if (!active) return;
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        handlersRef.current.onReconnect?.();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('offline', handleOffline);
      window.addEventListener('online', handleOnline);
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('online', handleOnline);
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      void client.removeChannel(channel);
    };
  }, [table, schema, event, filter, enabled, channelKey]);

  return status;
}

/**
 * Convenience hook to track a single customer order in real time (`id=eq.${orderId}`).
 */
export function useRealtimeOrder(
  orderId: string | null | undefined,
  handlers: {
    onOrderUpdate: (order: Order) => void;
    onOrderDelete?: (orderId: string) => void;
    onReconnect?: () => void;
  }
): RealtimeStatus {
  const validId = typeof orderId === 'string' && orderId.trim().length > 0 ? orderId.trim() : '';
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  return useRealtimeTable<Record<string, unknown>>({
    table: 'orders',
    event: '*',
    filter: validId ? `id=eq.${validId}` : undefined,
    enabled: Boolean(validId),
    channelKey: validId ? `order-${validId}` : undefined,
    onInsert: (row) => {
      handlersRef.current.onOrderUpdate(mapOrderRow(row));
    },
    onUpdate: (row) => {
      handlersRef.current.onOrderUpdate(mapOrderRow(row));
    },
    onDelete: (oldRow) => {
      const deletedId = typeof oldRow.id === 'string' ? oldRow.id : validId;
      if (deletedId) handlersRef.current.onOrderDelete?.(deletedId);
    },
    onReconnect: () => {
      handlersRef.current.onReconnect?.();
    },
  });
}

/**
 * Subscribes a customer's live tracking list to each active order ID (`id=eq.${orderId}`)
 * inside a single managed effect, removing all channels cleanly on unmount.
 */
export function useRealtimeOrdersByIds(
  orderIds: string[],
  handlers: {
    onOrderUpdate: (order: Order) => void;
    onOrderDelete?: (orderId: string) => void;
    onReconnect?: () => void;
  }
): RealtimeStatus {
  const normalizedKey = useMemo(() => {
    const uniq = Array.from(
      new Set(orderIds.map((id) => id.trim()).filter((id) => id.length >= 8))
    )
      .sort()
      .slice(0, 25);
    return uniq.join(',');
  }, [orderIds]);

  const [status, setStatus] = useState<RealtimeStatus>(() =>
    !isSupabaseConfigured || !supabase ? 'offline' : normalizedKey ? 'connecting' : 'live'
  );

  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const ids = normalizedKey ? normalizedKey.split(',') : [];
    if (!isSupabaseConfigured || !supabase || ids.length === 0) {
      setStatus(isSupabaseConfigured ? 'live' : 'offline');
      return;
    }

    const client = supabase;
    let active = true;
    const channelStates = new Map<string, RealtimeStatus>();
    const channels: RealtimeChannel[] = [];
    const hadConnected = new Set<string>();

    const recomputeStatus = () => {
      if (!active) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('offline');
        return;
      }
      const vals = Array.from(channelStates.values());
      if (vals.includes('reconnecting')) setStatus('reconnecting');
      else if (vals.length > 0 && vals.every((v) => v === 'live')) setStatus('live');
      else setStatus('connecting');
    };

    const topicSuffix = Math.random().toString(36).slice(2, 7);
    for (const id of ids) {
      channelStates.set(id, 'connecting');
      const ch = client
        .channel(`duklo-track-order-${id}-${topicSuffix}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
          (payload) => {
            if (!active) return;
            if (
              (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') &&
              payload.new &&
              typeof payload.new === 'object'
            ) {
              handlersRef.current.onOrderUpdate(
                mapOrderRow(payload.new as Record<string, unknown>)
              );
            } else if (payload.eventType === 'DELETE') {
              const oldId =
                payload.old && typeof (payload.old as Record<string, unknown>).id === 'string'
                  ? String((payload.old as Record<string, unknown>).id)
                  : id;
              handlersRef.current.onOrderDelete?.(oldId);
            }
          }
        )
        .subscribe((subStatus) => {
          if (!active) return;
          if (subStatus === 'SUBSCRIBED') {
            channelStates.set(id, 'live');
            if (hadConnected.has(id)) {
              handlersRef.current.onReconnect?.();
            }
            hadConnected.add(id);
          } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT' || subStatus === 'CLOSED') {
            channelStates.set(id, 'reconnecting');
          }
          recomputeStatus();
        });
      channels.push(ch);
    }

    const handleOffline = () => {
      if (active) setStatus('offline');
    };
    const handleOnline = () => {
      if (!active) return;
      setStatus('reconnecting');
      handlersRef.current.onReconnect?.();
    };
    const handleVisibility = () => {
      if (!active) return;
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        handlersRef.current.onReconnect?.();
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('offline', handleOffline);
      window.addEventListener('online', handleOnline);
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', handleOffline);
        window.removeEventListener('online', handleOnline);
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      for (const ch of channels) {
        void client.removeChannel(ch);
      }
    };
  }, [normalizedKey]);

  return status;
}
