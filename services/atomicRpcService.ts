/**
 * 원자적 PostgreSQL RPC 호출기 + SQL 미배포 환경 안전 폴백 서비스
 * - supabase_schema.sql 33번 섹션(adjust_family_points, create_photobook_order_atomic, award_petmong_exp_atomic)과 1:1 매핑
 * - RPC 미존재 오류(PGRST202 / 42883)일 때만 구형 클라이언트 폴백으로 전환하며,
 *   비즈니스 거부 오류(INSUFFICIENT_POINTS / VOLUME_ALREADY_ORDERED / FORBIDDEN_FAMILY)는 절대 우회하지 않습니다.
 */

export type RpcBusinessErrorCode =
  | 'INSUFFICIENT_POINTS'
  | 'VOLUME_ALREADY_ORDERED'
  | 'FORBIDDEN_FAMILY'
  | 'AUTH_REQUIRED'
  | 'CHARACTER_NOT_FOUND'
  | 'INVALID_EXP_GAIN'
  | 'MESSAGE_DELETED'
  | 'MESSAGE_NOT_FOUND'
  | 'INVALID_WEEK_KEY'
  | 'UNKNOWN_ERROR';

export interface SupabaseLikeClient {
  rpc: (fn: string, params?: Record<string, any>) => Promise<{ data: any; error: any }> | any;
  from: (table: string) => any;
}

export function isRpcFunctionMissingError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = String(error.message || error.details || error.hint || '').toLowerCase();
  if (code === 'PGRST202' || code === '42883') return true;
  if (
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist')) ||
    (msg.includes('schema cache') && msg.includes('function'))
  ) {
    return true;
  }
  return false;
}

export function parseRpcBusinessErrorCode(error: any): RpcBusinessErrorCode {
  const msg = String(error?.message || error?.details || '');
  if (msg.includes('INSUFFICIENT_POINTS')) return 'INSUFFICIENT_POINTS';
  if (msg.includes('VOLUME_ALREADY_ORDERED')) return 'VOLUME_ALREADY_ORDERED';
  if (msg.includes('FORBIDDEN_FAMILY')) return 'FORBIDDEN_FAMILY';
  if (msg.includes('AUTH_REQUIRED')) return 'AUTH_REQUIRED';
  if (msg.includes('CHARACTER_NOT_FOUND')) return 'CHARACTER_NOT_FOUND';
  if (msg.includes('INVALID_EXP_GAIN')) return 'INVALID_EXP_GAIN';
  if (msg.includes('MESSAGE_DELETED')) return 'MESSAGE_DELETED';
  if (msg.includes('MESSAGE_NOT_FOUND')) return 'MESSAGE_NOT_FOUND';
  if (msg.includes('INVALID_WEEK_KEY')) return 'INVALID_WEEK_KEY';
  return 'UNKNOWN_ERROR';
}

export interface AdjustFamilyPointsParams {
  familyId: string;
  delta: number;
  title: string;
  category?: string;
  txType?: 'earn' | 'spend' | 'refund' | 'admin';
  userId?: string | null;
  userName?: string | null;
  allowNegative?: boolean;
  /** RPC 미배포 폴백 시 기준 잔액 (없으면 DB에서 재조회 후 계산) */
  fallbackCurrentBalance?: number;
}

export interface AdjustFamilyPointsResult {
  ok: boolean;
  usedRpc: boolean;
  newBalance: number;
  appliedDelta: number;
  txId?: string | null;
  errorCode?: RpcBusinessErrorCode;
  errorMessage?: string;
}

/**
 * 가족 포인트 원자적 증감 (adjust_family_points RPC 우선, 미배포 시 안전 폴백)
 */
