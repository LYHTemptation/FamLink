# 🏡 FamLink (팜링크) - 가족 전용 소통 & 게이미피케이션 플랫폼

> **"대화가 줄어든 가족에게 따뜻한 소통의 핑계를 선물합니다."**  
> **FamLink**는 가족 전용 단톡방/1:1 메신저, 데일리 소통 미션(스몰톡), 공유 캘린더, 장보기 체크리스트, 가족 포인트 통장 & 입출금 내역장, 그리고 **온 가족이 함께 모은 포인트로 실물 책을 제작·인쇄하는 AI 가족 이야기책 출판 스튜디오**가 결합된 **가족 전용 올인원 게이미피케이션 라이프스타일 플랫폼**입니다.

---

## 🌟 주요 기능 (Key Features)

### 0. 🏠 FamLink 통합 홈 대시보드 (Figma Design Home Dashboard)
- **Figma 디자인 기반 올인원 대시보드 (`HomeScreen.tsx`)**:
  - **패밀리 헤더 & 날짜/인사말**: 오늘의 날짜, 맞춤 가족 인사말(`Good morning, 우리 가족 👋`) 및 포인트 뱃지(`⭐ 1240 pts`) 상시 표시
  - **가족 구성원 퀵 레일**: 역할/프로필별 고유 컬러 링 아바타 및 `+` 멤버 초대 버튼
  - **오늘 함께 진행도 (`Today's Together Activities`)**: 코랄-오렌지 그라디언트 캡슐 게이지 및 완료 잔여량 실시간 트래킹
  - **우리 가족 반려몽 전용 위젯 (썸원식 가족 온기 브리핑)**: 페리윙클 카드에 현재 반려몽 성장 단계(`Lv.N {stage}`), 오늘 가족 대화 온기(`🔥 N%`), 다음 진화 경험치(`🌱 N%`), 자율 루틴 말풍선 프리뷰(`💬`) 및 온기 열매 결실(`🍇`) 뱃지 실시간 표시, 1-tap 거실 진입
  - **Family Chat 프리뷰 카드**: 가족 단톡방의 최신 4개 대화 스니펫 및 `Open chat →` 다이렉트 이동
  - **Your Family Book 출판 티저**: 이번 달 수집된 추억 통계 및 글래스모피즘 `Preview book →` 바로보기 연동

### 1. 💬 가족 실시간 메신저 (Advanced Multi-Share Chat System)
- **가족 피드 & 주간 컬러 챌린지 (`FeedScreen.tsx`)**:
  - **주간 컬러 챌린지 (`ColorChallengeBanner`, `ColorArchiveModal`)**: 매주 12색 테마 중 하나를 선정해 온 가족이 사진·한 줄 메모를 올리고, 전원 참여 시 보너스(+30P) 지급 및 12색 컬러 도감·4:5 엽서 PNG 내보내기 지원
  - **피드 타임라인·하트·댓글·삭제 (`FeedPostCard`, `FeedComposerModal`)**: 전체 / 이번 주 컬러 / 사진만 필터, 0ms 낙관적 하트 공감 및 댓글, 본인·관리자 게시글 삭제, 전체화면 확대/저장 뷰어(`FeedImageViewerModal`)
  - **부모님 큰글씨 모드 & 0ms 낙관적 UI**: 시니어 가독성 모드(`scaleHomeFont`) 연동 및 클라이언트 고화질 이미지 고속 압축 업로드
- **시스템 스페셜 알림 카드**: 실물 책 발주 시 골드/코랄 축하 카드로 가족 피드 자동 공지

---

### 2. 🤝 오늘 함께 허브 (Together Hub - SmallTalk, Chores & Games)
*가족의 하루 소통(스몰톡), 생활 루틴(집안일), 온가족 미니게임을 편안하게 함께 즐기며 가족 포인트(P)를 모으는 패밀리 라이프스타일 허브입니다.*

#### 💬 [상단 고정] 데일리 스몰톡 (소통 미션)
- **일일 질문 자동 순환**: 매일 새로운 대화 주제를 던져주어 가족 간 자연스러운 대화 유도
- **고유 프로필 기반 답변 격리**: 동일한 역할(예: 아들 2명) 사용자 간에도 답변이 섞이지 않는 1:1 고유 UUID 매핑
- **개인 기여 + 가족 전원 보너스 이원화 보상**: 답변 작성 시 1인당 **+5P** 즉시 적립 + 가족 전원 답변 완료 시 **+30P** 올클리어 보너스 지급 (대규모 가족도 소외 없이 안정적 적립)
- **10인 가족 전용 UI/UX 최적화**: 10인 대가족 환경에서도 스크롤 없이 바로 쓸 수 있는 **답변창 상단 우선 배치** 및 **가족 참여 현황 퀵 레일(가로 아바타 칩)** 제공
- **순수 대화 집중 레이아웃**: 가족들의 따뜻한 답변과 말풍선에 온전히 몰입

