/**
 * FamLink 포토북 스튜디오 — 가족 공유 사진 추출(주간 컬러 챌린지 메타 태깅 포함) & 필터 순수 헬퍼
 *
 * React Native 런타임 의존성 없이 순수 TypeScript로 작성되어
 * PhotobookStudioScreen · PhotobookEditorModals · Node 단위 테스트에서 동일 구현을 공유합니다.
 */

export interface PhotobookChatPhotoColorSpec {
  id: string;
  name: string;
  hex: string;
  accentTextHex?: string;
  softBg?: string;
  borderHex?: string;
  weekKey: string;
}

export interface PhotobookChatPhotoItem {
  id: string;
  uri: string;
  sender: string;
  createdAt: string;
  caption?: string;
  colorSpec?: PhotobookChatPhotoColorSpec | null;
}

export type PhotobookPhotoTrayFilter = 'all' | 'color_collage' | 'color_challenge';

export const COLOR_COLLAGE_URI_PREFIX = 'color-collage://';

/**
 * 주차 키('2026-W16')를 포토북 슬롯용 가상 컬러 콜라주 URI로 변환합니다.
 * 예: 'color-collage://2026-W16'
 */
export function buildColorCollageUri(weekKey: string): string {
  const clean = String(weekKey || '').trim().toUpperCase();
  return clean ? `${COLOR_COLLAGE_URI_PREFIX}${clean}` : '';
}

/**
 * 포토북 슬롯 URI가 주간 컬러 콜라주('color-collage://YYYY-Www')이면 주차 키를 반환합니다.
 */
export function parseColorCollageWeekKey(uri?: string | null): string | null {
  if (typeof uri !== 'string') return null;
  const trimmed = uri.trim();
  if (!trimmed.toLowerCase().startsWith(COLOR_COLLAGE_URI_PREFIX)) return null;
  const weekKey = trimmed.slice(COLOR_COLLAGE_URI_PREFIX.length).trim().toUpperCase();
  return weekKey || null;
}

export interface ParsedColorMissionLike {
  weekKey: string;
  colorId: string;
  colorSpec: {
    id?: string;
    name?: string;
    hex?: string;
    accentTextHex?: string;
    softBg?: string;
    borderHex?: string;
  } | null;
  bodyText?: string;
}

export interface ExtractPhotobookChatPhotosDeps {
  extractFeedReactions: (rawText?: string | null) => {
    cleanText: string;
    reactions: Record<string, string[]>;
    isEdited: boolean;
  };
  parseColorMissionText: (rawText?: string | null) => ParsedColorMissionLike | null;
  fallbackColors?: {
    primary: string;
    textPrimary: string;
    primaryLight: string;
    primaryBorder: string;
  };
}

const DELETED_MESSAGE_SENTINEL = '[삭제된 메시지입니다]';

function stripLegacyReplyPrefix(text: string): string {
  if (!text.startsWith('[답장:')) return text;
  const closeIdx = text.indexOf(']');
  if (closeIdx === -1) return text;
  return text.slice(closeIdx + 1).trim();
}

/**
 * messages 배열에서 포토북 수록용 가족 공유 사진 목록을 추출하고,
 * 컬러 챌린지 게시글([COLOR_MISSION:weekKey:colorId])에는 colorSpec 메타 정보를 태깅합니다.
 */
export function extractPhotobookChatPhotos(
  messages: any[] | null | undefined,
  deps: ExtractPhotobookChatPhotosDeps
): PhotobookChatPhotoItem[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];

  const fallback = deps.fallbackColors || {
    primary: '#FF6B47',
    textPrimary: '#1C1917',
    primaryLight: '#FFF5F2',
    primaryBorder: '#FFE8E0',
  };

  const results: PhotobookChatPhotoItem[] = [];

  for (let idx = 0; idx < messages.length; idx++) {
    const m = messages[idx];
    if (!m || typeof m !== 'object' || m.is_deleted) continue;

    const rawText = typeof m.text === 'string' ? m.text : '';
    const trimmedRawText = rawText.trim();
    const isDataImageText = trimmedRawText.startsWith('data:image');

    const imageUrl = typeof m.image_url === 'string' ? m.image_url.trim() : '';
    const legacyImage = typeof m.image === 'string' ? m.image.trim() : '';
    const uri = imageUrl || legacyImage || (isDataImageText ? trimmedRawText : '');
    if (!uri) continue;

    let parsedMission: ParsedColorMissionLike | null = null;
    let cleanCaption = '';
    if (!isDataImageText && rawText) {
      const cleanText = deps.extractFeedReactions(rawText).cleanText.trim();
      // FamLink DB 소프트 삭제 규약(text = '[삭제된 메시지입니다]')은 stale image가 남아도 제외
      if (cleanText === DELETED_MESSAGE_SENTINEL) continue;

      const missionCandidate = stripLegacyReplyPrefix(cleanText);
      if (missionCandidate) {
        parsedMission = deps.parseColorMissionText(missionCandidate);
        cleanCaption = parsedMission
          ? String(parsedMission.bodyText || '').trim()
          : missionCandidate;
      }
    }

    const colorSpec: PhotobookChatPhotoColorSpec | null = parsedMission
      ? {
          id: parsedMission.colorSpec?.id || parsedMission.colorId,
          name: parsedMission.colorSpec?.name || '컬러',
          hex: parsedMission.colorSpec?.hex || fallback.primary,
          accentTextHex: parsedMission.colorSpec?.accentTextHex || fallback.textPrimary,
          softBg: parsedMission.colorSpec?.softBg || fallback.primaryLight,
          borderHex: parsedMission.colorSpec?.borderHex || fallback.primaryBorder,
          weekKey: parsedMission.weekKey,
        }
      : null;

    results.push({
      id: m.id !== undefined && m.id !== null && String(m.id).trim() ? String(m.id) : `photo-${idx}`,
      uri,
      sender: m.sender || m.userName || '가족',
      createdAt: m.createdAt || m.created_at || '최근',
      caption: cleanCaption || undefined,
      colorSpec,
    });
  }

  return results;
}

/**
 * 사진 선택 모달의 필터 상태('all' | 'color_challenge')에 따라 가족 공유 사진 목록을 반환합니다.
 */
export function filterPhotobookChatPhotos(
  chatPhotos: PhotobookChatPhotoItem[] | null | undefined,
  filter: PhotobookPhotoTrayFilter
): PhotobookChatPhotoItem[] {
  const safeList = Array.isArray(chatPhotos) ? chatPhotos : [];
  if (filter === 'color_challenge') {
    return safeList.filter((item) => Boolean(item?.colorSpec));
  }
  return safeList;
}