export async function adjustFamilyPointsWithFallback(
  client: SupabaseLikeClient,
  params: AdjustFamilyPointsParams
): Promise<AdjustFamilyPointsResult> {
  const {
    familyId,
    delta,
    title,
    category = 'etc',
    txType,
    userId = null,
    userName = '가족',
    allowNegative = false,
    fallbackCurrentBalance = 0,
  } = params;

  const resolvedTxType = txType || (delta >= 0 ? 'earn' : 'spend');

  try {
    const { data, error } = await client.rpc('adjust_family_points', {
      p_family_id: familyId,
      p_delta: delta,
      p_title: title,
      p_category: category,
      p_tx_type: resolvedTxType,
      p_user_name: userName || '가족',
      p_allow_negative: allowNegative,
    });

    if (!error) {
      const row = Array.isArray(data) ? data[0] : data;
      const newBalance =
        row && typeof row.new_balance === 'number'
          ? row.new_balance
          : Math.max(0, fallbackCurrentBalance + delta);
      const appliedDelta =
        row && typeof row.applied_delta === 'number' ? row.applied_delta : delta;
      return {
        ok: true,
        usedRpc: true,
        newBalance,
        appliedDelta,
        txId: row?.tx_id ?? null,
      };
    }

    if (!isRpcFunctionMissingError(error)) {
      return {
        ok: false,
        usedRpc: true,
        newBalance: fallbackCurrentBalance,
        appliedDelta: 0,
        errorCode: parseRpcBusinessErrorCode(error),
        errorMessage: error.message || '포인트 처리 중 오류가 발생했습니다.',
      };
    }
  } catch (rpcException: any) {
    if (!isRpcFunctionMissingError(rpcException)) {
      return {
        ok: false,
        usedRpc: true,
        newBalance: fallbackCurrentBalance,
        appliedDelta: 0,
        errorCode: parseRpcBusinessErrorCode(rpcException),
        errorMessage: rpcException?.message || '포인트 처리 중 예외가 발생했습니다.',
      };
    }
  }

  // Fallback (SQL 33번 섹션 미실행 환경 호환)
  try {
    let baseBalance = fallbackCurrentBalance;
    const { data: latestRow } = await client
      .from('family_points')
      .select('points')
      .eq('family_id', familyId)
      .maybeSingle();

    if (latestRow && typeof latestRow.points === 'number') {
      baseBalance = latestRow.points;
    }

    if (delta < 0 && !allowNegative && baseBalance < Math.abs(delta)) {
      return {
        ok: false,
        usedRpc: false,
        newBalance: baseBalance,
        appliedDelta: 0,
        errorCode: 'INSUFFICIENT_POINTS',
        errorMessage: `보유 포인트가 부족합니다. (현재: ${baseBalance}P, 필요: ${Math.abs(delta)}P)`,
      };
    }

    const nextBalance = Math.max(0, baseBalance + delta);
    const appliedDelta = nextBalance - baseBalance;
    const { error: updateErr } = await client
      .from('family_points')
      .update({ points: nextBalance })
      .eq('family_id', familyId);

    if (updateErr) {
      return {
        ok: false,
        usedRpc: false,
        newBalance: baseBalance,
        appliedDelta: 0,
        errorCode: 'UNKNOWN_ERROR',
        errorMessage: updateErr.message,
      };
    }

    if (appliedDelta !== 0) {
      await Promise.resolve(
        client.from('point_transactions').insert({
          family_id: familyId,
          user_id: userId,
          user_name: userName || '가족',
          tx_type: resolvedTxType,
          amount: Math.abs(appliedDelta),
          balance_after: nextBalance,
          title,
          category,
        })
      ).catch(() => {});
    }

    return {
      ok: true,
      usedRpc: false,
      newBalance: nextBalance,
      appliedDelta,
      txId: null,
    };
  } catch (fallbackErr: any) {
    return {
      ok: false,
      usedRpc: false,
      newBalance: fallbackCurrentBalance,
      appliedDelta: 0,
      errorCode: 'UNKNOWN_ERROR',
      errorMessage: fallbackErr?.message || '포인트 폴백 저장 실패',
    };
  }
}