#### ① ✅ 서브 탭 1: 가족 장보기 & 집안일 (생활 미션)
- **담당자 지정 체크리스트**: 필요한 장보기 물품 및 집안일 등록 및 담당 가족 지정 (최대 10인 가족 아바타+이름 동시 지원)
- **매일/정기 반복 할 일 설정 & 자정 자동 갱신**: 분리수거, 화분 물주기, 반려견 산책 등 매일 반복되는 집안일을 위한 반복 설정(`반복 없음` / `매일 반복` / `매주 반복`) 지원, 자정 이후 새로운 오늘 할 일로 자동 리셋 및 완료 비우기 시 루틴 데이터 영구 보존
- **순수 SVG 반복 아이콘(`IconRepeat`) 연동**: 이모티콘 없이 직관적인 SVG 벡터 뱃지 탑재 및 원터치 반복 전환 토글 지원
- **어뷰징 방지 보상 시스템**: 최초 1회 체크 시 1건당 **+10P ~ +20P** 지급, 하루 최대 30P(3건)로 일일 캡 제한
- **임베디드 컴팩트 뷰**: 별도 화면 이동 없이 한곳에서 원스톱으로 체크 및 추가 가능

#### ② 🎮 서브 탭 2: 패밀리 게임 & 반려몽 액션 놀이터 (협동 미션)
- **온 가족 체류형 인터랙티브 2대 미니게임 & 주간 가족 랭킹 보드 (`minigame_scores`)**:
  - **사용자별 일일 보상 상한제 (Daily Reward Cap)**: 가족 간 보상 선점 및 박탈감을 방지하고 온 가족 참여를 유도하기 위해 **구성원 1인당 매일 3회까지 반려몽 성장 EXP(+15 ~ +50 EXP/회)** 획득 가능.
  - **자유 연습 모드 & 주간 랭킹**: 일일 보상 3회를 모두 채운 후에도 무제한 플레이 및 주간 가족 랭킹 갱신 가능. 신기록 달성 시 단톡방 자랑하기 지원.
  - **제1탄 [버블 머지] (`BubblePopGame.tsx`, `bubbleMergeEngineHtml.ts`)**: 60fps Canvas2D 강체 물리·탄성·연쇄 콤보·실시간 효과음·판당 1회 위기 탈출(`매직 팝`)을 갖춘 서바이벌 수박게임식 머지 퍼즐.
  - **제2탄 [과일 슬라이스] (`SnackCatchGame.tsx`)**: 솟구치는 과일을 연속 슬라이스해 피버 콤보를 노리는 아케이드 액션 게임.
- **🌌 반려몽 야간 인룸 이스터에그 [꿈나라 별자리 잇기 & 방 조명 점등] (`PetmongGameEngine.tsx`, `PetmongConstellationCanvas.tsx`)**:
  - 밤 시간대(22:00~07:00 또는 야간 룸 테마) 반려몽 방 천장에 수호 별자리가 네온으로 은은하게 반짝이는 인룸 네이티브 이스터에그.
  - 1번부터 5번 별까지 순서대로 터치하여 선을 이으면 수호 별자리가 완성되며 어두웠던 반려몽 방 조명이 화사하게 켜지고 보너스 EXP(+35 EXP) 및 칭찬 대화를 획득.

---

### 3. 📅 공유 캘린더 & D-Day & 대한민국 법정 공휴일
- **대한민국 법정 공휴일 & 대체공휴일 완벽 내장 (`utils/koreanHolidays.js`)**:
  - 2024~2030년 대한민국 대통령령 공휴일 규정 준수 (양력 공휴일, 설날/추석 3대 명절 연휴, 부처님오신날, 대체공휴일 및 주요 전국 선거일 100% 반영)
  - **달력 그리드 공휴일 하이라이트**: 일요일과 동일한 빨간색(`#EF4444`) 날짜 표기 및 날짜 아래에 공휴일 명칭(예: `개천절`, `추석`, `대체공휴일`) 표시
  - **선택 날짜 공휴일 안내 카드**: 공휴일 선택 시 상단에 태극기 뱃지와 함께 `[법정 공휴일]` / `[대체공휴일]` 전용 안내 카드 자동 노출
  - **D-Day 캐러셀 및 월별 요약 연동**: 다가오는 45일 이내 공휴일 D-Day 칩 자동 노출 및 이번 달 공휴일 일수/명칭 요약 안내
  - **홈 화면 오늘의 일정 연동**: 당일이 공휴일인 경우 홈 화면 `오늘의 일정` 위젯 최상단에 공휴일 배지 자동 표기
