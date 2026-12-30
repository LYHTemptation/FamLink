import { Platform, Share } from 'react-native';
import { colors } from '../../theme/colors';
import {
  MAX_COLOR_COLLAGE_PHOTOS,
  computeAdaptiveCollageRects,
  type WeeklyColorArchiveEntry,
} from './colorChallengeConstants';

export const POSTCARD_CANVAS_WIDTH = 1080;
export const POSTCARD_CANVAS_HEIGHT = 1350;

const IMAGE_LOAD_TIMEOUT_MS = 10000;
const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

export interface PostcardExportPhoto {
  uri: string;
  authorName: string;
}

export interface PostcardExportMemo {
  authorName: string;
  text: string;
}

export interface ColorPostcardExportPayload {
  weekKey: string;
  weekLabel: string;
  colorId: string;
  colorName: string;
  swatchHex: string;
  accentTextHex: string;
  softBg: string;
  borderHex: string;
  status: WeeklyColorArchiveEntry['status'];
  statusLabel: string;
  participantCount: number;
  totalMembers: number;
  photos: PostcardExportPhoto[];
  memos: PostcardExportMemo[];
}

export type ColorPostcardExportMethod =
  | 'web-share'
  | 'web-download'
  | 'native-share'
  | 'cancelled'
  | 'error';

export interface ColorPostcardExportResult {
  ok: boolean;
  method: ColorPostcardExportMethod;
  fileName?: string;
  message?: string;
  failedPhotoCount?: number;
  error?: string;
}

export interface PostcardAuthorLookupInput {
  senderKey?: string;
  profileId?: string;
  sender?: string;
  senderObj?: any;
  senderName?: string | null;
}

export interface PostcardCoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface PostcardDrawableImage {
  naturalWidth?: number;
  naturalHeight?: number;
  width?: number;
  height?: number;
}

export interface PostcardExportDeps {
  platformOS?: string;
  shareNative?: (content: {
    title?: string;
    message: string;
  }) => Promise<{ action: string }>;
  dismissedAction?: string;
  createCanvas?: (width: number, height: number) => any;
  loadImage?: (uri: string) => Promise<PostcardDrawableImage | null>;
  webNavigator?: {
    share?: (data: any) => Promise<void>;
    canShare?: (data: any) => boolean;
  } | null;
  triggerWebDownload?: (blob: Blob, fileName: string) => void;
}

export function getPostcardStatusLabel(
  status: WeeklyColorArchiveEntry['status']
): string {
  if (status === 'completed') return '전원 완성';
  if (status === 'in_progress') return '진행 중';
  return '보존됨';
}

export function buildPostcardExportPayload(
  entry: WeeklyColorArchiveEntry,
  resolveAuthorName?: (input: PostcardAuthorLookupInput) => string
): ColorPostcardExportPayload {
  const spec = entry.colorSpec;
  const colorName = spec?.name || entry.colorId || '컬러';
  const swatchHex = spec?.hex || colors.primary;
  const accentTextHex = spec?.accentTextHex || colors.primaryText;
  const softBg = spec?.softBg || colors.primaryLight;
  const borderHex = spec?.borderHex || colors.borderDark;
  const effectiveTotal = Math.max(
    entry.totalMembers || 0,
    entry.participantCount || 0,
    1
  );

  const safeResolveName = (input: PostcardAuthorLookupInput): string => {
    if (resolveAuthorName) {
      const resolved = resolveAuthorName(input);
      if (resolved && resolved.trim()) return resolved.trim();
    }
    const direct =
      (typeof input.senderName === 'string' && input.senderName.trim()) ||
      (typeof input.senderObj?.name === 'string' &&
        input.senderObj.name.trim()) ||
      '';
    return direct || '가족';
  };

  const photos: PostcardExportPhoto[] = (entry.collagePhotos || [])
    .slice(0, MAX_COLOR_COLLAGE_PHOTOS)
    .filter((p) => Boolean(p && typeof p.uri === 'string' && p.uri.trim()))
    .map((photo) => ({
      uri: photo.uri.trim(),
      authorName: safeResolveName({
        senderKey: photo.senderKey,
        sender: photo.senderKey,
        senderName: photo.senderName,
      }),
    }));

  const memos: PostcardExportMemo[] = (entry.memos || []).map((memo) => ({
    authorName: safeResolveName({
      senderKey: memo.senderKey,
      profileId: memo.profileId,
      sender: memo.sender,
      senderObj: memo.senderObj,
      senderName: memo.senderName,
    }),
    text: typeof memo.text === 'string' ? memo.text.trim() : '',
  }));

  return {
    weekKey: entry.weekKey,
    weekLabel: entry.weekLabel,
    colorId: entry.colorId || spec?.id || 'color',
    colorName,
    swatchHex,
    accentTextHex,
    softBg,
    borderHex,
    status: entry.status,
    statusLabel: getPostcardStatusLabel(entry.status),
    participantCount: entry.participantCount || 0,
    totalMembers: effectiveTotal,
    photos,
    memos,
  };
}