export interface AwardPetmongExpParams {
  characterId: string;
  familyId?: string | null;
  expGain: number;
  reason?: string;
  fallbackLevel: number;
  fallbackExp: number;
  fallbackOldLevel: number;
}

export interface AwardPetmongExpResult {
  ok: boolean;
  usedRpc: boolean;
  newLevel: number;
  newExp: number;
  oldLevel: number;
  leveledUp: boolean;
  errorCode?: RpcBusinessErrorCode;
  errorMessage?: string;
}

/**
 * 반려몽 경험치·레벨업 원자적 반영 (award_petmong_exp_atomic RPC 우선, 미배포 시 안전 폴백)
 */
export async function awardPetmongExpWithFallback(
  client: SupabaseLikeClient,
  params: AwardPetmongExpParams
): Promise<AwardPetmongExpResult> {
  const {
    characterId,
    familyId,
    expGain,
    reason = '',
    fallbackLevel,
    fallbackExp,
    fallbackOldLevel,
  } = params;

  try {
    const { data, error } = await client.rpc('award_petmong_exp_atomic', {
      p_character_id: characterId,
      p_exp_gain: expGain,
      p_reason: reason || null,
    });

    if (!error) {
      const row = Array.isArray(data) ? data[0] : data;
      const newLevel = typeof row?.new_level === 'number' ? row.new_level : fallbackLevel;
      const newExp = typeof row?.new_exp === 'number' ? row.new_exp : fallbackExp;
      const oldLevel = typeof row?.old_level === 'number' ? row.old_level : fallbackOldLevel;
      const leveledUp =
        typeof row?.leveled_up === 'boolean' ? row.leveled_up : newLevel > oldLevel;

      return {
        ok: true,
        usedRpc: true,
        newLevel,
        newExp,
        oldLevel,
        leveledUp,
      };
    }

    if (!isRpcFunctionMissingError(error)) {
      return {
        ok: false,
        usedRpc: true,
        newLevel: fallbackLevel,
        newExp: fallbackExp,
        oldLevel: fallbackOldLevel,
        leveledUp: fallbackLevel > fallbackOldLevel,
        errorCode: parseRpcBusinessErrorCode(error),
        errorMessage: error.message,
      };
    }
  } catch (rpcEx: any) {
    if (!isRpcFunctionMissingError(rpcEx)) {
      return {
        ok: false,
        usedRpc: true,
        newLevel: fallbackLevel,
        newExp: fallbackExp,
        oldLevel: fallbackOldLevel,
        leveledUp: fallbackLevel > fallbackOldLevel,
        errorCode: parseRpcBusinessErrorCode(rpcEx),
        errorMessage: rpcEx?.message,
      };
    }
  }

  // Fallback (SQL 33번 섹션 미실행 환경 호환)
  try {
    const updateRes = await client
      .from('petmong_characters')
      .update({ exp: fallbackExp, level: fallbackLevel })
      .eq('id', characterId);

    if (updateRes?.error) {
      return {
        ok: false,
        usedRpc: false,
        newLevel: fallbackOldLevel,
        newExp: fallbackExp,
        oldLevel: fallbackOldLevel,
        leveledUp: false,
        errorCode: parseRpcBusinessErrorCode(updateRes.error),
        errorMessage: updateRes.error.message || '반려몽 경험치 폴백 저장 실패',
      };
    }

    if (reason && familyId) {
      await Promise.resolve(
        client.from('petmong_activities').insert({
          family_id: familyId,
          actor_id: characterId,
          action_type: reason,
        })
      ).catch(() => {});
    }

    return {
      ok: true,
      usedRpc: false,
      newLevel: fallbackLevel,
      newExp: fallbackExp,
      oldLevel: fallbackOldLevel,
      leveledUp: fallbackLevel > fallbackOldLevel,
    };
  } catch (fallbackErr: any) {
    return {
      ok: false,
      usedRpc: false,
      newLevel: fallbackLevel,
      newExp: fallbackExp,
      oldLevel: fallbackOldLevel,
      leveledUp: fallbackLevel > fallbackOldLevel,
      errorCode: 'UNKNOWN_ERROR',
      errorMessage: fallbackErr?.message,
    };
  }
}