- **단일일 & 기간 범위 일정 등록**: 하루 일정 및 나들이/휴가 범위(`2026-08-01 ~ 2026-08-05`) 지정 및 `+1일`, `+2일`, `+7일` 퀵 설정
- **카테고리 직접 입력 지원**: 기본 프리셋(가족 식사, 기념일/생일, 나들이/외출, 집안일, 기타) 외에 사용자가 원하는 카테고리(병원, 학원, 운동, 캠핑 등)를 직접 입력할 수 있는 커스텀 모드(`CategoryCustomIcon`) 지원
- **입력 폼 UI/UX 및 간격 최적화**: 모달 내 일정 기간 설정, 일정 내용, 시간, 카테고리 간 균형 잡힌 `formGroup` 간격 정돈 및 스크롤 지원으로 모바일 환경 가독성 극대화
- **D-Day 하이라이트 배너**: 다가오는 가족 기념일/생일 D-Day 카루셀 및 진행 중 일정 노출
- **안전한 일정 수정 및 삭제**: 일정 내용/시간 수정 및 확인 Alert를 통한 삭제 방지

---

### 4. 🐾 가족 대화 흡수 자율 성장 반려몽 & 감성 룸 (Family Warmth & Routine Engine)
- **가족 대화 흡수 자율 성장 시스템 (썸원 방식, `PetmongGameEngine.js`)**:
  - **노동성 다마고치 케어 탈피**: 90년대식 단순 노동성 버튼(밥/목욕/놀이/잠)을 제거하고, 가족들의 실제 대화와 상호작용을 양분 삼아 자율적으로 성장하는 모던 방치형 힐링 엔진 도입.
  - **가족 대화 온기 게이지 (0~100%)**: 오늘 가족 단톡방에서 나눈 메시지 수와 데일리 스몰톡 답변 참여율을 실시간 분석하여 온기 지수를 산출.
  - **펄스 온기 열매 수확 시스템**: 가족 대화가 누적되어 온기가 차오르면 캐릭터 머리 위에 반짝이는 '온기 열매'가 결실을 맺으며, 터치 수확 시 경험치(+25 EXP)와 가족 포인트(+30P) 지급.
  - **5대 자율 일상 루틴 (Autonomous Living Routines)**:
    - 반려몽이 거실 안에서 스스로 독서하기(`reading`), 가족 앨범 감상(`photo`), 창밖 풍경 구경(`window`), 깜빡 낮잠(`napping`), 방긋 미소(`happy`)를 20초마다 자연스럽게 순환 전환.
    - 각 루틴에 맞춘 따뜻한 가족 사랑 말풍선 대사 출력.
  - **애니메이션 스쿼시 & 터치 교감 (Squish & Bounce)**:
    - 반려몽을 탭하면 탄성 있는 젤리 스쿼시 모션과 함께 하트가 퐁퐁 솟아오르며, 오늘의 가족 온기 상태와 소통 현황을 한눈에 보여주는 감성 '가족 온기 카드' 모달 오픈.
  - **미니멀 플로팅 하단 바**:
    - `[온기 열매 수확]` & `[조명 끄기/켜기]` 2가지 필수 액션으로 하단을 깔끔하게 정돈하여 거실 테마와 반려몽의 귀여운 일상을 시각적으로 온전히 감상 가능.
- **우리 가족 반려친구 4단계 성장 앨범 (`PetmongGrowthBookModal.tsx`)**:
  - **사용자 맞춤 이름 기반 성장 단계**: 사용자가 지어준 이름을 전면 활용하여 **1단계(아기 {name}, Lv.1~4) ➔ 2단계(개구쟁이 {name}, Lv.5~9) ➔ 3단계(든든한 짝꿍 {name}, Lv.10~19) ➔ 4단계(평생 식구 {name}, Lv.20+)**로 자연스럽게 깊어지는 가족 동반자 성장 체계 확립
  - **다채로운 앨범 진입점**: 상단 좌측 반려친구 프로필 칩(`🐾 {name} [Lv.N] 📖`), 캐릭터 머리 위 단계 배지, 온기 모달 내 바로가기 지원
  - **직전 단계 기반 이미지 체이닝 (Sequential Chaining)**: 1단계 모습을 토대로 2단계가 생성되고, 2단계 모습을 이어받아 3단계, 4단계로 점진적 성장·진화하는 AI Image-to-Image 멀티모달 파이프라인
  - **단계별 비주얼 프리뷰 & 오라 연출**: 단계별 스케일(0.88x~1.35x), 단계 고유의 천상 오라(소프트 핑크 링, 싱그러운 새싹 오라, 코스믹 별빛 스카프, 수호신 황금 천사 날개 & 왕관) 및 이모지 성장 트리 시뮬레이션
  - **실제 온 가족 육성 가이드**: 가족 대화 나누기, 스몰톡 답변, 온기 열매 수확, 패밀리 미니게임 연동 등 실질적인 인게임 육성 팁 제공