export function buildPostcardFileName(
  weekKey: string,
  colorId: string
): string {
  const cleanWeek = String(weekKey || 'week')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanColor = String(colorId || 'color')
    .trim()
    .toLowerCase()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return `famlink-postcard-${cleanWeek || 'week'}-${cleanColor || 'color'}.png`;
}

export function buildPostcardShareText(
  payload: ColorPostcardExportPayload
): string {
  const lines: string[] = [
    `[FamLink 컬러 엽서] ${payload.weekLabel} · ${payload.colorName}의 기록`,
    `참여: ${payload.participantCount}/${payload.totalMembers}명 (${payload.statusLabel})`,
  ];

  if (payload.memos.length > 0) {
    lines.push('');
    for (const memo of payload.memos) {
      const body =
        memo.text || `사진으로 이번 주 ${payload.colorName} 컬러를 남겼어요.`;
      lines.push(`• ${memo.authorName}: ${body}`);
    }
  }

  lines.push('');
  lines.push(`— FamLink 우리 가족 컬러 도감 (${payload.weekKey})`);
  return lines.join('\n');
}

export function computeCoverCropRect(
  imgWidth: number,
  imgHeight: number,
  boxWidth: number,
  boxHeight: number
): PostcardCoverCropRect {
  const safeImgW = Math.max(1, imgWidth);
  const safeImgH = Math.max(1, imgHeight);
  const safeBoxW = Math.max(1, boxWidth);
  const safeBoxH = Math.max(1, boxHeight);

  const imgRatio = safeImgW / safeImgH;
  const boxRatio = safeBoxW / safeBoxH;

  if (imgRatio > boxRatio) {
    const sw = safeImgH * boxRatio;
    const sx = (safeImgW - sw) / 2;
    return { sx, sy: 0, sw, sh: safeImgH };
  }

  const sh = safeImgW / boxRatio;
  const sy = (safeImgH - sh) / 2;
  return { sx: 0, sy, sw: safeImgW, sh };
}

export function wrapCanvasText(
  measureWidth: (text: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized || maxLines <= 0 || maxWidth <= 0) return [];

  const lines: string[] = [];
  let current = '';

  const chars = Array.from(normalized);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const candidate = current + ch;
    if (measureWidth(candidate) <= maxWidth || current.length === 0) {
      current = candidate;
      continue;
    }

    if (lines.length === maxLines - 1) {
      let truncatedChars = Array.from(current.trimEnd());
      while (
        truncatedChars.length > 1 &&
        measureWidth(`${truncatedChars.join('')}…`) > maxWidth
      ) {
        truncatedChars.pop();
        while (
          truncatedChars.length > 1 &&
          /\s/.test(truncatedChars[truncatedChars.length - 1])
        ) {
          truncatedChars.pop();
        }
      }
      lines.push(`${truncatedChars.join('').trimEnd()}…`);
      return lines;
    }

    lines.push(current.trimEnd());
    current = ch === ' ' ? '' : ch;
  }

  if (current.trim().length > 0) {
    lines.push(current.trim());
  }

  return lines.slice(0, maxLines);
}