export interface PhotobookAtomicOrderInput {
  family_id?: string | null;
  profile_id?: string | null;
  volume_id?: string;
  order_number: string;
  book_title: string;
  cover_type?: string;
  page_count?: number;
  recipient_name: string;
  recipient_phone: string;
  postal_code?: string;
  shipping_address: string;
  shipping_memo?: string;
  points_deducted?: number;
  book_snapshot?: Record<string, any>;
  status?: string;
  point_reason?: string;
  user_name?: string;
}

export interface PhotobookAtomicOrderResult {
  ok: boolean;
  usedRpc: boolean;
  /** true이면 RPC 내부에서 포인트 차감 + 원장 기록 + 권차 잠금까지 완료됨 (클라이언트 중복 차감 금지) */
  atomicHandledPoints: boolean;
  order_id?: string;
  order_number?: string;
  new_balance?: number;
  points_deducted?: number;
  errorCode?: RpcBusinessErrorCode;
  errorMessage?: string;
}

/**
 * 포토북 주문 원자적 트랜잭션 (create_photobook_order_atomic RPC 우선, 미배포 시 안전 폴백)
 */
export async function createPhotobookOrderWithFallback(
  client: SupabaseLikeClient,
  orderRecord: PhotobookAtomicOrderInput
): Promise<PhotobookAtomicOrderResult> {
  // family_id가 없는 로컬/목업 환경이 아닌 경우 RPC 우선 시도
  if (orderRecord.family_id) {
    try {
      const { data, error } = await client.rpc('create_photobook_order_atomic', {
        p_family_id: orderRecord.family_id,
        p_profile_id: orderRecord.profile_id,
        p_volume_id: orderRecord.volume_id || 'vol-1',
        p_order_number: orderRecord.order_number,
        p_book_title: orderRecord.book_title,
        p_cover_type: orderRecord.cover_type,
        p_page_count: orderRecord.page_count,
        p_recipient_name: orderRecord.recipient_name,
        p_recipient_phone: orderRecord.recipient_phone,
        p_postal_code: orderRecord.postal_code,
        p_shipping_address: orderRecord.shipping_address,
        p_shipping_memo: orderRecord.shipping_memo,
        p_points_to_deduct: Math.max(0, orderRecord.points_deducted || 0),
        p_book_snapshot: orderRecord.book_snapshot,
        p_status: orderRecord.status,
        p_point_reason: orderRecord.point_reason || '실물 포토북 포인트 차감 주문',
        p_user_name: orderRecord.user_name || null,
      });

      if (!error) {
        const row = Array.isArray(data) ? data[0] : data;
        return {
          ok: true,
          usedRpc: true,
          atomicHandledPoints: true,
          order_id: row?.order_id,
          order_number: row?.order_number || orderRecord.order_number,
          new_balance: typeof row?.new_balance === 'number' ? row.new_balance : undefined,
          points_deducted:
            typeof row?.points_deducted === 'number'
              ? row.points_deducted
              : orderRecord.points_deducted,
        };
      }

      if (!isRpcFunctionMissingError(error)) {
        return {
          ok: false,
          usedRpc: true,
          atomicHandledPoints: false,
          errorCode: parseRpcBusinessErrorCode(error),
          errorMessage: error.message || '포토북 주문 처리에 실패했습니다.',
        };
      }
    } catch (rpcEx: any) {
      if (!isRpcFunctionMissingError(rpcEx)) {
        return {
          ok: false,
          usedRpc: true,
          atomicHandledPoints: false,
          errorCode: parseRpcBusinessErrorCode(rpcEx),
          errorMessage: rpcEx?.message || '포토북 주문 처리 중 예외가 발생했습니다.',
        };
      }
    }
  }

  // Fallback (SQL 33번 섹션 미실행 환경 호환: 기존 INSERT + is_locked UPDATE)
  try {
    const {
      point_reason: _omitReason,
      user_name: _omitUserName,
      ...dbInsertPayload
    } = orderRecord;

    const { data: insertedOrder, error: orderError } = await client
      .from('photobook_orders')
      .insert(dbInsertPayload)
      .select()
      .single();

    if (orderError) {
      return {
        ok: false,
        usedRpc: false,
        atomicHandledPoints: false,
        errorCode: parseRpcBusinessErrorCode(orderError),
        errorMessage: orderError.message || 'photobook_orders insert 실패',
      };
    }

    if (orderRecord.family_id && orderRecord.volume_id) {
      await Promise.resolve(
        client
          .from('family_photobooks')
          .update({
            is_locked: true,
            updated_at: new Date().toISOString(),
          })
          .eq('family_id', orderRecord.family_id)
          .eq('volume_id', orderRecord.volume_id)
      ).catch(() => {});
    }

    return {
      ok: true,
      usedRpc: false,
      atomicHandledPoints: false,
      order_id: insertedOrder?.id,
      order_number: insertedOrder?.order_number || orderRecord.order_number,
      points_deducted: orderRecord.points_deducted,
    };
  } catch (err: any) {
    return {
      ok: false,
      usedRpc: false,
      atomicHandledPoints: false,
      errorCode: 'UNKNOWN_ERROR',
      errorMessage: err?.message || '포토북 주문 폴백 실패',
    };
  }
}

