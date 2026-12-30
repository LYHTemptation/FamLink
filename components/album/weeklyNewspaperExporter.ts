/**
 * FamLink Weekly Newspaper & 4-Cut Comic Exporter
 * - 웹: Canvas 2D PNG 렌더링 후 Web Share API 또는 파일 다운로드
 * - 모바일 네이티브: React Native Share.share 요약 공유
 */

import { Platform, Share } from 'react-native';
import { colors } from '../../theme/colors';
import { computeAdaptiveCollageRects } from '../feed/colorChallengeConstants';
import type {
  WeeklyFourCutComic,
  WeeklyMagazineIssue,
  WeeklyNewspaperCopy,
} from '../../services/weeklyDigestService';

export const NEWSPAPER_CANVAS_WIDTH = 1080;
export const NEWSPAPER_CANVAS_HEIGHT = 1480;

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';

export interface WeeklyExportResult {
  ok: boolean;
  method: 'web-share' | 'web-download' | 'native-share' | 'cancelled' | 'error';
  fileName?: string;
  message?: string;
  error?: string;
}

function drawRoundedRect(
  ctx: any,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(ctx: any, text: string, maxWidth: number, maxLines: number): string[] {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\n') {
      lines.push(current);
      current = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const candidate = current + ch;
    const width = ctx.measureText ? ctx.measureText(candidate).width : candidate.length * 14;
    if (width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

async function loadWebImage(uri: string): Promise<HTMLImageElement | null> {
  const WebImageCtor = (globalThis as any)?.Image;
  if (typeof WebImageCtor !== 'function' || !uri) return null;
  return new Promise((resolve) => {
    const img = new WebImageCtor();
    const timer = setTimeout(() => resolve(null), 8000);
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = uri;
  });
}

function triggerWebBlobDownload(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export function buildWeeklyNewspaperShareText(
  issue: WeeklyMagazineIssue,
  copy: WeeklyNewspaperCopy
): string {
  const lines = [
    `[우리 가족 주간 신문 · ${issue.issueLabel} (${issue.weekLabel})]`,
    `이번 주 컬러: ${issue.colorSpec.name} (${issue.colorSpec.shortTag})`,
    '',
    `헤드라인: ${copy.headline}`,
    ...copy.editorialLines.map((l) => `• ${l}`),
    '',
    `이주의 한 마디: ${copy.quoteOfTheWeek}`,
  ];
  if (issue.mvp) {
    lines.push(`이주의 MVP: ${issue.mvp.name} (${issue.mvp.summaryText})`);
  }
  if (issue.bestSmallTalk) {
    lines.push(`베스트 문답: "${issue.bestSmallTalk.topic}" (${issue.bestSmallTalk.answeredCount}명 참여)`);
  }
  lines.push('', '— FamLink 우리 가족 주간 잡지');
  return lines.join('\n');
}

export async function exportWeeklyNewspaper(
  issue: WeeklyMagazineIssue,
  copy: WeeklyNewspaperCopy
): Promise<WeeklyExportResult> {
  const shareText = buildWeeklyNewspaperShareText(issue, copy);
  const fileName = `famlink-weekly-newspaper-${issue.weekKey.toLowerCase()}.png`;

  if (Platform.OS !== 'web') {
    try {
      const res = await Share.share({
        title: `우리 가족 주간 신문 ${issue.issueLabel}`,
        message: shareText,
      });
      if (res.action === Share.dismissedAction) {
        return { ok: false, method: 'cancelled' };
      }
      return { ok: true, method: 'native-share', message: '주간 신문을 공유했어요.' };
    } catch (err: any) {
      return { ok: false, method: 'error', error: err?.message || '공유에 실패했어요.' };
    }
  }

  try {
    if (typeof document === 'undefined') {
      return { ok: false, method: 'error', error: '브라우저 환경을 찾을 수 없어요.' };
    }
    const canvas = document.createElement('canvas');
    canvas.width = NEWSPAPER_CANVAS_WIDTH;
    canvas.height = NEWSPAPER_CANVAS_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, method: 'error', error: '캔버스 생성에 실패했어요.' };
    }

    // 1. Warm paper background
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, NEWSPAPER_CANVAS_WIDTH, NEWSPAPER_CANVAS_HEIGHT);

    // Outer newspaper border
    drawRoundedRect(ctx, 36, 36, NEWSPAPER_CANVAS_WIDTH - 72, NEWSPAPER_CANVAS_HEIGHT - 72, 28);
    ctx.fillStyle = '#FFFDF9';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = colors.borderDark;
    ctx.stroke();

    // Top color accent bar
    drawRoundedRect(ctx, 64, 64, NEWSPAPER_CANVAS_WIDTH - 128, 12, 6);
    ctx.fillStyle = issue.colorSpec.hex;
    ctx.fill();

    // Masthead
    ctx.fillStyle = colors.text.secondary;
    ctx.font = `700 22px ${FONT_FAMILY}`;
    ctx.fillText(`FAMLINK WEEKLY · ${issue.issueLabel} · ${issue.weekLabel}`, 68, 120);

    // Color badge
    ctx.fillStyle = issue.colorSpec.softBg;
    drawRoundedRect(ctx, NEWSPAPER_CANVAS_WIDTH - 240, 92, 172, 42, 21);
    ctx.fill();
    ctx.fillStyle = issue.colorSpec.accentTextHex;
    ctx.font = `800 20px ${FONT_FAMILY}`;
    ctx.fillText(`● ${issue.colorSpec.name} 테마`, NEWSPAPER_CANVAS_WIDTH - 216, 120);

    // Divider
    ctx.fillStyle = colors.borderDark;
    ctx.fillRect(68, 146, NEWSPAPER_CANVAS_WIDTH - 136, 2);

    // Headline
    ctx.fillStyle = colors.text.primary;
    ctx.font = `900 40px ${FONT_FAMILY}`;
    const headlineLines = wrapTextLines(ctx, copy.headline, NEWSPAPER_CANVAS_WIDTH - 136, 2);
    let cursorY = 204;
    for (const line of headlineLines) {
      ctx.fillText(line, 68, cursorY);
      cursorY += 52;
    }

    // 3-line Editorial
    cursorY += 8;
    ctx.fillStyle = colors.text.secondary;
    ctx.font = `600 24px ${FONT_FAMILY}`;
    for (const line of copy.editorialLines) {
      const wrapped = wrapTextLines(ctx, `• ${line}`, NEWSPAPER_CANVAS_WIDTH - 136, 2);
      for (const wl of wrapped) {
        ctx.fillText(wl, 68, cursorY);
        cursorY += 34;
      }
    }

    // Adaptive Bento Collage (1~10 photos) — dynamically clamped so footer never overlaps bottom imprint
    const collageTop = Math.max(cursorY + 18, 430);
    const footerBoxHeight = 272;
    const footerGap = 28;
    const maxCollageSize = Math.max(
      340,
      NEWSPAPER_CANVAS_HEIGHT - 102 - footerBoxHeight - footerGap - collageTop
    );
    const collageSize = Math.min(540, maxCollageSize);
    const collageX = (NEWSPAPER_CANVAS_WIDTH - collageSize) / 2;

    if (issue.photos.length === 0) {
      drawRoundedRect(ctx, collageX, collageTop, collageSize, collageSize, 20);
      ctx.fillStyle = issue.colorSpec.softBg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = issue.colorSpec.borderHex;
      ctx.stroke();
      ctx.fillStyle = issue.colorSpec.accentTextHex;
      ctx.font = `800 28px ${FONT_FAMILY}`;
      ctx.fillText(
        `${issue.colorSpec.shortTag} 이번 주 컬러 기록`,
        collageX + 44,
        collageTop + collageSize / 2
      );
    } else {
      const loadedImages = await Promise.all(
        issue.photos.map((p) => loadWebImage(p.uri))
      );
      const rects = computeAdaptiveCollageRects(issue.photos.length, collageSize, 10);

      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const rx = collageX + r.x;
        const ry = collageTop + r.y;
        ctx.save();
        drawRoundedRect(ctx, rx, ry, r.width, r.height, 14);
        ctx.clip();
        const img = loadedImages[i];
        if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
          const imgRatio = img.naturalWidth / img.naturalHeight;
          const boxRatio = r.width / r.height;
          let sx = 0;
          let sy = 0;
          let sw = img.naturalWidth;
          let sh = img.naturalHeight;
          if (imgRatio > boxRatio) {
            sw = img.naturalHeight * boxRatio;
            sx = (img.naturalWidth - sw) / 2;
          } else {
            sh = img.naturalWidth / boxRatio;
            sy = (img.naturalHeight - sh) / 2;
          }
          ctx.drawImage(img, sx, sy, sw, sh, rx, ry, r.width, r.height);
        } else {
          ctx.fillStyle = issue.colorSpec.softBg;
          ctx.fillRect(rx, ry, r.width, r.height);
          ctx.fillStyle = issue.colorSpec.accentTextHex;
          ctx.font = `700 22px ${FONT_FAMILY}`;
          ctx.fillText(`${issue.colorSpec.shortTag}`, rx + 18, ry + r.height / 2);
        }
        ctx.restore();
      }
    }

    // Best Q&A + MVP box
    const footerTop = collageTop + collageSize + footerGap;
    drawRoundedRect(ctx, 68, footerTop, NEWSPAPER_CANVAS_WIDTH - 136, footerBoxHeight, 20);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = colors.borderDark;
    ctx.stroke();

    ctx.fillStyle = colors.primaryText;
    ctx.font = `800 22px ${FONT_FAMILY}`;
    ctx.fillText('이주의 한 마디 & 베스트 문답', 96, footerTop + 42);

    ctx.fillStyle = colors.text.primary;
    ctx.font = `700 23px ${FONT_FAMILY}`;
    const quoteLines = wrapTextLines(ctx, copy.quoteOfTheWeek, NEWSPAPER_CANVAS_WIDTH - 196, 2);
    let qy = footerTop + 82;
    for (const ql of quoteLines) {
      ctx.fillText(ql, 96, qy);
      qy += 32;
    }

    if (issue.bestSmallTalk) {
      ctx.fillStyle = colors.text.secondary;
      ctx.font = `700 20px ${FONT_FAMILY}`;
      const talkText = `Q. ${issue.bestSmallTalk.topic} (${issue.bestSmallTalk.answeredCount}명 참여)`;
      const talkLines = wrapTextLines(ctx, talkText, NEWSPAPER_CANVAS_WIDTH - 196, 2);
      qy = Math.max(qy + 8, footerTop + 150);
      for (const tl of talkLines) {
        ctx.fillText(tl, 96, qy);
        qy += 28;
      }
    }

    if (issue.mvp) {
      ctx.fillStyle = colors.primaryText;
      ctx.font = `800 20px ${FONT_FAMILY}`;
      ctx.fillText(
        `이주의 MVP · ${issue.mvp.name} (${issue.mvp.summaryText})`,
        96,
        footerTop + footerBoxHeight - 28
      );
    }

    // Footer imprint
    ctx.fillStyle = colors.text.subtle;
    ctx.font = `700 20px ${FONT_FAMILY}`;
    ctx.fillText('FamLink · 우리 가족 주간 잡지', 68, NEWSPAPER_CANVAS_HEIGHT - 64);

    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!blob) {
      return { ok: false, method: 'error', error: '이미지 변환에 실패했어요.' };
    }

    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    if (nav?.share && typeof File !== 'undefined') {
      const file = new File([blob], fileName, { type: 'image/png' });
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        try {
          await nav.share({
            title: `우리 가족 주간 신문 ${issue.issueLabel}`,
            text: copy.headline,
            files: [file],
          });
          return { ok: true, method: 'web-share', fileName, message: '주간 신문을 공유했어요.' };
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            return { ok: false, method: 'cancelled' };
          }
        }
      }
    }

    triggerWebBlobDownload(blob, fileName);
    return { ok: true, method: 'web-download', fileName, message: '주간 신문 이미지를 저장했어요.' };
  } catch (err: any) {
    return { ok: false, method: 'error', error: err?.message || '신문 저장에 실패했어요.' };
  }
}

