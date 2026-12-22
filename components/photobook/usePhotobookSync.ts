import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import {
  mapPhotobookRowToState,
  saveFamilyPhotobookToDB,
  fetchFamilyPhotobookVolume,
  fetchFamilyPhotobookVolumes,
  fetchOrderedVolumeIds,
  getCachedPhotobookVolume,
  getCachedPhotobookVolumesList,
  getCachedOrderedVolumeIds,
  setCachedPhotobookVolume,
} from '../../services/photobookService';
import { VOLUME_OPTIONS } from './photobookConstants';
import { UserProfile } from '../../types/domain';
import { getKoreanParticle } from '../../utils/koreanParticles';

export interface PhotobookVolumeOption {
  id: string;
  title: string;
  label: string;
  period: string;
  desc: string;
}

export interface UsePhotobookSyncParams {
  currentUser?: any;
  currentUserProfile?: UserProfile | null;
  onVolumeSwitched?: (volId: string, isSameVolume: boolean) => void;
}

const DEFAULT_PROLOGUE_ESSAY =
  '가장 눈부신 순간은 언제나 멀리 있지 않았습니다. 함께 밥을 먹고, 사소한 농담을 주고받고, 문득 전해진 다정한 안부 속에 우리 가족의 가장 따뜻한 계절이 깃들어 있었습니다.\n\n지난 6개월간 매일 주고받은 스몰톡 문답과 카메라에 담긴 온기를 엮어, 우리들의 찬란했던 시간들을 이 한 권의 책에 고이 남깁니다.';

const DEFAULT_EPILOGUE_ESSAY =
  '계절은 바뀌어도 우리가 함께 나눈 사랑의 온도는 변하지 않습니다. 함께여서 눈부셨던 180일간의 발자취는 이제 우리 마음속 가장 깊은 보물이 되었습니다.\n\n다음 6개월 뒤에도 더 풍성하고 다정한 추억으로 이 자리를 채워나가길 소망하며, 서로의 든든한 버팀목이 되어준 온 가족에게 이 책을 바칩니다.';

