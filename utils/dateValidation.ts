/**
 * YYYY-MM-DD 형식의 실존 달력 날짜 유효성 검증 유틸리티
 * - 2026-13-45, 2026-02-29(비윤년), 2026-04-31 등 존재하지 않는 날짜를 원천 차단합니다.
 */
export function isValidCalendarDate(dateStr?: string | null): boolean {
  if (typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export function isValidUuid(val?: string | null): boolean {
  if (!val || typeof val !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
}

/**
 * 캘린더 일정 시각 토큰("19:00", "오후 7:30", "오후 7시 30분", "19시" 등)을 분(0~1440) 단위로 변환합니다.
 */
function parseTimeTokenToMinutes(token: string): number | null {
  const trimmed = (token || '').trim();
  if (!trimmed) return null;

  const ampmMatch = trimmed.match(
    /^(오전|오후|am|pm)\s*(\d{1,2})(?:(?::|\s*시\s*)(\d{1,2})\s*분?|\s*시)?$/i
  );
  if (ampmMatch) {
    const marker = ampmMatch[1].toLowerCase();
    let hours = Number(ampmMatch[2]);
    const mins = ampmMatch[3] ? Number(ampmMatch[3]) : 0;
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    if ((marker === '오후' || marker === 'pm') && hours < 12) hours += 12;
    if ((marker === '오전' || marker === 'am') && hours === 12) hours = 0;
    return hours * 60 + mins;
  }

  const koreanHourMatch = trimmed.match(/^(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분?)?$/);
  if (koreanHourMatch) {
    const hours = Number(koreanHourMatch[1]);
    const mins = koreanHourMatch[2] ? Number(koreanHourMatch[2]) : 0;
    if (hours === 24 && mins === 0) return 24 * 60;
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    return hours * 60 + mins;
  }

  const hhmmMatch = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (hhmmMatch) {
    const hours = Number(hhmmMatch[1]);
    const mins = Number(hhmmMatch[2]);
    if (hours === 24 && mins === 0) return 24 * 60;
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    return hours * 60 + mins;
  }

  return null;
}

/**
 * 현재 시각(now) 기준으로 해당 일정이 실제로 '진행 중'인지 판별합니다.
 * - 다일 일정: 시작일~종료일 사이이며, 시작 당일에 시작 시각이 명시된 경우 해당 시각 이후부터, 종료 당일에 종료 시각이 명시된 경우 해당 시각까지 진행 중
 * - 당일 시간 범위("14:00 ~ 16:00"): 해당 시간대 내일 때만 진행 중
 * - 당일 단일 시각("19:00", "오후 7시"): 시작 시각 ~ 시작 + 60분 이내일 때만 진행 중 (이전/이후는 D-Day 표시)
 * - 당일 '종일' / '하루 종일': 진행 중, '시간 미정' 등은 D-Day 표시
 */
export function isCalendarEventOngoing(
  event: { date?: string; endDate?: string; end_date?: string; time?: string },
  now: Date = new Date()
): boolean {
  if (!event?.date || !isValidCalendarDate(event.date)) return false;

  const startDateStr = event.date.trim();
  const rawEnd = (event.endDate || event.end_date || startDateStr).trim();
  const endDateStr = isValidCalendarDate(rawEnd) ? rawEnd : startDateStr;

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;

  if (todayStr < startDateStr || todayStr > endDateStr) {
    return false;
  }

  const isMultiDay = endDateStr > startDateStr;
  const timeStr = (event.time || '').trim();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  if (isMultiDay) {
    const hasRange = /[~-]/.test(timeStr);
    const rangeParts = hasRange ? timeStr.split(/[~-]/) : [timeStr];
    if (todayStr === startDateStr) {
      const startMins = parseTimeTokenToMinutes(rangeParts[0] || '');
      if (startMins !== null) {
        return nowMinutes >= startMins;
      }
      return true;
    }
    if (todayStr === endDateStr && hasRange) {
      const endMins = parseTimeTokenToMinutes(rangeParts[1] || '');
      if (endMins !== null) {
        return nowMinutes <= endMins;
      }
    }
    return true;
  }

  if (/[~-]/.test(timeStr)) {
    const parts = timeStr.split(/[~-]/);
    const startMins = parseTimeTokenToMinutes(parts[0] || '');
    const endMins = parseTimeTokenToMinutes(parts[1] || '');
    if (startMins !== null && endMins !== null && endMins >= startMins) {
      return nowMinutes >= startMins && nowMinutes <= endMins;
    }
  }

  const singleStartMins = parseTimeTokenToMinutes(timeStr);
  if (singleStartMins !== null) {
    return nowMinutes >= singleStartMins && nowMinutes < singleStartMins + 60;
  }

  if (timeStr === '종일' || timeStr === '하루 종일') {
    return true;
  }

  return false;
}
