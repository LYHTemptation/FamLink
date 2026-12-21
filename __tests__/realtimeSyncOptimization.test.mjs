import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPetmongOptimisticGuard,
  createFamilyRealtimeSubscription,
} from '../hooks/familyRealtimeChannel.ts';

function createMockSupabase() {
  const createdChannels = [];
  const removedChannels = [];

  const supabase = {
    channel(name, options) {
      const bindings = [];
      let subscribeCb = null;
      const trackedPayloads = [];
      let presenceStateValue = {};

      const ch = {
        name,
        options,
        bindings,
        trackedPayloads,
        on(type, filter, handler) {
          bindings.push({ type, filter, handler });
          return ch;
        },
        subscribe(cb) {
          subscribeCb = cb || null;
          return ch;
        },
        presenceState() {
          return presenceStateValue;
        },
        async track(payload) {
          trackedPayloads.push(payload);
        },
        _emitStatus(status, err) {
          if (subscribeCb) return subscribeCb(status, err);
        },
        _emitPostgres(table, payload) {
          bindings
            .filter((b) => b.type === 'postgres_changes' && b.filter?.table === table)
            .forEach((b) => b.handler(payload));
        },
        _emitPresenceSync(nextState) {
          presenceStateValue = nextState;
          bindings
            .filter((b) => b.type === 'presence' && b.filter?.event === 'sync')
            .forEach((b) => b.handler());
        },
      };
      createdChannels.push(ch);
      return ch;
    },
    removeChannel(ch) {
      removedChannels.push(ch.name);
    },
    _createdChannels: createdChannels,
    _removedChannels: removedChannels,
  };

  return supabase;
}

function createSpyHandlers() {
  const calls = {};
  const record = (key) => (...args) => {
    calls[key] = (calls[key] || 0) + 1;
    calls[`${key}:last`] = args;
  };
  return {
    calls,
    handlers: {
      onMessageChange: record('messages'),
      onEventsChange: record('events'),
      onPointsChange: record('points'),
      onSmallTalkChange: record('smalltalk'),
      onProfilesChange: record('profiles'),
      onShoppingChange: record('shopping'),
      onChatRoomsChange: record('chat_rooms'),
      onPetmongCharactersChange: record('petmong_characters'),
      onPetmongActivitiesInsert: record('petmong_activities'),
    },
  };
}

test('creates exactly 2 channels (1 multiplexed family-sync + 1 presence) with all 10 table bindings', () => {
  const supabase = createMockSupabase();
  const { calls, handlers } = createSpyHandlers();
  const presenceUpdates = [];

  const cleanup = createFamilyRealtimeSubscription(supabase, {
    familyId: 'fam-123',
    presenceKey: 'user-1',
    userRole: 'mom',
    handlers,
    onPresenceSync: (keys) => presenceUpdates.push(keys),
  });

  assert.equal(supabase._createdChannels.length, 2);
  assert.equal(supabase._createdChannels[0].name, 'family-sync-fam-123');
  assert.equal(supabase._createdChannels[1].name, 'presence-fam-123');

  const syncChannel = supabase._createdChannels[0];
  const boundTables = syncChannel.bindings.map((b) => b.filter.table);
  assert.deepEqual(boundTables.sort(), [
    'chat_rooms',
    'events',
    'family_points',
    'messages',
    'petmong_activities',
    'petmong_characters',
    'profiles',
    'shopping_items',
    'small_talk_responses',
    'small_talk_topics',
  ]);

  // Verify every single table routes to the right handler
  syncChannel._emitPostgres('messages', { eventType: 'INSERT', new: { id: 'm1' } });
  syncChannel._emitPostgres('events', {});
  syncChannel._emitPostgres('family_points', {});
  syncChannel._emitPostgres('small_talk_responses', {});
  syncChannel._emitPostgres('small_talk_topics', {});
  syncChannel._emitPostgres('profiles', {});
  syncChannel._emitPostgres('shopping_items', {});
  syncChannel._emitPostgres('chat_rooms', {});
  syncChannel._emitPostgres('petmong_characters', { new: { family_id: 'fam-123' } });
  syncChannel._emitPostgres('petmong_activities', { new: { family_id: 'fam-123' } });

  assert.equal(calls.messages, 1);
  assert.equal(calls.events, 1);
  assert.equal(calls.points, 1);
  assert.equal(calls.smalltalk, 2);
  assert.equal(calls.profiles, 1);
  assert.equal(calls.shopping, 1);
  assert.equal(calls.chat_rooms, 1);
  assert.equal(calls.petmong_characters, 1);
  assert.equal(calls.petmong_activities, 1);

  // Presence sync & track
  const presenceChannel = supabase._createdChannels[1];
  presenceChannel._emitStatus('SUBSCRIBED');
  assert.equal(presenceChannel.trackedPayloads.length, 1);
  assert.equal(presenceChannel.trackedPayloads[0].user_id, 'user-1');

  presenceChannel._emitPresenceSync({ 'user-1': [{}], 'user-2': [{}] });
  assert.deepEqual(presenceUpdates, [['user-1', 'user-2']]);

  cleanup();
  assert.deepEqual(supabase._removedChannels, ['family-sync-fam-123', 'presence-fam-123']);
});