function drawRoundedRectPath(
  ctx: any,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function getStatusBadgeColors(
  payload: ColorPostcardExportPayload
): { bg: string; border: string; text: string } {
  if (payload.status === 'completed') {
    return {
      bg: colors.successLight,
      border: colors.successBorder,
      text: '#065F46',
    };
  }
  if (payload.status === 'in_progress') {
    return {
      bg: colors.primaryLight,
      border: colors.primaryAccentBorder,
      text: colors.primaryText,
    };
  }
  return {
    bg: colors.background,
    border: colors.borderDark,
    text: colors.text.secondary,
  };
}

export function drawColorPostcardOnContext(
  ctx: any,
  payload: ColorPostcardExportPayload,
  loadedImages: ReadonlyArray<PostcardDrawableImage | null>
): void {
  const W = POSTCARD_CANVAS_WIDTH;
  const H = POSTCARD_CANVAS_HEIGHT;

  // 1. 따뜻한 미색 종이 배경 (#FAF8F3)
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, W, H);

  // 은은한 상단/하단 웜 페이퍼 포인트 장식
  ctx.save();
  ctx.fillStyle = payload.softBg;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.arc(W - 90, 95, 190, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(95, H - 90, 170, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. 중앙 엽서 카드 프레임 (#FFFDF9)
  const cardX = 44;
  const cardY = 44;
  const cardW = W - cardX * 2;
  const cardH = H - cardY * 2;

  ctx.save();
  ctx.shadowColor = 'rgba(28, 25, 23, 0.08)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 10;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = colors.cardWarm;
  ctx.fill();
  ctx.restore();

  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.lineWidth = 3;
  ctx.strokeStyle = payload.borderHex;
  ctx.stroke();

  // 3. 상단 엽서 스탬프 헤더
  const innerX = cardX + 52;
  const innerRightX = cardX + cardW - 52;
  const headerTopY = cardY + 42;

  // 컬러 스와치 원형 배지
  const swatchCenterX = innerX + 34;
  const swatchCenterY = headerTopY + 38;
  ctx.save();
  ctx.beginPath();
  ctx.arc(swatchCenterX, swatchCenterY, 32, 0, Math.PI * 2);
  ctx.fillStyle = payload.swatchHex;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = colors.card;
  ctx.stroke();
  ctx.restore();

  // 우측 상태 배지 + 참여 인원
  const badgeStyle = getStatusBadgeColors(payload);
  ctx.font = `700 22px ${FONT_FAMILY}`;
  const badgeTextW = ctx.measureText(payload.statusLabel).width;
  const badgeW = Math.max(116, badgeTextW + 38);
  const badgeH = 42;
  const badgeX = innerRightX - badgeW;
  const badgeY = headerTopY + 4;

  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 21);
  ctx.fillStyle = badgeStyle.bg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = badgeStyle.border;
  ctx.stroke();

  ctx.fillStyle = badgeStyle.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(payload.statusLabel, badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);

  const participantText = `${payload.participantCount}/${payload.totalMembers}명 참여`;
  ctx.font = `700 22px ${FONT_FAMILY}`;
  const participantTextW = ctx.measureText(participantText).width;
  ctx.fillStyle = colors.text.secondary;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(participantText, innerRightX, badgeY + badgeH + 10);

  // 좌측 색상명 타이틀 & 주차 라벨
  const titleX = innerX + 86;
  const titleMaxW = Math.max(220, badgeX - titleX - 20);
  ctx.font = `800 40px ${FONT_FAMILY}`;
  ctx.fillStyle = payload.accentTextHex;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasText(
    (t) => ctx.measureText(t).width,
    `${payload.colorName}의 기록`,
    titleMaxW,
    1
  );
  ctx.fillText(titleLines[0] || `${payload.colorName}의 기록`, titleX, headerTopY + 2);

  const weekMaxW = Math.max(180, innerRightX - participantTextW - titleX - 20);
  ctx.font = `600 24px ${FONT_FAMILY}`;
  ctx.fillStyle = colors.text.secondary;
  const weekLines = wrapCanvasText(
    (t) => ctx.measureText(t).width,
    payload.weekLabel,
    weekMaxW,
    1
  );
  ctx.fillText(weekLines[0] || payload.weekLabel, titleX, headerTopY + 52);

  // 4. 적응형 컬러 사진 콜라주 (700×700 중앙 배치, 1~10장 빈 칸 없는 벤토 그리드)
  const collageSize = 700;
  const photoCount = payload.photos.length;
  const cellGap = photoCount >= 7 ? 12 : photoCount >= 5 ? 16 : 20;
  const cellRadius = photoCount >= 7 ? 16 : 22;
  const collageX = (W - collageSize) / 2;
  const collageY = headerTopY + 104;
  const cellRects = computeAdaptiveCollageRects(photoCount, collageSize, cellGap);

  for (const rect of cellRects) {
    const slotIdx = rect.index;
    const cx = collageX + rect.x;
    const cy = collageY + rect.y;
    const cw = rect.width;
    const ch = rect.height;
    const minSide = Math.min(cw, ch);

    const photo = payload.photos[slotIdx];
    const img = loadedImages[slotIdx] || null;
    const imgW = img ? img.naturalWidth || img.width || 0 : 0;
    const imgH = img ? img.naturalHeight || img.height || 0 : 0;

    ctx.save();
    drawRoundedRectPath(ctx, cx, cy, cw, ch, cellRadius);
    ctx.clip();

    if (img && imgW > 0 && imgH > 0) {
      const crop = computeCoverCropRect(imgW, imgH, cw, ch);
      ctx.drawImage(
        img,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        cx,
        cy,
        cw,
        ch
      );
    } else {
      // 빈 슬롯 또는 CORS/로드 실패 시 따뜻한 컬러 플레이스홀더 폴백
      ctx.fillStyle = payload.softBg;
      ctx.fillRect(cx, cy, cw, ch);

      const outerR = Math.max(24, Math.min(56, Math.round(minSide * 0.17)));
      const innerR = Math.max(10, Math.min(22, Math.round(minSide * 0.07)));
      const labelFontSize = Math.max(15, Math.min(22, Math.round(minSide * 0.08)));

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx + cw / 2, cy + ch / 2 - 8, outerR, 0, Math.PI * 2);
      ctx.fillStyle = payload.swatchHex;
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx + cw / 2, cy + ch / 2 - 8, innerR, 0, Math.PI * 2);
      ctx.fillStyle = payload.swatchHex;
      ctx.fill();

      ctx.font = `700 ${labelFontSize}px ${FONT_FAMILY}`;
      ctx.fillStyle = payload.accentTextHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `#${payload.colorName}`,
        cx + cw / 2,
        cy + ch / 2 + outerR
      );
    }

    // 작성자 배지 (사진이 존재하는 슬롯)
    if (photo && photo.authorName) {
      const isCompact = rect.colsInRow >= 3 || rect.rowCount >= 3;
      const badgeFontSize = isCompact ? 16 : 21;
      const padX = isCompact ? 10 : 15;
      const pillH = isCompact ? 28 : 38;
      const inset = isCompact ? 10 : 14;

      ctx.font = `700 ${badgeFontSize}px ${FONT_FAMILY}`;
      const label = wrapCanvasText(
        (t) => ctx.measureText(t).width,
        photo.authorName,
        Math.max(48, cw - inset * 2 - padX * 2),
        1
      )[0];
      if (label) {
        const pillTextW = ctx.measureText(label).width;
        const pillW = Math.min(cw - inset * 2, pillTextW + padX * 2);
        const pillX = cx + inset;
        const pillY = cy + ch - pillH - inset;
        drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
        ctx.fillStyle = 'rgba(28, 25, 23, 0.76)';
        ctx.fill();

        ctx.fillStyle = colors.text.inverse;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, pillX + padX, pillY + pillH / 2 + 1);
      }
    }

    ctx.restore();

    // 셀 외곽선
    drawRoundedRectPath(ctx, cx, cy, cw, ch, cellRadius);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = payload.borderHex;
    ctx.stroke();
  }

  // 5. 점선 엽서 구분선
  const dividerY = collageY + collageSize + 28;
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash([10, 10]);
  }
  ctx.moveTo(innerX, dividerY);
  ctx.lineTo(innerRightX, dividerY);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = colors.borderDark;
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') {
    ctx.setLineDash([]);
  }
  ctx.restore();

  // 6. 가족 한 줄 메모 섹션
  const memoHeaderY = dividerY + 22;
  ctx.font = `800 25px ${FONT_FAMILY}`;
  ctx.fillStyle = colors.text.primary;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    `가족의 한 줄 메모 (${payload.memos.length})`,
    innerX,
    memoHeaderY
  );

  const memoListTopY = memoHeaderY + 40;
  const maxVisibleMemos = 3;
  const visibleMemos = payload.memos.slice(0, maxVisibleMemos);
  const memoRowH = 54;
  const memoRowGap = 10;
  const innerWidth = innerRightX - innerX;

  if (visibleMemos.length === 0) {
    drawRoundedRectPath(ctx, innerX, memoListTopY, innerWidth, 64, 18);
    ctx.fillStyle = colors.card;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = colors.border;
    ctx.stroke();

    ctx.font = `600 22px ${FONT_FAMILY}`;
    ctx.fillStyle = colors.text.secondary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `이번 주 ${payload.colorName} 컬러로 채운 우리 가족의 기록이에요.`,
      innerX + 22,
      memoListTopY + 32
    );
  } else {
    visibleMemos.forEach((memo, idx) => {
      const rowY = memoListTopY + idx * (memoRowH + memoRowGap);
      drawRoundedRectPath(ctx, innerX, rowY, innerWidth, memoRowH, 16);
      ctx.fillStyle = colors.card;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = colors.border;
      ctx.stroke();

      // 작성자 이름
      ctx.font = `800 22px ${FONT_FAMILY}`;
      const authorLabel =
        wrapCanvasText(
          (t) => ctx.measureText(t).width,
          memo.authorName,
          150,
          1
        )[0] || '가족';
      const authorW = ctx.measureText(authorLabel).width;

      ctx.fillStyle = payload.accentTextHex;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(authorLabel, innerX + 20, rowY + memoRowH / 2 + 1);

      // 구분 점
      const dotX = innerX + 20 + authorW + 14;
      ctx.beginPath();
      ctx.arc(dotX, rowY + memoRowH / 2, 3, 0, Math.PI * 2);
      ctx.fillStyle = colors.borderDark;
      ctx.fill();

      // 한 줄 메모 본문
      const textX = dotX + 14;
      const textMaxW = Math.max(120, innerRightX - 20 - textX);
      const rawBody =
        memo.text || `사진으로 이번 주 ${payload.colorName} 컬러를 남겼어요.`;
      ctx.font = `500 22px ${FONT_FAMILY}`;
      ctx.fillStyle = memo.text ? colors.text.primary : colors.text.secondary;
      const wrappedBody = wrapCanvasText(
        (t) => ctx.measureText(t).width,
        rawBody,
        textMaxW,
        1
      );
      ctx.fillText(wrappedBody[0] || rawBody, textX, rowY + memoRowH / 2 + 1);
    });

    const extraCount = payload.memos.length - visibleMemos.length;
    if (extraCount > 0) {
      const extraY =
        memoListTopY +
        visibleMemos.length * memoRowH +
        Math.max(0, visibleMemos.length - 1) * memoRowGap +
        12;
      ctx.font = `600 20px ${FONT_FAMILY}`;
      ctx.fillStyle = colors.text.secondary;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(
        `외 ${extraCount}명의 한 줄 메모가 더 담겨 있어요`,
        innerRightX,
        extraY
      );
    }
  }

  // 7. 하단 'FamLink' 미니 각인
  const footerDividerY = cardY + cardH - 76;
  ctx.beginPath();
  ctx.moveTo(innerX, footerDividerY);
  ctx.lineTo(innerRightX, footerDividerY);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = colors.divider;
  ctx.stroke();

  const footerTextY = footerDividerY + 38;
  ctx.beginPath();
  ctx.arc(innerX + 8, footerTextY, 7, 0, Math.PI * 2);
  ctx.fillStyle = colors.primary;
  ctx.fill();

  ctx.font = `800 24px ${FONT_FAMILY}`;
  ctx.fillStyle = colors.text.primary;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('FamLink', innerX + 24, footerTextY + 1);

  const brandW = ctx.measureText('FamLink').width;
  ctx.font = `600 20px ${FONT_FAMILY}`;
  ctx.fillStyle = colors.text.secondary;
  ctx.fillText('Color Postcard', innerX + 24 + brandW + 12, footerTextY + 1);

  ctx.font = `700 20px ${FONT_FAMILY}`;
  ctx.fillStyle = colors.text.secondary;
  ctx.textAlign = 'right';
  ctx.fillText(payload.weekKey, innerRightX, footerTextY + 1);
}

