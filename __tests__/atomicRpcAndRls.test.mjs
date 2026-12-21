import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isRpcFunctionMissingError,
  parseRpcBusinessErrorCode,
  adjustFamilyPointsWithFallback,
  awardPetmongExpWithFallback,
  createPhotobookOrderWithFallback,
} from '../services/atomicRpcService.ts';

const schemaPath = path.resolve(process.cwd(), 'supabase_schema.sql');
const schemaSql = fs.readFileSync(schemaPath, 'utf8');

test('supabase_schema.sql has zero DISABLE ROW LEVEL SECURITY statements and enables RLS on all 20 public tables', () => {
  const uncommentedSql = schemaSql
    .split('\n')
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n');

  assert.equal(
    /DISABLE\s+ROW\s+LEVEL\s+SECURITY/i.test(uncommentedSql),
    false,
    'supabase_schema.sql must not contain executable DISABLE ROW LEVEL SECURITY statements'
  );

  // Extract all CREATE TABLE [IF NOT EXISTS] [public.]<name>
  const tableMatches = [
    ...schemaSql.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(?:public\.)?([a-z0-9_]+)/gi),
  ].map((m) => m[1].toLowerCase());

  const uniqueTables = [...new Set(tableMatches)];
  assert.ok(uniqueTables.length >= 20, `Expected at least 20 tables, found ${uniqueTables.length}`);

  for (const tbl of uniqueTables) {
    const rlsEnableRegex = new RegExp(
      `ALTER\\s+TABLE\\s+(?:public\\.)?${tbl}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
      'i'
    );
    assert.ok(rlsEnableRegex.test(schemaSql), `Missing ENABLE ROW LEVEL SECURITY for table ${tbl}`);
  }
});

test('supabase_schema.sql defines all 3 atomic RPCs with SECURITY DEFINER, FOR UPDATE, and family isolation', () => {
  const rpcs = [
    'adjust_family_points',
    'create_photobook_order_atomic',
    'award_petmong_exp_atomic',
  ];

  for (const fn of rpcs) {
    const fnIdx = schemaSql.indexOf(`FUNCTION public.${fn}(`);
    assert.ok(fnIdx !== -1, `Missing RPC definition: ${fn}`);
    const grantIdx = schemaSql.indexOf(`GRANT EXECUTE ON FUNCTION public.${fn}(`);
    assert.ok(grantIdx !== -1, `Missing GRANT EXECUTE for ${fn}`);

    const bodySlice = schemaSql.slice(fnIdx, grantIdx);
    assert.ok(/SECURITY\s+DEFINER/i.test(bodySlice), `${fn} must be SECURITY DEFINER`);
    assert.ok(/SET\s+search_path\s*=\s*public/i.test(bodySlice), `${fn} must set search_path = public`);
    assert.ok(/FOR\s+UPDATE/i.test(bodySlice), `${fn} must lock rows with FOR UPDATE`);
    assert.ok(/public\.get_my_family_id\(\)/i.test(bodySlice), `${fn} must verify family ownership`);
  }
});

test('isRpcFunctionMissingError and parseRpcBusinessErrorCode classify errors accurately', () => {
  assert.equal(isRpcFunctionMissingError({ code: 'PGRST202', message: 'not found' }), true);
  assert.equal(isRpcFunctionMissingError({ code: '42883', message: 'undefined_function' }), true);
  assert.equal(
    isRpcFunctionMissingError({ message: 'Could not find the function public.adjust_family_points' }),
    true
  );
  assert.equal(
    isRpcFunctionMissingError({ code: 'P0001', message: 'INSUFFICIENT_POINTS: 부족' }),
    false
  );
  assert.equal(
    parseRpcBusinessErrorCode({ message: 'INSUFFICIENT_POINTS: 보유 포인트 부족' }),
    'INSUFFICIENT_POINTS'
  );
  assert.equal(
    parseRpcBusinessErrorCode({ message: 'VOLUME_ALREADY_ORDERED: 이미 주문됨' }),
    'VOLUME_ALREADY_ORDERED'
  );
  assert.equal(
    parseRpcBusinessErrorCode({ message: 'FORBIDDEN_FAMILY: 권한 없음' }),
    'FORBIDDEN_FAMILY'
  );
});

test('adjustFamilyPointsWithFallback uses RPC on success and never touches fallback tables', async () => {
  const fromCalls = [];
  const rpcCalls = [];
  const mockClient = {
    rpc: async (fn, params) => {
      rpcCalls.push({ fn, params });
      return {
        data: [{ new_balance: 1550, applied_delta: 50, tx_id: 'tx-123' }],
        error: null,
      };
    },
    from: (table) => {
      fromCalls.push(table);
      throw new Error('Should not call .from() when RPC succeeds');
    },
  };

  const res = await adjustFamilyPointsWithFallback(mockClient, {
    familyId: 'fam-1',
    delta: 50,
    title: '스몰톡 완료',
    category: 'smalltalk',
    userName: '엄마',
    fallbackCurrentBalance: 1500,
  });

  assert.equal(res.ok, true);
  assert.equal(res.usedRpc, true);
  assert.equal(res.newBalance, 1550);
  assert.equal(res.appliedDelta, 50);
  assert.equal(res.txId, 'tx-123');
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].fn, 'adjust_family_points');
  assert.equal(fromCalls.length, 0);
});

test('adjustFamilyPointsWithFallback does NOT fall back on INSUFFICIENT_POINTS business error', async () => {
  let fromCalled = false;
  const mockClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'P0001', message: 'INSUFFICIENT_POINTS: 보유 포인트가 부족합니다.' },
    }),
    from: () => {
      fromCalled = true;
      return {};
    },
  };

  const res = await adjustFamilyPointsWithFallback(mockClient, {
    familyId: 'fam-1',
    delta: -500,
    title: '반려몽 환생',
    allowNegative: false,
    fallbackCurrentBalance: 200,
  });

  assert.equal(res.ok, false);
  assert.equal(res.usedRpc, true);
  assert.equal(res.errorCode, 'INSUFFICIENT_POINTS');
  assert.equal(fromCalled, false);
});

test('adjustFamilyPointsWithFallback falls back cleanly when RPC is missing (PGRST202)', async () => {
  let updatedPoints = null;
  let insertedTx = null;

  const mockClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'Could not find the function public.adjust_family_points' },
    }),
    from: (table) => {
      if (table === 'family_points') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { points: 1000 }, error: null }),
            }),
          }),
          update: (payload) => ({
            eq: async () => {
              updatedPoints = payload.points;
              return { error: null };
            },
          }),
        };
      }
      if (table === 'point_transactions') {
        return {
          insert: async (payload) => {
            insertedTx = payload;
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const res = await adjustFamilyPointsWithFallback(mockClient, {
    familyId: 'fam-1',
    delta: -300,
    title: '포인트 차감',
    category: 'general',
    userId: 'user-1',
    userName: '아빠',
    fallbackCurrentBalance: 1000,
  });

  assert.equal(res.ok, true);
  assert.equal(res.usedRpc, false);
  assert.equal(res.newBalance, 700);
  assert.equal(updatedPoints, 700);
  assert.equal(insertedTx.amount, 300);
  assert.equal(insertedTx.balance_after, 700);
  assert.equal(insertedTx.tx_type, 'spend');
});

test('createPhotobookOrderWithFallback handles atomic RPC success, business rejection, and PGRST202 fallback', async () => {
  const sampleOrder = {
    family_id: 'fam-1',
    profile_id: 'user-1',
    volume_id: 'vol-1',
    order_number: 'ORD-20261221-1234',
    book_title: '우리 가족 이야기',
    cover_type: '양장본',
    page_count: 16,
    recipient_name: '홍길동',
    recipient_phone: '010-1234-5678',
    postal_code: '06134',
    shipping_address: '서울시 강남구 테헤란로 152',
    shipping_memo: '문 앞 배송',
    points_deducted: 12000,
    book_snapshot: { volume_id: 'vol-1' },
    status: 'pending',
    point_reason: '실물 포토북 1권 100% 무료 교환',
    user_name: '엄마',
  };

  // 1) Atomic RPC success -> atomicHandledPoints === true
  const okClient = {
    rpc: async () => ({
      data: [
        {
          order_id: 'ord-uuid-1',
          order_number: 'ORD-20261221-1234',
          new_balance: 38000,
          points_deducted: 12000,
        },
      ],
      error: null,
    }),
    from: () => {
      throw new Error('Must not call .from() when atomic RPC succeeds');
    },
  };
  const okRes = await createPhotobookOrderWithFallback(okClient, sampleOrder);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.usedRpc, true);
  assert.equal(okRes.atomicHandledPoints, true);
  assert.equal(okRes.new_balance, 38000);

  // 2) Duplicate volume rejection -> MUST NOT fall back
  let fallbackTouched = false;
  const dupClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'P0001', message: 'VOLUME_ALREADY_ORDERED: 이미 주문된 권차' },
    }),
    from: () => {
      fallbackTouched = true;
      return {};
    },
  };
  const dupRes = await createPhotobookOrderWithFallback(dupClient, sampleOrder);
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.errorCode, 'VOLUME_ALREADY_ORDERED');
  assert.equal(fallbackTouched, false);

  // 3) RPC missing (42883) -> fallback strips point_reason/user_name, locks volume, sets atomicHandledPoints: false
  let insertedOrderPayload = null;
  let lockedVolumePayload = null;
  const fallbackClient = {
    rpc: async () => ({
      data: null,
      error: { code: '42883', message: 'function public.create_photobook_order_atomic does not exist' },
    }),
    from: (table) => {
      if (table === 'photobook_orders') {
        return {
          insert: (payload) => {
            insertedOrderPayload = payload;
            return {
              select: () => ({
                single: async () => ({
                  data: { id: 'fb-1', order_number: payload.order_number },
                  error: null,
                }),
              }),
            };
          },
        };
      }
      if (table === 'family_photobooks') {
        return {
          update: (payload) => ({
            eq: () => ({
              eq: async () => {
                lockedVolumePayload = payload;
                return { error: null };
              },
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const fbRes = await createPhotobookOrderWithFallback(fallbackClient, sampleOrder);
  assert.equal(fbRes.ok, true);
  assert.equal(fbRes.usedRpc, false);
  assert.equal(fbRes.atomicHandledPoints, false);
  assert.equal('point_reason' in insertedOrderPayload, false);
  assert.equal('user_name' in insertedOrderPayload, false);
  assert.equal(lockedVolumePayload.is_locked, true);
});

test('awardPetmongExpWithFallback prefers atomic RPC and falls back cleanly on PGRST202', async () => {
  const rpcClient = {
    rpc: async () => ({
      data: [{ new_level: 5, new_exp: 10, old_level: 4, leveled_up: true }],
      error: null,
    }),
    from: () => {
      throw new Error('Should not call .from() when RPC succeeds');
    },
  };

  const rpcRes = await awardPetmongExpWithFallback(rpcClient, {
    characterId: 'pet-1',
    familyId: 'fam-1',
    expGain: 50,
    reason: '미니게임 완료',
    fallbackLevel: 4,
    fallbackExp: 600,
    fallbackOldLevel: 4,
  });

  assert.equal(rpcRes.ok, true);
  assert.equal(rpcRes.usedRpc, true);
  assert.equal(rpcRes.newLevel, 5);
  assert.equal(rpcRes.newExp, 10);
  assert.equal(rpcRes.leveledUp, true);

  let updatedChar = null;
  let insertedActivity = null;
  const fbClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'not found' },
    }),
    from: (table) => {
      if (table === 'petmong_characters') {
        return {
          update: (payload) => ({
            eq: async () => {
              updatedChar = payload;
              return { error: null };
            },
          }),
        };
      }
      if (table === 'petmong_activities') {
        return {
          insert: async (payload) => {
            insertedActivity = payload;
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const fbRes = await awardPetmongExpWithFallback(fbClient, {
    characterId: 'pet-1',
    familyId: 'fam-1',
    expGain: 25,
    reason: '온기 열매 수확',
    fallbackLevel: 2,
    fallbackExp: 120,
    fallbackOldLevel: 2,
  });

  assert.equal(fbRes.ok, true);
  assert.equal(fbRes.usedRpc, false);
  assert.equal(updatedChar.level, 2);
  assert.equal(updatedChar.exp, 120);
  assert.equal(insertedActivity.action_type, '온기 열매 수확');
});

test('SQL hardening: create_photobook_order_atomic pre-inserts volume before FOR UPDATE, blocks spoofing, and cancel unlocks volume', () => {
  const orderFnStart = schemaSql.indexOf('FUNCTION public.create_photobook_order_atomic(');
  const orderFnEnd = schemaSql.indexOf('GRANT EXECUTE ON FUNCTION public.create_photobook_order_atomic(');
  const orderBody = schemaSql.slice(orderFnStart, orderFnEnd);

  const preInsertIdx = orderBody.indexOf('INSERT INTO public.family_photobooks');
  const lockSelectIdx = orderBody.indexOf('FROM public.family_photobooks');
  assert.ok(
    preInsertIdx !== -1 && lockSelectIdx !== -1 && preInsertIdx < lockSelectIdx,
    'create_photobook_order_atomic must pre-insert family_photobooks before SELECT ... FOR UPDATE'
  );
  assert.ok(
    /v_actor_id\s*:=\s*CASE\s+WHEN\s+public\.is_admin\(\)/i.test(orderBody),
    'create_photobook_order_atomic must prevent profile_id spoofing for non-admins'
  );
  assert.ok(
    /v_safe_status\s+NOT\s+IN\s*\('pending',\s*'pending_payment'\)/i.test(orderBody),
    'create_photobook_order_atomic must restrict order status for non-admins'
  );

  // admin_cancel_photobook_order in section 33 unlocks family_photobooks.is_locked
  const sec33Idx = schemaSql.indexOf('-- 33-4.');
  assert.ok(sec33Idx !== -1, 'Missing section 33-4 admin_cancel_photobook_order sync');
  const cancelBody = schemaSql.slice(sec33Idx);
  assert.ok(
    /UPDATE\s+public\.family_photobooks[\s\S]*SET\s+is_locked\s*=\s*false/i.test(cancelBody),
    'admin_cancel_photobook_order must unlock family_photobooks.is_locked on cancellation'
  );
});

test('isRpcFunctionMissingError does NOT misclassify PGRST204 column schema cache errors', () => {
  assert.equal(
    isRpcFunctionMissingError({
      code: 'PGRST204',
      message: "Could not find the 'style_preset' column in the schema cache",
    }),
    false
  );
  assert.equal(
    isRpcFunctionMissingError({
      message: 'Could not find the function public.adjust_family_points in the schema cache',
    }),
    true
  );
});

test('awardPetmongExpWithFallback returns ok: false when fallback DB update fails with RLS/DB error', async () => {
  const errClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'not found' },
    }),
    from: (table) => {
      if (table === 'petmong_characters') {
        return {
          update: () => ({
            eq: async () => ({
              error: { code: '42501', message: 'permission denied for table petmong_characters' },
            }),
          }),
        };
      }
      throw new Error(`Should not insert into ${table} when character update failed`);
    },
  };

  const res = await awardPetmongExpWithFallback(errClient, {
    characterId: 'pet-1',
    familyId: 'fam-1',
    expGain: 25,
    reason: '온기 열매 수확',
    fallbackLevel: 2,
    fallbackExp: 120,
    fallbackOldLevel: 1,
  });

  assert.equal(res.ok, false);
  assert.equal(res.usedRpc, false);
  assert.equal(res.leveledUp, false);
});

test('adjustFamilyPointsWithFallback clamps appliedDelta and ledger amount when allowNegative hits 0', async () => {
  let insertedTx = null;
  const mockClient = {
    rpc: async () => ({
      data: null,
      error: { code: 'PGRST202', message: 'not found' },
    }),
    from: (table) => {
      if (table === 'family_points') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { points: 100 }, error: null }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      }
      if (table === 'point_transactions') {
        return {
          insert: async (payload) => {
            insertedTx = payload;
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const res = await adjustFamilyPointsWithFallback(mockClient, {
    familyId: 'fam-1',
    delta: -500,
    title: '강제 차감',
    allowNegative: true,
    fallbackCurrentBalance: 100,
  });

  assert.equal(res.ok, true);
  assert.equal(res.newBalance, 0);
  assert.equal(res.appliedDelta, -100);
  assert.equal(insertedTx.amount, 100);
  assert.equal(insertedTx.balance_after, 0);
});