export function usePhotobookSync({
  currentUser,
  currentUserProfile,
  onVolumeSwitched,
}: UsePhotobookSyncParams) {
  // 앱 시작 시 백그라운드 프리로드된 인메모리 캐시가 있으면 첫 프레임(0ms)부터 즉시 주입
  const initialFamilyId =
    currentUserProfile?.family_id || currentUserProfile?.familyCode || 'default-family';
  const initialCachedVol = useMemo(
    () => getCachedPhotobookVolume(initialFamilyId, 'vol-1'),
    [initialFamilyId]
  );

  // 1. 볼륨 선택 (6개월 단위 누적 볼륨제: Vol. 1, Vol. 2, Vol. 3...)
  const [selectedVolume, setSelectedVolume] = useState('vol-1');
  const [volumeList, setVolumeList] = useState<PhotobookVolumeOption[]>(() => {
    const cachedRows = getCachedPhotobookVolumesList(initialFamilyId);
    if (!cachedRows || cachedRows.length === 0) return VOLUME_OPTIONS;
    const existingIds = new Set(VOLUME_OPTIONS.map((v) => v.id));
    const additions: PhotobookVolumeOption[] = [];
    cachedRows.forEach((row: any) => {
      if (row.volume_id && !existingIds.has(row.volume_id)) {
        const numMatch = row.volume_id.match(/\d+/);
        const num = numMatch ? numMatch[0] : VOLUME_OPTIONS.length + additions.length + 1;
        additions.push({
          id: row.volume_id,
          title: `Vol. ${num}`,
          label: `제${num}권`,
          period: `${Number(num) * 180}일의 기록`,
          desc: row.title || `우리 가족 ${num}번째 이야기`,
        });
      }
    });
    return additions.length > 0 ? [...VOLUME_OPTIONS, ...additions] : VOLUME_OPTIONS;
  });

  const currentVolObj =
    volumeList.find((v) => v.id === selectedVolume) || volumeList[0] || VOLUME_OPTIONS[0];

  // 실물 주문 완료(발간/인쇄 중)되어 수정 잠금 처리된 권차 목록
  const [orderedVolumeIds, setOrderedVolumeIds] = useState<string[]>(
    () => getCachedOrderedVolumeIds(initialFamilyId) || []
  );
  const isVolumeLocked = useMemo(
    () => orderedVolumeIds.includes(selectedVolume),
    [orderedVolumeIds, selectedVolume]
  );

  // 2. 도서 스타일 · 폰트 · 포맷 상태
  const [selectedThemeId, setSelectedThemeId] = useState<string>(
    () => initialCachedVol?.selectedThemeId || 'storybook'
  );
  const [bookFontFamily, setBookFontFamily] = useState<string>(
    () => initialCachedVol?.bookFontFamily || 'serif'
  );
  const [bookFontSize, setBookFontSize] = useState<string>(() =>
    typeof initialCachedVol?.bookFontSize === 'string'
      ? initialCachedVol.bookFontSize
      : 'medium'
  );
  const [pageFormats, setPageFormats] = useState<Record<string, string>>(
    () => initialCachedVol?.pageFormats || {}
  );

  // 3. 도서 기본 정보 & 겉표지 커스텀 상태
  const [bookTitle, setBookTitle] = useState<string>(
    () => initialCachedVol?.bookTitle || '우리 가족의 첫 번째 이야기 (Vol. 1)'
  );
  const [bookSubtitle, setBookSubtitle] = useState<string>(
    () => initialCachedVol?.bookSubtitle || '사소한 일상이 모여 만든 가장 눈부신 기적'
  );
  const [coverSignature, setCoverSignature] = useState<string>(
    () => initialCachedVol?.coverSignature || '우리 가족의 따뜻한 이야기'
  );
  const [coverPhoto, setCoverPhoto] = useState<string | null>(() => {
    const raw = initialCachedVol?.coverPhoto;
    if (!raw) return null;
    if (Platform.OS === 'web' && typeof raw === 'string' && raw.startsWith('file://')) return null;
    return raw;
  });
  const [coverStyle, setCoverStyle] = useState<string>(
    () => initialCachedVol?.coverStyle || 'storybook'
  );

  // 4. 갤러리 · 스프레드 사진/레이아웃/캡션/질문/에세이 상태
  const [customGalleryPhotos, setCustomGalleryPhotos] = useState<string[]>(() => {
    const raw = initialCachedVol?.customGalleryPhotos;
    if (!Array.isArray(raw)) return [];
    return raw.filter((u: string) => u && (Platform.OS !== 'web' || !u.startsWith('file://')));
  });
  const [spreadPhotos, setSpreadPhotos] = useState<Record<string | number, string[]>>(
    () => initialCachedVol?.spreadPhotos || {}
  );
  const [spreadLayouts, setSpreadLayouts] = useState<Record<string | number, string>>(
    () => initialCachedVol?.spreadLayouts || {}
  );
  const [spreadCaptions, setSpreadCaptions] = useState<Record<string | number, string>>(
    () => initialCachedVol?.spreadCaptions || {}
  );
  const [customSpreadTopics, setCustomSpreadTopics] = useState<Record<string | number, any>>(
    () => initialCachedVol?.customSpreadTopics || {}
  );
  const [prologueEssay, setPrologueEssay] = useState<string>(
    () => initialCachedVol?.prologueEssay || DEFAULT_PROLOGUE_ESSAY
  );
  const [epilogueEssay, setEpilogueEssay] = useState<string>(
    () => initialCachedVol?.epilogueEssay || DEFAULT_EPILOGUE_ESSAY
  );

  // 5. 실시간 동기화 & 저장 상태
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [lastSyncNotice, setLastSyncNotice] = useState<string | null>(null);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);

  const effectiveFamilyId =
    currentUserProfile?.family_id || currentUserProfile?.familyCode || 'default-family';
  const currentUserName = currentUserProfile?.name || currentUser || '가족';

  const photobookChannelRef = useRef<any>(null);
  const isApplyingRemoteRef = useRef(false);
  const hasLoadedRemoteVolumeRef = useRef<Record<string, boolean>>({});
  const lastAppliedUpdatedAtRef = useRef<Record<string, number>>(
    typeof initialCachedVol?.updatedAt === 'number'
      ? { 'vol-1': initialCachedVol.updatedAt }
      : {}
  );
  const syncNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onVolumeSwitchedRef = useRef(onVolumeSwitched);
  onVolumeSwitchedRef.current = onVolumeSwitched;

  useEffect(() => {
    return () => {
      if (syncNoticeTimerRef.current) {
        clearTimeout(syncNoticeTimerRef.current);
      }
    };
  }, []);

  // 원격(다른 가족)의 변경 사항을 내 화면 상태에 실시간 주입
  const applyRemotePhotobookUpdate = useCallback(
    (payload: any, targetVolumeId?: string) => {
      if (!payload) return;
      const currentVol = targetVolumeId || selectedVolume;
      // 내가 작업 중인 권차와 다른 권차의 실시간 수정 사항은 현재 화면에 주입하지 않음 (권차 간 화면 오염 방지)
      if (payload.selectedVolume && payload.selectedVolume !== currentVol) {
        return;
      }
      if (typeof payload.updatedAt === 'number' && payload.updatedAt > 0) {
        lastAppliedUpdatedAtRef.current[currentVol] = Math.max(
          lastAppliedUpdatedAtRef.current[currentVol] || 0,
          payload.updatedAt
        );
      }
      isApplyingRemoteRef.current = true;
      try {
        if (payload.selectedVolume !== undefined) setSelectedVolume(payload.selectedVolume);
        if (payload.selectedThemeId !== undefined) setSelectedThemeId(payload.selectedThemeId);
        if (payload.bookFontFamily !== undefined) setBookFontFamily(payload.bookFontFamily);
        if (payload.bookFontSize !== undefined) {
          setBookFontSize(String(payload.bookFontSize));
        }
        if (payload.bookTitle !== undefined) setBookTitle(payload.bookTitle);
        if (payload.bookSubtitle !== undefined) setBookSubtitle(payload.bookSubtitle);
        if (payload.coverSignature !== undefined) setCoverSignature(payload.coverSignature);
        if (payload.coverPhoto !== undefined) {
          // 웹 브라우저 환경에서 모바일 로컬 file:/// 경로 수신 시 무시하여 런타임 오류 방지
          if (
            !(
              Platform.OS === 'web' &&
              typeof payload.coverPhoto === 'string' &&
              payload.coverPhoto.startsWith('file://')
            )
          ) {
            setCoverPhoto(payload.coverPhoto);
          }
        }
        if (payload.coverStyle !== undefined) setCoverStyle(payload.coverStyle);
        if (payload.pageFormats !== undefined) setPageFormats(payload.pageFormats);
        if (payload.spreadPhotos !== undefined) setSpreadPhotos(payload.spreadPhotos);
        if (payload.spreadLayouts !== undefined) setSpreadLayouts(payload.spreadLayouts);
        if (payload.spreadCaptions !== undefined) setSpreadCaptions(payload.spreadCaptions);
        if (payload.customSpreadTopics !== undefined) {
          setCustomSpreadTopics(payload.customSpreadTopics);
        }
        if (payload.prologueEssay !== undefined) setPrologueEssay(payload.prologueEssay);
        if (payload.epilogueEssay !== undefined) setEpilogueEssay(payload.epilogueEssay);
        if (payload.customGalleryPhotos && Array.isArray(payload.customGalleryPhotos)) {
          setCustomGalleryPhotos((prev) => {
            const validOnly = (payload.customGalleryPhotos as string[]).filter(
              (u: string) => u && (Platform.OS !== 'web' || !u.startsWith('file://'))
            );
            const combined = [...validOnly, ...prev];
            return Array.from(new Set(combined));
          });
        }

        if (payload.isLocked === true) {
          setOrderedVolumeIds((prev) => (prev.includes(currentVol) ? prev : [...prev, currentVol]));
        }

        if (payload.updatedBy && payload.updatedBy !== currentUserName) {
          setLastSyncNotice(
            payload.isLocked
              ? `${payload.updatedBy}님이 실물 주문을 완료하여 소장 모드로 전환되었습니다 🔒`
              : `${payload.updatedBy}님이 수정한 내용이 실시간 반영되었습니다 ✨`
          );
          if (syncNoticeTimerRef.current) {
            clearTimeout(syncNoticeTimerRef.current);
          }
          syncNoticeTimerRef.current = setTimeout(() => setLastSyncNotice(null), 3500);
        }
      } finally {
        setTimeout(() => {
          isApplyingRemoteRef.current = false;
        }, 50);
      }
    },
    [currentUserName, selectedVolume]
  );

  // 내 화면 변경 사항을 가족 채널로 실시간 브로드캐스트 + 인메모리/AsyncStorage/DB 백업
  const broadcastPhotobookChange = useCallback(
    (updatedPartial?: any) => {
      if (isApplyingRemoteRef.current) return;
      const currentVol = updatedPartial?.selectedVolume || selectedVolume || 'vol-1';
      if (orderedVolumeIds.includes(currentVol)) return;
      const nowTs = Date.now();
      lastAppliedUpdatedAtRef.current[currentVol] = nowTs;
      const fullPayload = {
        selectedVolume,
        selectedThemeId,
        bookFontFamily,
        bookFontSize,
        bookTitle,
        bookSubtitle,
        coverSignature,
        coverPhoto,
        coverStyle,
        pageFormats,
        spreadPhotos,
        spreadLayouts,
        spreadCaptions,
        customSpreadTopics,
        prologueEssay,
        epilogueEssay,
        customGalleryPhotos,
        updatedBy: currentUserName,
        updatedAt: nowTs,
        ...updatedPartial,
      };

      // 인메모리 캐시 & 로컬 AsyncStorage 안전 저장 (권차별 분리 캐싱으로 다권 데이터 오염 방지)
      setCachedPhotobookVolume(effectiveFamilyId, currentVol, fullPayload);

      // Supabase Realtime Broadcast 전송 (가족 기기들에 0.1초 내 실시간 전송)
      if (photobookChannelRef.current) {
        photobookChannelRef.current
          .send({
            type: 'broadcast',
            event: 'PHOTOBOOK_SYNC',
            payload: fullPayload,
          })
          .catch(() => {});
      }

      // Supabase DB (family_photobooks) 영구 저장 및 활동 백업 (photobookService 위임)
      if (effectiveFamilyId && effectiveFamilyId !== 'default-family') {
        setSaveStatus('saving');
        saveFamilyPhotobookToDB({
          familyId: effectiveFamilyId,
          volumeId: currentVol,
          payload: fullPayload,
          updatedBy: currentUserName,
        })
          .then(() => setSaveStatus('saved'))
          .catch(() => setSaveStatus('idle'));
      }
    },
    [
      effectiveFamilyId,
      currentUserName,
      selectedVolume,
      selectedThemeId,
      bookFontFamily,
      bookFontSize,
      bookTitle,
      bookSubtitle,
      coverSignature,
      coverPhoto,
      coverStyle,
      pageFormats,
      spreadPhotos,
      spreadLayouts,
      spreadCaptions,
      customSpreadTopics,
      prologueEssay,
      epilogueEssay,
      customGalleryPhotos,
      orderedVolumeIds,
    ]
  );

  // 주문 완료 시 해당 권차를 잠금 목록에 추가하고 다른 가족 기기에 즉시 잠금(isLocked) 브로드캐스트
  const markVolumeOrderedAndBroadcastLock = useCallback(
    (volId: string) => {
      setOrderedVolumeIds((prev) => Array.from(new Set([...prev, volId])));
      if (photobookChannelRef.current) {
        photobookChannelRef.current
          .send({
            type: 'broadcast',
            event: 'PHOTOBOOK_SYNC',
            payload: {
              selectedVolume: volId,
              isLocked: true,
              updatedBy: currentUserName,
              updatedAt: Date.now(),
            },
          })
          .catch(() => {});
      }
    },
    [currentUserName]
  );

  // 특정 권차의 기본 상태 리셋
  const resetVolumeToDefaults = useCallback(
    (volId: string, volObj?: any) => {
      const vObj =
        volObj ||
        volumeList.find((v) => v.id === volId) ||
        VOLUME_OPTIONS.find((v) => v.id === volId);
      const volNumMatch = (volId || '').match(/\d+/);
      const volNum = volNumMatch ? volNumMatch[0] : '1';
      const volLabel = vObj?.label || `제${volNum}권`;
      const volTitle = vObj?.title || `Vol. ${volNum}`;
      setBookTitle(`우리 가족의 ${volLabel} 이야기 (${volTitle})`);
      setBookSubtitle('사소한 일상이 모여 만든 가장 눈부신 기적');
      setCoverSignature('우리 가족의 따뜻한 이야기');
      setCoverPhoto(null);
      setCoverStyle('storybook');
      setSelectedThemeId('storybook');
      setBookFontFamily('serif');
      setBookFontSize('medium');
      setSpreadPhotos({});
      setSpreadLayouts({});
      setSpreadCaptions({});
      setPageFormats({});
      setCustomSpreadTopics({});
    },
    [volumeList]
  );

  // 권차(이야기책) 전환 핸들러
  const handleSwitchVolume = useCallback(
    (volId: string, volObj?: any) => {
      if (volId === selectedVolume) {
        onVolumeSwitchedRef.current?.(volId, true);
        return;
      }
      setSelectedVolume(volId);
      onVolumeSwitchedRef.current?.(volId, false);

      // 0. 인메모리 캐시에 있으면 0ms 즉시 반영
      const memCached = getCachedPhotobookVolume(effectiveFamilyId, volId);
      if (memCached) {
        applyRemotePhotobookUpdate(memCached, volId);
      }

      // 1. 해당 권차의 로컬 AsyncStorage 캐시 조회 (원격 DB가 아직 안 왔고 더 최신일 때만 반영)
      AsyncStorage.getItem(`FAMLINK_PHOTOBOOK_SYNC_${effectiveFamilyId}_${volId}`)
        .then((saved) => {
          if (hasLoadedRemoteVolumeRef.current[volId]) return;
          if (saved) {
            try {
              const parsed = JSON.parse(saved);
              const lastTs = lastAppliedUpdatedAtRef.current[volId] || 0;
              if (!parsed?.updatedAt || Number(parsed.updatedAt) >= lastTs) {
                applyRemotePhotobookUpdate(parsed, volId);
              }
              return;
            } catch (e) {}
          }
          if (!memCached) {
            resetVolumeToDefaults(volId, volObj);
          }
        })
        .catch(() => {
          if (!hasLoadedRemoteVolumeRef.current[volId] && !memCached) {
            resetVolumeToDefaults(volId, volObj);
          }
        });

      // 2. Supabase DB에서 해당 권차 데이터 조회 (photobookService 위임)
      if (effectiveFamilyId && effectiveFamilyId !== 'default-family') {
        fetchFamilyPhotobookVolume(effectiveFamilyId, volId).then((remoteState) => {
          hasLoadedRemoteVolumeRef.current[volId] = true;
          if (remoteState) {
            applyRemotePhotobookUpdate(remoteState, volId);
          } else if (!memCached) {
            resetVolumeToDefaults(volId, volObj);
          }
        });
      }
    },
    [effectiveFamilyId, selectedVolume, applyRemotePhotobookUpdate, resetVolumeToDefaults]
  );

  // 새로운 이야기책(권차) 무한 추가
  const handleAddNewVolume = useCallback(() => {
    const nextNum = volumeList.length + 1;
    const newVolId = `vol-${nextNum}`;
    const newVolObj: PhotobookVolumeOption = {
      id: newVolId,
      title: `Vol. ${nextNum}`,
      label: `제${nextNum}권`,
      period: `${nextNum * 180}일의 기록`,
      desc: `우리 가족 ${nextNum}번째 이야기`,
    };
    setVolumeList((prev) => [...prev, newVolObj]);
    handleSwitchVolume(newVolId, newVolObj);
  }, [volumeList, handleSwitchVolume]);

  // 다음 권차(이야기책) 시작하기 핸들러
  const handleStartNextVolume = useCallback(() => {
    const nextNumMatch = (selectedVolume || '').match(/\d+/);
    const currentNum = nextNumMatch ? parseInt(nextNumMatch[0], 10) : 1;
    const nextVolId = `vol-${currentNum + 1}`;
    const existingNext = volumeList.find((v) => v.id === nextVolId);
    if (existingNext) {
      handleSwitchVolume(existingNext.id, existingNext);
    } else {
      handleAddNewVolume();
    }
  }, [selectedVolume, volumeList, handleSwitchVolume, handleAddNewVolume]);

  // 발간 완료(주문 완료)된 권차 수정 제한 안내 모달
  const showLockedAlert = useCallback(() => {
    const nextNumMatch = (selectedVolume || '').match(/\d+/);
    const currentNum = nextNumMatch ? parseInt(nextNumMatch[0], 10) : 1;
    Alert.alert(
      '발간 완료된 권차입니다 🔒',
      `[${bookTitle}]${getKoreanParticle(bookTitle, '은/는')} 이미 실물 양장본 인쇄 제작에 들어간 권차로, 인쇄물과의 일치를 위해 내용 수정이 제한됩니다.\n\n새로운 가족 이야기는 다음 권차(Vol. ${currentNum + 1})에서 계속 만들어보세요! ✨`,
      [
        { text: '닫기', style: 'cancel' },
        {
          text: `Vol. ${currentNum + 1} 시작하기`,
          onPress: handleStartNextVolume,
        },
      ]
    );
  }, [selectedVolume, bookTitle, handleStartNextVolume]);

  // 실시간 Supabase 채널 구독 및 초기 캐시 로드
  useEffect(() => {
    if (!effectiveFamilyId) return;
    const targetVol = selectedVolume || 'vol-1';

    // 0-0. 백그라운드 프리로드된 인메모리 캐시가 있다면 동기적으로 즉시 반영
    const memCached = getCachedPhotobookVolume(effectiveFamilyId, targetVol);
    if (memCached) {
      const lastTs = lastAppliedUpdatedAtRef.current[targetVol] || 0;
      const memTs = typeof memCached.updatedAt === 'number' ? memCached.updatedAt : 0;
      if (!memTs || memTs >= lastTs) {
        applyRemotePhotobookUpdate(memCached, targetVol);
      }
    }

    // 0. 가족이 작성해 둔 모든 권차 목록 및 주문 완료(잠금) 목록 조회하여 volumeList에 동적 병합
    if (effectiveFamilyId !== 'default-family') {
      fetchFamilyPhotobookVolumes(effectiveFamilyId).then((rows) => {
        if (rows.length > 0) {
          setVolumeList((prev) => {
            const existingIds = new Set(prev.map((v) => v.id));
            const additions: PhotobookVolumeOption[] = [];
            rows.forEach((row: any) => {
              if (row.volume_id && !existingIds.has(row.volume_id)) {
                const numMatch = row.volume_id.match(/\d+/);
                const num = numMatch ? numMatch[0] : prev.length + additions.length + 1;
                additions.push({
                  id: row.volume_id,
                  title: `Vol. ${num}`,
                  label: `제${num}권`,
                  period: `${Number(num) * 180}일의 기록`,
                  desc: row.title || `우리 가족 ${num}번째 이야기`,
                });
              }
            });
            return additions.length > 0 ? [...prev, ...additions] : prev;
          });
        }
      });

      fetchOrderedVolumeIds(effectiveFamilyId).then((ids) => {
        if (ids.length > 0) {
          setOrderedVolumeIds(ids);
        }
      });
    }

    // 1. AsyncStorage 캐시 불러오기 (원격 DB 응답보다 먼저 도착했고, 기존 상태보다 최신일 때만 적용)
    AsyncStorage.getItem(`FAMLINK_PHOTOBOOK_SYNC_${effectiveFamilyId}_${targetVol}`)
      .then((saved) => {
        if (hasLoadedRemoteVolumeRef.current[targetVol]) return;
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            const lastTs = lastAppliedUpdatedAtRef.current[targetVol] || 0;
            if (!parsed?.updatedAt || Number(parsed.updatedAt) >= lastTs) {
              applyRemotePhotobookUpdate(parsed, targetVol);
            }
          } catch (e) {}
        }
      })
      .catch(() => {});

    // 2. Supabase DB (family_photobooks)에서 최신 원격 설정 조회
    if (effectiveFamilyId !== 'default-family') {
      fetchFamilyPhotobookVolume(effectiveFamilyId, targetVol).then((remoteState) => {
        hasLoadedRemoteVolumeRef.current[targetVol] = true;
        if (remoteState) {
          applyRemotePhotobookUpdate(remoteState, targetVol);
        }
      });
    }

    // 3. Supabase Realtime Broadcast 채널 연결
    const channel = supabase.channel(`family-photobook-${effectiveFamilyId}`, {
      config: { broadcast: { self: false } },
    });

    channel
      .on('broadcast', { event: 'PHOTOBOOK_SYNC' }, ({ payload }) => {
        if (!payload) return;
        // 실물 주문 잠금(isLocked) 브로드캐스트는 현재 보고 있는 권차와 무관하게 즉시 잠금 목록에 반영
        // (부분 페이로드로 전체 권차 캐시를 덮어쓰지 않도록 보호)
        if (payload.isLocked === true && payload.selectedVolume) {
          const lockedVolId = String(payload.selectedVolume);
          setOrderedVolumeIds((prev) => (prev.includes(lockedVolId) ? prev : [...prev, lockedVolId]));
          if (lockedVolId === targetVol) {
            applyRemotePhotobookUpdate(payload, targetVol);
          }
          return;
        }
        if (payload.selectedVolume === targetVol) {
          hasLoadedRemoteVolumeRef.current[targetVol] = true;
          setCachedPhotobookVolume(effectiveFamilyId, targetVol, payload);
          applyRemotePhotobookUpdate(payload, targetVol);
        }
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'family_photobooks',
          filter: `family_id=eq.${effectiveFamilyId}`,
        },
        (payload) => {
          const row = payload.new as any;
          if (row && row.volume_id === targetVol) {
            const mapped = mapPhotobookRowToState(row);
            hasLoadedRemoteVolumeRef.current[targetVol] = true;
            setCachedPhotobookVolume(effectiveFamilyId, targetVol, mapped);
            applyRemotePhotobookUpdate(mapped, targetVol);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setIsRealtimeConnected(true);
        } else {
          setIsRealtimeConnected(false);
        }
      });

    photobookChannelRef.current = channel;

    return () => {
      if (photobookChannelRef.current) {
        supabase.removeChannel(photobookChannelRef.current);
        photobookChannelRef.current = null;
      }
    };
  }, [effectiveFamilyId, selectedVolume, applyRemotePhotobookUpdate]);

  return {
    effectiveFamilyId,
    currentUserName,
    selectedVolume,
    setSelectedVolume,
    volumeList,
    currentVolObj,
    orderedVolumeIds,
    isVolumeLocked,
    selectedThemeId,
    setSelectedThemeId,
    bookFontFamily,
    setBookFontFamily,
    bookFontSize,
    setBookFontSize,
    pageFormats,
    setPageFormats,
    bookTitle,
    setBookTitle,
    bookSubtitle,
    setBookSubtitle,
    coverSignature,
    setCoverSignature,
    coverPhoto,
    setCoverPhoto,
    coverStyle,
    setCoverStyle,
    customGalleryPhotos,
    setCustomGalleryPhotos,
    spreadPhotos,
    setSpreadPhotos,
    spreadLayouts,
    setSpreadLayouts,
    spreadCaptions,
    setSpreadCaptions,
    customSpreadTopics,
    setCustomSpreadTopics,
    prologueEssay,
    setPrologueEssay,
    epilogueEssay,
    setEpilogueEssay,
    saveStatus,
    lastSyncNotice,
    isRealtimeConnected,
    broadcastPhotobookChange,
    markVolumeOrderedAndBroadcastLock,
    handleSwitchVolume,
    handleAddNewVolume,
    handleStartNextVolume,
    showLockedAlert,
  };
}