export interface ToggleMessageReactionParams {
  messageId: string;
  emoji?: string;
  actorName?: string | null;
  fallbackNextText: string;
}

export interface ToggleMessageReactionResult {
  ok: boolean;
  usedRpc: boolean;
  updatedText: string;
  errorCode?: RpcBusinessErrorCode;
  errorMessage?: string;
}

/**
 * 게시글 하트 공감 리액션 안전 토글 (toggle_message_reaction RPC 우선, SQL 34번 미배포 시 구형 UPDATE 폴백)
 */
export async function toggleMessageReactionWithFallback(
  client: SupabaseLikeClient,
  params: ToggleMessageReactionParams
): Promise<ToggleMessageReactionResult> {
  const { messageId, emoji = '❤️', actorName = null, fallbackNextText } = params;

  try {
    const { data, error } = await client.rpc('toggle_message_reaction', {
      p_message_id: messageId,
      p_emoji: emoji,
      p_actor_name: actorName,
    });

    if (!error) {
      return {
        ok: true,
        usedRpc: true,
        updatedText: typeof data === 'string' ? data : fallbackNextText,
      };
    }

    if (!isRpcFunctionMissingError(error)) {
      return {
        ok: false,
        usedRpc: true,
        updatedText: fallbackNextText,
        errorCode: parseRpcBusinessErrorCode(error),
        errorMessage: error.message || '공감 리액션 처리에 실패했습니다.',
      };
    }
  } catch (rpcException: any) {
    if (!isRpcFunctionMissingError(rpcException)) {
      return {
        ok: false,
        usedRpc: true,
        updatedText: fallbackNextText,
        errorCode: parseRpcBusinessErrorCode(rpcException),
        errorMessage: rpcException?.message || '공감 리액션 처리 중 예외가 발생했습니다.',
      };
    }
  }

  // Fallback (SQL 34번 섹션 미실행 환경 호환)
  try {
    const { error: updateErr } = await client
      .from('messages')
      .update({ text: fallbackNextText })
      .eq('id', messageId);

    if (updateErr) {
      return {
        ok: false,
        usedRpc: false,
        updatedText: fallbackNextText,
        errorCode: parseRpcBusinessErrorCode(updateErr),
        errorMessage: updateErr.message || 'messages reaction update 실패',
      };
    }

    return {
      ok: true,
      usedRpc: false,
      updatedText: fallbackNextText,
    };
  } catch (err: any) {
    return {
      ok: false,
      usedRpc: false,
      updatedText: fallbackNextText,
      errorCode: 'UNKNOWN_ERROR',
      errorMessage: err?.message || '공감 리액션 폴백 실패',
    };
  }
}