test('recovers core 9 tables automatically on CHANNEL_ERROR binding mismatch and cleans up all channels', () => {
  const supabase = createMockSupabase();
  const { calls, handlers } = createSpyHandlers();
  const errors = [];

  const cleanup = createFamilyRealtimeSubscription(supabase, {
    familyId: 'fam-999',
    presenceKey: 'user-9',
    userRole: 'dad',
    handlers,
    onPresenceSync: () => {},
    onChannelError: (name, status) => errors.push({ name, status }),
  });

  const primary = supabase._createdChannels[0];
  primary._emitStatus(
    'CHANNEL_ERROR',
    new Error('mismatch between server and client bindings for postgres changes')
  );

  // Primary channel removed, fallback core channel created
  assert.equal(errors.length, 1);
  assert.equal(supabase._removedChannels.includes('family-sync-fam-999'), true);
  assert.equal(supabase._createdChannels.length, 3);
  const fallback = supabase._createdChannels[2];
  assert.equal(fallback.name, 'family-sync-core-fam-999');

  const fallbackTables = fallback.bindings.map((b) => b.filter.table);
  assert.equal(fallbackTables.length, 9);
  assert.equal(fallbackTables.includes('chat_rooms'), false);
  assert.equal(fallbackTables.includes('messages'), true);

  fallback._emitPostgres('messages', { eventType: 'INSERT', new: { id: 'm-recovered' } });
  assert.equal(calls.messages, 1);

  cleanup();
  assert.deepEqual(supabase._removedChannels, [
    'family-sync-fam-999',
    'family-sync-core-fam-999',
    'presence-fam-999',
  ]);
});

test('ignores late realtime and presence events after cleanup (disposed guard)', () => {
  const supabase = createMockSupabase();
  const { calls, handlers } = createSpyHandlers();
  const presenceUpdates = [];

  const cleanup = createFamilyRealtimeSubscription(supabase, {
    familyId: 'fam-dispose',
    presenceKey: 'u-1',
    userRole: 'son',
    handlers,
    onPresenceSync: (keys) => presenceUpdates.push(keys),
  });

  const [syncChannel, presenceChannel] = supabase._createdChannels;
  cleanup();

  // Simulate late events arriving after unmount
  syncChannel._emitPostgres('messages', { eventType: 'INSERT', new: { id: 'late-1' } });
  syncChannel._emitStatus(
    'CHANNEL_ERROR',
    new Error('mismatch between server and client bindings for postgres changes')
  );
  presenceChannel._emitStatus('SUBSCRIBED');
  presenceChannel._emitPresenceSync({ 'u-1': [{}] });

  assert.equal(calls.messages, undefined);
  assert.equal(supabase._createdChannels.length, 2); // No fallback created after dispose
  assert.equal(presenceChannel.trackedPayloads.length, 0);
  assert.equal(presenceUpdates.length, 0);
});

test('applyPetmongOptimisticGuard protects fresh optimistic EXP/level within 8s and yields when stale or DB is ahead', () => {
  const now = 1_000_000;
  const dbRows = [
    { id: 'pet-1', level: 2, exp: 10 },
    { id: 'pet-2', level: 1, exp: 5 },
  ];

  // Fresh guard ahead of DB (same level, higher exp) -> guard wins
  const protectedSameLevel = applyPetmongOptimisticGuard(
    dbRows,
    { id: 'pet-1', level: 2, exp: 45, updatedAt: now - 3000 },
    now
  );
  assert.equal(protectedSameLevel[0].exp, 45);
  assert.equal(protectedSameLevel[1].exp, 5);

  // Fresh guard ahead of DB (higher level, lower exp after level-up rollover) -> guard wins
  const protectedLevelUp = applyPetmongOptimisticGuard(
    dbRows,
    { id: 'pet-1', level: 3, exp: 5, updatedAt: now - 1000 },
    now
  );
  assert.equal(protectedLevelUp[0].level, 3);
  assert.equal(protectedLevelUp[0].exp, 5);

  // Expired guard (>= 8000ms) -> DB wins
  const expired = applyPetmongOptimisticGuard(
    dbRows,
    { id: 'pet-1', level: 3, exp: 5, updatedAt: now - 8000 },
    now
  );
  assert.equal(expired[0].level, 2);
  assert.equal(expired[0].exp, 10);

  // DB ahead of guard -> DB wins
  const dbAhead = applyPetmongOptimisticGuard(
    [{ id: 'pet-1', level: 4, exp: 0 }],
    { id: 'pet-1', level: 3, exp: 90, updatedAt: now - 500 },
    now
  );
  assert.equal(dbAhead[0].level, 4);
  assert.equal(dbAhead[0].exp, 0);
});