export function loadWebImageWithCors(
  uri: string
): Promise<PostcardDrawableImage | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof window.Image === 'undefined') {
      resolve(null);
      return;
    }

    let settled = false;
    const finish = (value: PostcardDrawableImage | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };

    const timer = setTimeout(() => finish(null), IMAGE_LOAD_TIMEOUT_MS);
    const trimmed = String(uri || '').trim();
    if (!trimmed) {
      finish(null);
      return;
    }

    const isInlineUri =
      trimmed.startsWith('data:') || trimmed.startsWith('blob:');
    const isHttpUri =
      trimmed.startsWith('http://') || trimmed.startsWith('https://');

    const tryCorsFetchRetry = () => {
      if (
        !isHttpUri ||
        typeof fetch !== 'function' ||
        typeof URL === 'undefined' ||
        typeof URL.createObjectURL !== 'function'
      ) {
        finish(null);
        return;
      }

      fetch(trimmed, { mode: 'cors', cache: 'no-cache' })
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob || settled) {
            finish(null);
            return;
          }
          const objectUrl = URL.createObjectURL(blob);
          const retryImg = new window.Image();
          const scheduleRevoke = () => {
            setTimeout(() => {
              try {
                URL.revokeObjectURL(objectUrl);
              } catch {
                // ignore revoke errors
              }
            }, 5000);
          };
          retryImg.onload = () => {
            scheduleRevoke();
            if ((retryImg.naturalWidth || retryImg.width || 0) > 0) {
              finish(retryImg);
            } else {
              finish(null);
            }
          };
          retryImg.onerror = () => {
            scheduleRevoke();
            finish(null);
          };
          retryImg.src = objectUrl;
        })
        .catch(() => finish(null));
    };

    try {
      const img = new window.Image();
      if (!isInlineUri) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if ((img.naturalWidth || img.width || 0) > 0) {
          finish(img);
        } else {
          tryCorsFetchRetry();
        }
      };
      img.onerror = () => {
        tryCorsFetchRetry();
      };
      img.src = trimmed;
    } catch {
      finish(null);
    }
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  if (typeof fetch === 'function') {
    const response = await fetch(dataUrl);
    return response.blob();
  }
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(parts[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function canvasToPngBlob(canvas: any): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      try {
        canvas.toBlob((blob: Blob | null) => {
          if (blob) {
            resolve(blob);
            return;
          }
          try {
            const dataUrl = canvas.toDataURL('image/png');
            dataUrlToBlob(dataUrl).then(resolve, reject);
          } catch (fallbackErr) {
            reject(fallbackErr);
          }
        }, 'image/png');
        return;
      } catch (err) {
        reject(err);
        return;
      }
    }

    try {
      const dataUrl = canvas.toDataURL('image/png');
      dataUrlToBlob(dataUrl).then(resolve, reject);
    } catch (err) {
      reject(err);
    }
  });
}