- **풀스크린 감성 거실 테마 & 반려친구 외형 센터 (Room Theme & Styling Hub)**:
  - **가구 배치 배제 & 완성형 감성 룸 테마 전환**: 복잡하고 시점이 어색한 개별 가구 배치 방식 대신, 감성 높은 완성형 룸 일러스트 배경 스킨 5종(코티지 원목, 파스텔 핑크, 미드나잇 다락방, 낮 햇살, 달빛 밤)을 원터치로 전환하여 가족 전 기기에 실시간 동기화
  - **2단 세그먼트 모달**: 상단 `[거실 테마 🎨]` 터치 시 열리는 모달 내에서 `[🎨 거실 테마 (5종)]`과 `[🪄 반려친구 외형 변경]`을 한곳에서 간결하게 관리
- **반려친구 비밀 귓속말 & 감성 편지 배달부 (Secret Whisper Courier)**:
  - **가족 지정 비밀 쪽지 보관**: 가족 구성원 중 한 명을 콕 집어 전하고 싶은 다정한 응원이나 쑥스러운 비밀 메시지를 반려친구에게 맡겨두는 감성 비동기 소통 시스템
  - **수신자 입장 시 실시간 알림**: 수신 가족이 거실에 입장하면 반려친구 머리 위에 통통 튀는 엽서 배지(`💌 비밀 귓속말 (N)`)가 떠오르며 `"쉿! 저한테 몰래 맡겨진 비밀 귓속말이 있어요! 💌"` 전용 말풍선 연출
  - **빈티지 감성 엽서 모달 & 읽음 보상**: 편지 개봉 시 아날로그 감성 엽서 UI로 메시지를 읽을 수 있으며, `[고마워 하트 보내기 💖]` 터치 시 즉시 읽음 처리 및 경험치(+10 EXP)와 활동 로그 기록
  - **원터치 답장 & 보관함 연동**: `[나도 답장 귓속말 남기기 💌]`로 발신자에게 즉시 답장을 보낼 수 있으며, 상단 헤더 `[귓속말 💌]` 버튼을 통해 새 편지 쓰기 및 미확인 편지 목록 열람 가능
- **온 가족 맞춤 AI 성장 엔진**:
  - **4단계 맞춤 성장 시스템**: 일률적 템플릿 탈피, 각 동물상의 특징을 바탕으로 아기 시절 ➔ 개구쟁이 단짝 ➔ 든든한 짝꿍 ➔ 평생 식구로 단계적 성장
  - **실제 사진 기반 멀티모달 Image-to-Image AI 생성**: Gemini 2.5 Flash 비전 분석 및 Flash Image 모델을 통해 가족 사진의 개성을 온전히 반영하는 귀여운 'Sumone' 감성 마스코트 캐릭터 실시간 생성
  - **500P 반려친구 외형 변경 & 환생 시스템 (`InteriorScreen.tsx`)**: 가족 누구나 500P로 누적 레벨과 경험치를 보존하며 새 사진으로 외형을 리디자인/환생 가능
  - **가족 터치 교감 및 실시간 반응**: 캐릭터 탭 시 귀여운 반응과 대화 온기 통계 제공

---

### 5. 👨‍👩‍👧‍👦 가족 관리 & 최대 10인 정원 시스템 (Family & Members)
- **최대 가입 정원 10명 제한**: 가족 코드 참여 시 기존 가족 구성원이 10명이면 신규 가입 차단 (`최대 정원 10명 마감`)
- **실시간 정원 상태 모니터링**: 가족 페이지 내 `(N / 10명)` 카운터 및 10명 도달 시 `[정원 마감 (10/10)]` 배지 표시
- **초대 코드 안전 관리**: 정원 마감 시 초대 코드 복사 제어 및 정원 초과 가입 시도 방지
- **헤더 프로필 터치 이동 & 안전한 로그아웃**: 상단 헤더 내 프로필 칩 클릭으로 가족 관리 화면으로 이동, 가족 화면 내 전용 로그아웃 버튼 배치
- **카카오톡 스타일 맞춤형 프로필 아바타 & 다중 포맷 안정화 (`UserAvatar.js`)**: 앨범 사진을 1:1 정방형으로 선택해 프로필 사진으로 등록(카메라 뱃지, 실시간 미리보기, 기본 이모지 복원) 및 Base64 Data URI, Supabase Storage Public URL, 로컬 File URI를 자동 감지·정규화하여 화면 깨짐 및 원시 문자열 노출 없는 완벽한 원형 아바타 렌더링 지원
- **가족 가훈 & 구성원별 실시간 기분(Mood) 설정**: 6가지 감정 이모지(😄, 🥳, ☕, 😴, 🤒, 😭) 및 한 줄 상태 메시지 공유

---