export interface MarkMessagesReadParams {
  messageIds: string[];
  userId: string;
  fallbackRows?: Array<{ id: string; readBy: string[] }>;
}

/**
 * 가족 메시지 읽음 처리 (mark_messages_read RPC 우선, SQL 34번 미배포 시 구형 per-row UPDATE 폴백)
 */
export async function markMessagesReadWithFallback(
  client: SupabaseLikeClient,
  params: MarkMessagesReadParams
): Promise<{ ok: boolean; usedRpc: boolean; updatedCount: number }> {
  const { messageIds, userId, fallbackRows = [] } = params;
  if (!Array.isArray(messageIds) || messageIds.length === 0) {
    return { ok: true, usedRpc: true, updatedCount: 0 };
  }

  try {
    const { data, error } = await client.rpc('mark_messages_read', {
      p_message_ids: messageIds,
    });
    if (!error) {
      return {
        ok: true,
        usedRpc: true,
        updatedCount: typeof data === 'number' ? data : messageIds.length,
      };
    }
    if (!isRpcFunctionMissingError(error)) {
      return { ok: false, usedRpc: true, updatedCount: 0 };
    }
  } catch (rpcException: any) {
    if (!isRpcFunctionMissingError(rpcException)) {
      return { ok: false, usedRpc: true, updatedCount: 0 };
    }
  }

  // Fallback (SQL 34번 섹션 미실행 환경 호환)
  try {
    let updatedCount = 0;
    await Promise.all(
      fallbackRows.map(async (row) => {
        const currentReadBy = Array.isArray(row.readBy) ? row.readBy : [];
        if (currentReadBy.includes(userId)) return;
        const { error } = await client
          .from('messages')
          .update({ read_by: [...currentReadBy, userId] })
          .eq('id', row.id);
        if (!error) updatedCount += 1;
      })
    );
    return { ok: true, usedRpc: false, updatedCount };
  } catch (_) {
    return { ok: false, usedRpc: false, updatedCount: 0 };
  }
}

export interface AwardWeeklyColorChallengePointsParams {
  familyId: string;
  weekKey: string;
  colorName: string;
  points: number;
  userName?: string | null;
  onFallbackAward?: (points: number, reason: string) => Promise<boolean | void> | boolean | void;
}

export interface AwardWeeklyColorChallengePointsResult {
  ok: boolean;
  usedRpc: boolean;
  alreadyAwarded: boolean;
  appliedDelta: number;
  newBalance?: number;
  txId?: string | null;
  reason: string;
  errorCode?: RpcBusinessErrorCode;
  errorMessage?: string;
}

export function buildWeeklyColorChallengeRewardReason(
  weekKey: string,
  colorName: string
): string {
  const normalizedWeek = String(weekKey || '').trim().toUpperCase();
  const normalizedColor = String(colorName || '컬러').trim() || '컬러';
  return `주간 컬러 챌린지 전원 달성 (${normalizedWeek} · ${normalizedColor})`;
}

/**
 * 주간 컬러 챌린지 전원 달성(+30P) 서버 측 중복 차단 지급
 * 1) award_weekly_color_challenge_points RPC (FOR UPDATE 잠금으로 동시 요청 직렬화)
 * 2) SQL 34번 미배포 시 point_transactions에서 family_id + weekKey 중복 선조회 후 1회만 지급
 */