export async function exportWeeklyFourCutComic(
  issue: WeeklyMagazineIssue,
  comic: WeeklyFourCutComic
): Promise<WeeklyExportResult> {
  const isSvg = comic.imageDataUrl.startsWith('data:image/svg+xml');
  const ext = isSvg ? 'svg' : 'png';
  const fileName = `famlink-weekly-comic-${issue.weekKey.toLowerCase()}.${ext}`;
  const shareText = [
    `[${comic.storyTitle}]`,
    ...comic.panelCaptions,
    '',
    '— FamLink 우리 가족 주간 잡지 4컷 동화',
  ].join('\n');

  if (Platform.OS !== 'web') {
    try {
      const res = await Share.share({
        title: comic.storyTitle,
        message: shareText,
      });
      if (res.action === Share.dismissedAction) {
        return { ok: false, method: 'cancelled' };
      }
      return { ok: true, method: 'native-share', message: '4컷 동화를 공유했어요.' };
    } catch (err: any) {
      return { ok: false, method: 'error', error: err?.message || '공유에 실패했어요.' };
    }
  }

  try {
    const resp = await fetch(comic.imageDataUrl);
    const blob = await resp.blob();
    const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
    if (nav?.share && typeof File !== 'undefined' && !isSvg) {
      const file = new File([blob], fileName, { type: blob.type || 'image/png' });
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        try {
          await nav.share({
            title: comic.storyTitle,
            text: comic.panelCaptions[0],
            files: [file],
          });
          return { ok: true, method: 'web-share', fileName, message: '4컷 동화를 공유했어요.' };
        } catch (shareErr: any) {
          if (shareErr?.name === 'AbortError') {
            return { ok: false, method: 'cancelled' };
          }
        }
      }
    }
    triggerWebBlobDownload(blob, fileName);
    return { ok: true, method: 'web-download', fileName, message: '4컷 동화 이미지를 저장했어요.' };
  } catch (err: any) {
    return { ok: false, method: 'error', error: err?.message || '4컷 동화 저장에 실패했어요.' };
  }
}