### 6. 📸 가족 추억 앨범 & 6개월 포토북 스튜디오 (Photo Album & 6-Month Photobook Studio)
- **차세대 6개월 반기 포토북 스튜디오 (`PhotobookStudioScreen.tsx`)**:
  - **150×210mm A5 클래식 세로형 (15×21cm / 6×8인치) 24P 하드커버 양장본 특화**: 스마트폰 세로 사진 및 스몰톡 대화록·주간 컬러 챌린지 수용에 최적화된 1:1.4 비율의 단면 캔버스 기반 조판 스튜디오 (비좁은 정사각을 탈피한 출판 단행본 뷰)
  - **25페이지 1:1 낱장 스와이프 페이징 (Swipeable Pages Scroll)**: 실제 책장을 넘기듯 손가락 좌우 스와이프로 겉표지부터 P.1 ~ P.24까지 1페이지씩 1:1로 쾌적하게 넘김 및 즉시 편집
  - **가족 실시간 공동 편집 및 브로드캐스트 동기화 (Supabase Realtime Sync)**: 가족 중 한 명이 사진을 넣거나 표지 제목/부제, 레이아웃 포맷, 테마를 바꾸면 WebSocket 채널(`family-photobook-${familyId}`)을 통해 온 가족의 폰 화면에 0.1초 내 실시간으로 반영되고 변경 토스트 알림 표시
  - **기기 사진첩(갤러리) 직접 불러오기 (`expo-image-picker`)**: 채팅방 공유 사진이 없거나 부족하더라도 내 스마트폰 사진첩에서 직접 고화질 가족 사진을 선택하여 포토북 슬롯에 즉시 삽입 및 자동 아카이빙 지원
  - **캔버스 직상단 스마트 HUD 툴바 & 24P 낱장 내비게이션 바**: `[ 🎨 테마 ]` + `[ 🔤 폰트 & 크기 ]` + `[ < P.X / 24P > ]` 낱장 넘김 + `[ 📘 겉표지 ]` 퀵 탭 + `[ 📖 전체 목차 ]` 4열 24페이지 콤팩트 그리드 팝오버
  - **3대 코어 출판 포맷 체계**:
    - **포맷 1 [ 🖼️ 사진 전용 ]**: 15×21 A5 전면 사진(터치 시 즉시 사진 교체, 1장/2장 분할 지원) + AI 감성 글귀 리본
    - **포맷 2 [ 💬 스몰톡 전용 ]**: 선택된 서체·크기에 맞춰 정갈하게 조판된 가족 180문답 인터뷰 에세이 페이지 (질문 카드 원터치 인플레이스 교체 지원)
    - **포맷 3 [ 📑 사진 + 스몰톡 (FamLink 시그니처) ]**: 상단 52% 현장 사진 1장 + 하단 44% 질문 1개와 가족 답변이 결합된 하이브리드 페이지
  - **AI 글귀 특화**: P.1(프롤로그 시작하는 글) 및 P.16(에필로그 마치는 글)에서 6개월간의 가족 스몰톡 기록을 분석하여 문학 에세이를 AI가 자동 집필
  - **실물 책 1:1 전체화면 감상 뷰어 (Full-screen Book Reader)**: 무거운 외부 PDF/뷰어 라이브러리 없이 순수 React Native 기반으로 구현된 몰입형 독서 모드. 상단 헤더의 `[👁️ 크게 보기]` 또는 캔버스 뱃지 터치 시 열리며, 편집용 UI 버튼이나 교체 뱃지를 모두 숨기고 150×210mm A5 실물 판형 비율 그대로 큰 글씨와 시원한 사진으로 책장을 좌우로 넘겨보며 온 가족이 함께 감상 가능
  - **듀얼 뷰포트 [페이지, 스크롤]**: 상단 우측 원터치 스위처로 1:1 완벽 단면 페이지 편집 모드와 겉표지~P.16 전체 연속 피드 스크롤 감상 모드를 인플레이스 전환
  - **100% 가족 포인트 실물 도서 교환 & 주문 DB 연동 (`photobook_orders`)**: 150×210mm A5 세로형 고급 양장 하드커버(랑데뷰 160g) 1권 12,000 P(가족 활동 포인트 100% 전액 교환, 실결제액 0원 무료 배송), 부모님/선물용 추가 1권(+12,000 P), Supabase `photobook_orders` 주문 테이블 실시간 INSERT(주문번호, 수령인, 배송지, 우편번호, 요청사항, 상태 등) 및 가족 단톡방 주문 알림 연동
- **직관적인 2단 서브탭 구조 (`[📖 포토북 스튜디오]` / `[💬 스몰톡 아카이브]`)**:
  - 단순 사진 나열형 갤러리 구조를 탈피하고, 우리 가족의 추억 책을 직접 엮어가는 **'포토북 스튜디오'**와 지금까지 나눈 소중한 대화 기록을 탐색하는 **'스몰톡 아카이브'**로 일원화