export async function awardWeeklyColorChallengePointsWithFallback(
  client: SupabaseLikeClient,
  params: AwardWeeklyColorChallengePointsParams
): Promise<AwardWeeklyColorChallengePointsResult> {
  const {
    familyId,
    weekKey,
    colorName,
    points,
    userName = '가족',
    onFallbackAward,
  } = params;

  const normalizedWeek = String(weekKey || '').trim().toUpperCase();
  const reason = buildWeeklyColorChallengeRewardReason(normalizedWeek, colorName);

  try {
    const { data, error } = await client.rpc('award_weekly_color_challenge_points', {
      p_family_id: familyId,
      p_week_key: normalizedWeek,
      p_color_name: colorName,
      p_points: points,
      p_user_name: userName || '가족',
    });

    if (!error) {
      const row = Array.isArray(data) ? data[0] : data;
      const alreadyAwarded = Boolean(row?.already_awarded);
      const appliedDelta =
        typeof row?.applied_delta === 'number'
          ? row.applied_delta
          : alreadyAwarded
            ? 0
            : points;
      const newBalance =
        typeof row?.new_balance === 'number' ? row.new_balance : undefined;

      return {
        ok: true,
        usedRpc: true,
        alreadyAwarded,
        appliedDelta,
        newBalance,
        txId: row?.tx_id ?? null,
        reason,
      };
    }

    if (!isRpcFunctionMissingError(error)) {
      return {
        ok: false,
        usedRpc: true,
        alreadyAwarded: false,
        appliedDelta: 0,
        reason,
        errorCode: parseRpcBusinessErrorCode(error),
        errorMessage: error.message || '주간 컬러 챌린지 보너스 지급 실패',
      };
    }
  } catch (rpcException: any) {
    if (!isRpcFunctionMissingError(rpcException)) {
      return {
        ok: false,
        usedRpc: true,
        alreadyAwarded: false,
        appliedDelta: 0,
        reason,
        errorCode: parseRpcBusinessErrorCode(rpcException),
        errorMessage: rpcException?.message || '주간 컬러 챌린지 보너스 지급 예외',
      };
    }
  }

  // Fallback (SQL 34번 미배포 환경): point_transactions에서 동일 가족 + 동일 주차 보상 원장 확인
  try {
    const { data: existingRows, error: queryError } = await client
      .from('point_transactions')
      .select('id, title')
      .eq('family_id', familyId)
      .eq('tx_type', 'earn')
      .ilike('title', `%주간 컬러 챌린지%`)
      .ilike('title', `%${normalizedWeek}%`)
      .limit(1);

    if (queryError) {
      return {
        ok: false,
        usedRpc: false,
        alreadyAwarded: false,
        appliedDelta: 0,
        reason,
        errorCode: parseRpcBusinessErrorCode(queryError),
        errorMessage: queryError.message || '주간 컬러 챌린지 원장 조회 실패',
      };
    }

    if (Array.isArray(existingRows) && existingRows.length > 0) {
      return {
        ok: true,
        usedRpc: false,
        alreadyAwarded: true,
        appliedDelta: 0,
        txId: existingRows[0]?.id ?? null,
        reason,
      };
    }

    if (onFallbackAward) {
      const awarded = await onFallbackAward(points, reason);
      if (awarded === false) {
        return {
          ok: false,
          usedRpc: false,
          alreadyAwarded: false,
          appliedDelta: 0,
          reason,
          errorMessage: '포인트 지급 실패',
        };
      }
    }

    return {
      ok: true,
      usedRpc: false,
      alreadyAwarded: false,
      appliedDelta: points,
      reason,
    };
  } catch (err: any) {
    return {
      ok: false,
      usedRpc: false,
      alreadyAwarded: false,
      appliedDelta: 0,
      reason,
      errorCode: 'UNKNOWN_ERROR',
      errorMessage: err?.message || '주간 컬러 챌린지 보너스 폴백 실패',
    };
  }
}