function defaultTriggerWebDownload(blob: Blob, fileName: string): void {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    throw new Error('브라우저 다운로드 기능을 사용할 수 없어요.');
  }

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // ignore revoke errors
    }
  }, 1000);
}

export async function exportColorPostcard(
  payload: ColorPostcardExportPayload,
  deps: PostcardExportDeps = {}
): Promise<ColorPostcardExportResult> {
  const activePlatform = deps.platformOS ?? Platform.OS;

  // 모바일 네이티브 환경: React Native Share.share 안전 폴백
  if (activePlatform !== 'web') {
    const shareText = buildPostcardShareText(payload);
    const title = `[FamLink] ${payload.weekLabel} · ${payload.colorName}의 기록`;
    const shareFn =
      deps.shareNative ||
      ((content: { title?: string; message: string }) => Share.share(content));
    const dismissedAction = deps.dismissedAction ?? Share.dismissedAction;

    try {
      const result = await shareFn({ title, message: shareText });
      if (result && result.action === dismissedAction) {
        return { ok: false, method: 'cancelled', message: shareText };
      }
      return { ok: true, method: 'native-share', message: shareText };
    } catch (err: any) {
      return {
        ok: false,
        method: 'error',
        error: err?.message || '공유 시트를 열지 못했어요.',
      };
    }
  }

  // 웹 환경: HTML5 Canvas (1080×1350, 4:5) PNG 생성 및 공유/다운로드
  const fileName = buildPostcardFileName(payload.weekKey, payload.colorId);
  const createCanvas =
    deps.createCanvas ||
    ((width: number, height: number) => {
      if (typeof document === 'undefined') return null;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    });

  const canvas = createCanvas(POSTCARD_CANVAS_WIDTH, POSTCARD_CANVAS_HEIGHT);
  if (!canvas || typeof canvas.getContext !== 'function') {
    return {
      ok: false,
      method: 'error',
      fileName,
      error: '브라우저 캔버스를 초기화하지 못했어요.',
    };
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      ok: false,
      method: 'error',
      fileName,
      error: '2D 캔버스 컨텍스트를 열지 못했어요.',
    };
  }

  const loadImage = deps.loadImage || loadWebImageWithCors;
  const targetPhotos = payload.photos.slice(0, 4);
  const loadedImages = await Promise.all(
    targetPhotos.map((photo) => loadImage(photo.uri).catch(() => null))
  );
  const failedPhotoCount = loadedImages.filter((img) => img === null).length;

  try {
    drawColorPostcardOnContext(ctx, payload, loadedImages);
    const pngBlob = await canvasToPngBlob(canvas);

    // Web Share API 파일 공유 지원 시 우선 시도
    const nav =
      deps.webNavigator !== undefined
        ? deps.webNavigator
        : typeof navigator !== 'undefined'
        ? navigator
        : null;

    if (
      nav &&
      typeof nav.share === 'function' &&
      typeof nav.canShare === 'function' &&
      typeof File !== 'undefined'
    ) {
      try {
        const shareFile = new File([pngBlob], fileName, { type: 'image/png' });
        if (nav.canShare({ files: [shareFile] })) {
          await nav.share({
            files: [shareFile],
            title: `[FamLink] ${payload.weekLabel} · ${payload.colorName}의 기록`,
            text: buildPostcardShareText(payload),
          });
          return {
            ok: true,
            method: 'web-share',
            fileName,
            failedPhotoCount,
          };
        }
      } catch (shareErr: any) {
        if (shareErr?.name === 'AbortError') {
          return {
            ok: false,
            method: 'cancelled',
            fileName,
            failedPhotoCount,
          };
        }
        // 파일 공유 미지원/권한 거절 시 PNG 다운로드로 안전 폴백
      }
    }

    const triggerDownload = deps.triggerWebDownload || defaultTriggerWebDownload;
    triggerDownload(pngBlob, fileName);

    return {
      ok: true,
      method: 'web-download',
      fileName,
      failedPhotoCount,
    };
  } catch (err: any) {
    return {
      ok: false,
      method: 'error',
      fileName,
      failedPhotoCount,
      error: err?.message || '컬러 엽서 이미지를 생성하지 못했어요.',
    };
  }
}