- **Supabase DB 기반 스몰톡 질문 관리 (`small_talk_topics`) & 이모티콘 전면 배제**:
  - 질문 리스트를 코드 하드코딩에서 Supabase DB 테이블(`small_talk_topics`) 기반으로 마이그레이션하여 패밀리별 질문 관리 및 실시간 동기화 지원
  - 질문 생성 및 렌더링 시 이모티콘(이모지)을 전면 제거하여 정갈하고 가독성 높은 한국어 문장 큐레이션 제공
  - 기존 하드코딩 샘플 답변을 전면 제거하고 Supabase `small_talk_responses`에 저장된 실제 가족 구성원들의 답변 및 오늘 활성화된 질문(`오늘의 질문 🌟`)만을 추출하여 렌더링
  - 질문별 가족 구성원 아바타, 이름/역할 뱃지, 등록 일자, 대화 말풍선 배치
  - `[포토북에 담기 📖]` 원터치 토글 버튼을 지원하여 원하는 가족 문답만 쏙 골라 포토북 인터뷰 챕터로 수록
- **동적 기간 필터링(현재 월, 전 월, 전체, 연·월 선택) & 질문별 전체 문답 진행률 통계**:
  - `2026년 10월 (N/M)`, `2026년 9월 (N/M)`, `전체보기 (N/M)` 칩을 통해 전체 질문 수 대비 우리 가족이 답변 완료한 질문 수를 명확하게 파악
  - **`[🗓️ 연·월 선택]` 모달 피커 (`MonthPickerModal`)**: 수년 치 가족 문답이 누적되더라도 연도별 아코디언 및 월별 그리드를 통해 원하는 과거 시점으로 1초 만에 점프 탐색 가능
- **풀스크린 북 리더 & 실물 양장본(POD) 인쇄 발주 일원화 (`PhotobookStudioScreen.js`)**:
  - 구형 150×150mm 모달을 제거하고 150×210mm A5 24P 단행본 조판 캔버스 및 풀스크린 북 리더로 통합
  - 가족들이 함께 모은 포인트(P)를 차감하여 150×210mm A5 규격 300DPI 고급 하드커버 양장본 실물 인쇄 및 배송 신청 연동

---

### 7. 🔔 앱 푸시 알림 (Expo Push Notifications)
- **실시간 원격 푸시 알림**: 새 메시지 도착 시 상대방 기기(iOS/Android)로 푸시 알림 전송 및 딥링크 지원

---

## 🛠 기술 스택 (Tech Stack)

### Frontend
- **Framework**: React Native (Expo SDK 54), React 19, React Native Web
- **Icons & UI**: `lucide-react-native`, React Native StyleSheet (반응형 모바일 & 웹 레이아웃)
- **Media & Hardware**: `expo-image-picker`, `expo-notifications`, `expo-device`
- **Storage**: `@react-native-async-storage/async-storage`

### AI & 출판 엔진
- **AI Models**: Google Gemini (`gemini-2.5-flash`), Imagen (`imagen-4.0-generate-001`)
- **Print Engine**: CSS3 `@media print`, 150×210mm A5 세로형 표준 판형 300 DPI 벡터/타이포그래피 출판 조판 레이아웃
- **POD Architecture**: 실물 양장 하드커버/소프트커버 규격 도서 발주 인터페이스

### Backend & Infrastructure
- **Database & Auth**: Supabase (PostgreSQL, Supabase Auth, Row Level Security)
- **Real-time Sync**: Supabase Realtime Channels (PostgreSQL Websocket)
- **Storage**: Supabase Storage (`family-photos` bucket) & Base64 Data URL Fallback
- **Push Service**: Expo Push Notification Service

---

## 🚀 시작하기 (Getting Started)

### 1. 프로젝트 클론 및 패키지 설치
```bash
git clone https://github.com/LYHTemptation/FamLink.git
cd FamLink
npm install
```

### 2. 환경 변수 (`.env`) 설정
프로젝트 루트 디렉토리에 `.env` 파일을 생성하고 Supabase 및 Gemini 접속 정보를 작성합니다:
```env
EXPO_PUBLIC_SUPABASE_URL=https://your-supabase-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
EXPO_PUBLIC_GEMINI_API_KEY=your-gemini-api-key
```

### 3. Supabase 데이터베이스 구축
Supabase 대시보드의 **SQL Editor**에서 프로젝트 내 [`supabase_schema.sql`](./supabase_schema.sql) 파일의 전체 SQL 스크립트를 붙여넣고 실행합니다.

### 4. 앱 실행
```bash
# Expo 개발 서버 시작 (웹/모바일)
npm start

# 웹 브라우저에서 바로 열기
npm run web
```
- **Android**: 스마트폰의 `Expo Go` 앱으로 터미널의 QR 코드를 스캔
- **iOS**: 스마트폰 카메라 앱으로 QR 코드를 스캔하여 `Expo Go`로 열기

### 5. 앱 빌드 및 추출 (EAS Build)
```bash
# 안드로이드 프리뷰 빌드 실행 (APK 추출)
eas build -p android --profile preview
```

---

## 📂 프로젝트 구조 (Project Structure)

