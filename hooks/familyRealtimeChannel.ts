export interface PetmongOptimisticGuardState {
  id: string;
  level: number;
  exp: number;
  updatedAt: number;
}

export interface FamilyRealtimeHandlers {
  onMessageChange: (payload: any) => void;
  onEventsChange: () => void;
  onPointsChange: () => void;
  onSmallTalkChange: () => void;
  onProfilesChange: () => void;
  onShoppingChange: () => void;
  onChatRoomsChange: () => void;
  onPetmongCharactersChange: (payload: any) => void;
  onPetmongActivitiesInsert: (payload: any) => void;
}

export interface CreateFamilyRealtimeOptions {
  familyId: string;
  presenceKey: string;
  userRole: string;
  handlers: FamilyRealtimeHandlers;
  onPresenceSync: (onlineKeys: string[]) => void;
  onChannelError?: (channelName: string, status: string, err?: any) => void;
}

/**
 * 8초 이내 낙관적 반려몽 EXP/레벨 가드가 DB 스냅샷보다 앞서 있으면 UI 롤백을 방지한다.
 */
export function applyPetmongOptimisticGuard<
  T extends { id?: string; level?: number; exp?: number }
>(
  characters: T[],
  guard: PetmongOptimisticGuardState | null,
  now: number = Date.now()
): T[] {
  const isGuardFresh = Boolean(guard && now - guard.updatedAt < 8000);
  if (!isGuardFresh || !guard) return characters;

  return characters.map((c) => {
    if (c.id !== guard.id) return c;
    const dbLevel = c.level || 1;
    const dbExp = c.exp || 0;
    const isGuardAhead =
      guard.level > dbLevel || (guard.level === dbLevel && guard.exp > dbExp);
    return isGuardAhead ? { ...c, level: guard.level, exp: guard.exp } : c;
  });
}

function attachCorePostgresBindings(
  channel: any,
  familyId: string,
  handlers: FamilyRealtimeHandlers,
  isDisposed: () => boolean
) {
  return channel
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages', filter: `family_id=eq.${familyId}` },
      (payload: any) => {
        if (!isDisposed()) handlers.onMessageChange(payload);
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'events', filter: `family_id=eq.${familyId}` },
      () => {
        if (!isDisposed()) handlers.onEventsChange();
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'family_points',
        filter: `family_id=eq.${familyId}`,
      },
      () => {
        if (!isDisposed()) handlers.onPointsChange();
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'small_talk_responses',
        filter: `family_id=eq.${familyId}`,
      },
      () => {
        if (!isDisposed()) handlers.onSmallTalkChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'small_talk_topics' },
      () => {
        if (!isDisposed()) handlers.onSmallTalkChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'profiles', filter: `family_id=eq.${familyId}` },
      () => {
        if (!isDisposed()) handlers.onProfilesChange();
      }
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'shopping_items',
        filter: `family_id=eq.${familyId}`,
      },
      () => {
        if (!isDisposed()) handlers.onShoppingChange();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'petmong_characters' },
      (payload: any) => {
        if (!isDisposed()) handlers.onPetmongCharactersChange(payload);
      }
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'petmong_activities' },
      (payload: any) => {
        if (!isDisposed()) handlers.onPetmongActivitiesInsert(payload);
      }
    );
}

/**
 * 가족 단위 통합 Postgres Changes 멀티플렉싱 채널(1개) + Presence 채널(1개) = 총 2개 생성.
 * 만약 선택 테이블(chat_rooms)이 publication에 누락되어 바인딩 mismatch가 발생하면
 * 자동으로 핵심 9개 테이블 폴백 채널로 복구하여 채팅/동기화 전체 중단을 방지한다.
 */
export function createFamilyRealtimeSubscription(
  supabaseClient: any,
  {
    familyId,
    presenceKey,
    userRole,
    handlers,
    onPresenceSync,
    onChannelError,
  }: CreateFamilyRealtimeOptions
): () => void {
  let disposed = false;
  let didFallback = false;
  const isDisposed = () => disposed;

  let activeSyncChannel: any = null;

  const primaryChannelName = `family-sync-${familyId}`;
  const primaryChannel = attachCorePostgresBindings(
    supabaseClient.channel(primaryChannelName),
    familyId,
    handlers,
    isDisposed
  ).on(
    'postgres_changes',
    { event: '*', schema: 'public', table: 'chat_rooms', filter: `family_id=eq.${familyId}` },
    () => {
      if (!isDisposed()) handlers.onChatRoomsChange();
    }
  );

  activeSyncChannel = primaryChannel;

  primaryChannel.subscribe((status: string, err?: any) => {
    if (disposed) return;

    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      const errMsg = typeof err?.message === 'string' ? err.message : '';
      onChannelError?.(primaryChannelName, status, err);

      if (!didFallback && status === 'CHANNEL_ERROR' && errMsg.includes('mismatch')) {
        didFallback = true;
        console.warn(
          '[Realtime] Binding mismatch detected on family-sync channel; falling back to core 9-table sync:',
          errMsg
        );
        supabaseClient.removeChannel(primaryChannel);

        const fallbackName = `family-sync-core-${familyId}`;
        const fallbackChannel = attachCorePostgresBindings(
          supabaseClient.channel(fallbackName),
          familyId,
          handlers,
          isDisposed
        );
        activeSyncChannel = fallbackChannel;
        fallbackChannel.subscribe((fbStatus: string, fbErr?: any) => {
          if (!disposed && (fbStatus === 'CHANNEL_ERROR' || fbStatus === 'TIMED_OUT')) {
            onChannelError?.(fallbackName, fbStatus, fbErr);
          }
        });
      }
    }
  });

  // Supabase Realtime Presence Channel (Online Status - 별도 유지)
  const presenceChannel = supabaseClient.channel(`presence-${familyId}`, {
    config: {
      presence: { key: presenceKey },
    },
  });

  presenceChannel
    .on('presence', { event: 'sync' }, () => {
      if (disposed) return;
      const state = presenceChannel.presenceState();
      const keys = Object.keys(state || {});
      onPresenceSync(keys);
    })
    .subscribe(async (status: string) => {
      if (disposed) return;
      if (status === 'SUBSCRIBED') {
        try {
          await presenceChannel.track({
            online_at: new Date().toISOString(),
            user_id: presenceKey,
            role: userRole,
          });
        } catch (err) {
          console.warn('[Realtime] Presence track error:', err);
        }
      }
    });

  return () => {
    disposed = true;
    if (activeSyncChannel) {
      supabaseClient.removeChannel(activeSyncChannel);
      activeSyncChannel = null;
    }
    supabaseClient.removeChannel(presenceChannel);
  };
}