```
FamLink/
├── assets/                          # 이미지 및 아이콘 에셋
├── components/                      # 핵심 화면 및 모달 컴포넌트
│   ├── HomeScreen.js                # Figma 디자인 기반 통합 홈 대시보드 (퀘스트/반려몽/채팅/이야기책 허브)
│   ├── FeedScreen.tsx               # 가족 피드 & 주간 컬러 챌린지 메인 화면
│   ├── CalendarScreen.tsx            # 공유 캘린더 & D-Day 기념일
│   ├── SmallTalkScreen.tsx           # [함께 허브] 데일리 스몰톡 & 2대 서브탭 (가족 장보기/집안일, 패밀리 미니게임)
│   ├── ShoppingListScreen.tsx        # 장보기 & 집안일 체크리스트 (임베디드 모드 지원)
│   ├── InteriorScreen.js            # 풀스크린 감성 룸 & 테마/도감/성장 관리 컨테이너
│   ├── InteriorStyles.ts            # 풀스크린 룸 & 플로팅 글래스 헤더 전용 모듈화 스타일시트 (TypeScript)
│   ├── PetmongGameEngine.js         # 가족 대화 흡수 자율 성장 엔진 (온기 게이지, 온기 열매, 5대 자율 일상 루틴)
│   ├── PetmongGrowthBookModal.js    # 우리 가족 반려몽 4단계 성장 타임라인 및 동물상 도감
│   ├── FamilyScreen.tsx              # 가족 프로필, 기분 상태 & 가훈 관리
│   ├── PhotoAlbumScreen.tsx         # 가족 포토북 스튜디오 & 스몰톡 문답 아카이브 허브 (TypeScript)
│   ├── PhotobookStudioScreen.js     # 6개월 반기 포토북 스튜디오 (24P A5 단행본 조판 캔버스 & POD 커머스)
│   ├── UserAvatar.tsx               # 사진(Data URI/URL) & 이모지 아바타 반응형 렌더링 컴포넌트 (TypeScript)
│   ├── photobook/                   # 포토북 스튜디오 모듈화 서브 패키지 (TypeScript)
│   │   ├── photobookConstants.ts    # 포토북 테마·볼륨·24P 스프레드 명세 및 문답 프리셋
│   │   ├── PhotobookHudModals.tsx   # 테마·서체·24P 빠른 이동 그리드 모달 컴포넌트
│   │   └── PhotobookStyles.ts       # 포토북 스튜디오 전용 스타일시트
│   ├── feed/                        # 가족 피드 & 주간 컬러 챌린지 서브 패키지 (TypeScript)
│   │   ├── colorChallengeConstants.ts # 12색 주간 컬러 팔레트·타입 및 ISO 주차 유틸
│   │   ├── feedTimelineHelpers.ts   # 피드 직렬화·파싱·타임라인·아카이브 순수 헬퍼
│   │   ├── ColorChallengeBanner.tsx # 주간 컬러 챌린지 배너 및 진행률 위젯
│   │   ├── ColorArchiveModal.tsx    # 12색 컬러 도감 & 주차별 컬러 엽서 아카이브 모달
│   │   ├── colorPostcardExporter.ts # 4:5 컬러 엽서 PNG Canvas 내보내기 유틸
│   │   ├── FeedPostCard.tsx         # 피드 게시글 카드(하트·댓글·삭제·사진 뷰어)
│   │   ├── FeedComposerModal.tsx    # 새 피드/컬러 미션 작성 모달
│   │   ├── FeedImageViewerModal.tsx # 전체화면 사진 확대·저장 뷰어 모달
│   │   └── FeedStyles.ts            # 가족 피드 전용 스타일시트
│   ├── petmong/                     # 반려몽 룸 물리·애니메이션·온기 모달 서브 패키지 (TypeScript)
│   │   ├── petmongConstants.tsx     # 수호 별자리 8종, 부유 하트 파티클, 바닥 탭 물결 리플 컴포넌트
│   │   ├── PetmongWarmthModal.tsx   # 가족 대화 온기 지수 및 성장 스탯 상세 모달
│   │   └── PetmongStyles.ts         # 반려몽 룸 엔진 전용 스타일시트
│   ├── smalltalk/                   # 오늘 함께(스몰톡/집안일) 모듈화 서브 패키지 (TypeScript)
│   │   ├── smallTalkHelpers.ts      # 한국형 생활 집안일 스마트 아이콘·카테고리 매퍼
│   │   ├── SmallTalkModals.tsx      # 스몰톡 답변 작성·열람 및 집안일 추가 모달
│   │   └── SmallTalkStyles.ts       # 스몰톡 & 집안일 허브 전용 스타일시트
│   ├── app/                         # 메인 앱 셸·내비게이션·전역 모달 서브 패키지 (TypeScript)
│   │   ├── appConstants.ts          # 초기 목업 데이터, 가족 기본 역할 및 날짜 유틸
│   │   ├── AppNavigationShell.tsx   # 상단 헤더(Navbar), 하단 5탭 바(Tabbar), 시뮬레이터/축하 모달
│   │   └── AppStyles.ts             # 메인 앱 레이아웃 전용 스타일시트
│   ├── minigames/                   # 체류형 인터랙티브 미니게임 (2대 집중 라인업)
│   │   ├── BubblePopGame.tsx        # 제1탄 [버블 머지] (60fps Canvas2D 서바이벌 물리 퍼즐)
│   │   ├── bubbleMergeEngineHtml.ts # Canvas2D 강체 물리·파티클·Web Audio 통합 엔진
│   │   ├── bubbleMergeConfig.ts     # 버블 머지 9단계 티어·보상·브릿지 스펙
│   │   ├── BubbleTierArtwork.tsx    # 9단계 커스텀 벡터 SVG 버블 아트워크
│   │   └── SnackCatchGame.tsx       # 제2탄 [과일 슬라이스] (콤보 액션 게임)
│   └── icons/                       # 전용 SVG 및 Lucide 커스텀 아이콘 팩
├── types/                           # 전역 도메인 TypeScript 인터페이스 (domain.ts)
├── theme/                           # 전역 디자인 시스템 및 공통 스타일 (colors.ts, typography.ts, commonStyles.ts)
├── lib/                             # 공통 라이브러리 및 AI/DB 서비스
│   ├── supabase.ts                  # Supabase 클라이언트 인스턴스 (TypeScript)
│   ├── aiSystemPrompts.ts           # Gemini AI 표준 시스템 프롬프트 & 페르소나 모듈 (TypeScript)
│   ├── imageTransparencyService.ts  # 크로스플랫폼 순수 TS 온디바이스 배경 투명화 파이프라인 (BFS Flood-Fill)
│   ├── petmongEvolution.ts          # 반려몽 4단계 성장 마일스톤 및 동물상 진화 스펙 (TypeScript)
│   └── petmongEvolutionService.ts   # Gemini 2.5 Flash 기반 AI 진화 생성 & 상태 동기화 서비스 (TypeScript)
├── services/                        # 비즈니스 로직 및 외부 API/DB 연동 서비스 계층 (TypeScript)
│   ├── geminiService.ts             # Gemini 2.5 Flash 텍스트/비전/이미지 생성 통합 AI 서비스
│   ├── photobookService.ts          # 포토북 원격 동기화(family_photobooks) 및 POD 주문(photobook_orders) 서비스
│   ├── smallTalkService.ts          # 스몰톡 질문 DB 조회·시딩 및 날짜별 질문 매핑 서비스
│   └── familyDataService.ts         # 반복 집안일 자정 리셋, 메시지 정규화, 반려몽 생체 게이지 소모 계산 서비스
├── screens/                         # 사용자 인증 및 로그인 (AuthScreen.js)
├── utils/                           # 알림(notifications.ts), 데일리 주제(topics.ts), 공휴일(koreanHolidays.ts), 에러 핸들러(errorHandler.ts), 웹 알림 폴리필(webAlertPolyfill.ts)
├── scripts/                         # 유지보수 및 품질 검증 스크립트
│   ├── check-syntax.js              # Babel AST 기반 문법 및 미선언 참조(ReferenceError) 자동 전수 검사
│   └── sync-readme.js               # 문서-컴포넌트 자동 동기화 검증
├── App.js                           # 메인 애플리케이션 진입점 & 글로벌 상태 관리
├── app.json                         # Expo 프로젝트 구성 파일
├── supabase_schema.sql              # Supabase 데이터베이스 전체 DDL (petmong_whispers 등 포함)
└── package.json                     # 의존성 패키지 및 실행 스크립트 명세
```

---

## 🛡️ 무결성 검증 및 README 최신화 가이드 (Verification & Docs Sync)

FamLink는 코드 품질 무결성과 최신 문서 동기화를 위해 자동화 스크립트 및 에이전트 강제 규칙이 설정되어 있습니다:

```bash
# 1. 문법 오류(SyntaxError) 및 미선언 식별자(ReferenceError) 전수 정적 분석
npm run check:syntax

# 2. 컴포넌트-문서 동기화 상태 점검
npm run docs:sync

# 3. 올인원 사전 검증 (Syntax Check + Docs Sync)
npm run verify
```
- **사전 무결성 검증 ([scripts/check-syntax.js](./scripts/check-syntax.js))**: Babel AST Parser & Traversal을 통해 프로젝트 소스 코드(28개+) 전체를 스캔하여 런타임 `ReferenceError`(import 누락, 미정의 훅/함수 호출 등)를 사전에 100% 탐지·차단합니다.
- **AI Agent 개발자 규칙 ([AGENTS.md](./AGENTS.md))**: 기능 추가 및 리팩토링 후 반드시 `npm run verify`를 실행하여 정적 무결성을 통과한 뒤에만 완료하도록 시스템 레벨에서 강제되어 있습니다.

---

## 📄 라이선스 (License)

This project is licensed under the MIT License - see the [LICENSE](./LICENSE) file for details.
