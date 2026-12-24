-- FamLink Supabase Database Schema (안전한 재실행 가능 버젼)
-- Copy and paste this script into your Supabase project's SQL Editor (https://supabase.com) and click "Run".

-- 1. 가족 방 테이블 (families)
CREATE TABLE IF NOT EXISTS families (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. 가족 포인트 테이블 (family_points)
CREATE TABLE IF NOT EXISTS family_points (
  family_id UUID PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  points INTEGER DEFAULT 0 NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. 사용자 프로필 테이블 (profiles)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  family_id UUID REFERENCES families(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  avatar TEXT DEFAULT '👦' NOT NULL,
  color TEXT DEFAULT '#8E8E93' NOT NULL,
  role TEXT, -- mom, dad, son, daughter 등
  mood TEXT DEFAULT '😊' NOT NULL,
  status_text TEXT DEFAULT '' NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 기존 profiles 테이블이 이미 있는 경우 새 컬럼 추가
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS mood TEXT DEFAULT '😊' NOT NULL;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS status_text TEXT DEFAULT '' NOT NULL;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS push_token TEXT;

-- 4. 메신저 메시지 테이블 (messages)
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  room_id TEXT DEFAULT 'family-group' NOT NULL,
  text TEXT,
  image_url TEXT,
  read_by UUID[] DEFAULT '{}'::uuid[] NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 기존 messages 테이블에 새 컬럼 추가
ALTER TABLE messages ADD COLUMN IF NOT EXISTS room_id TEXT DEFAULT 'family-group' NOT NULL;

-- 5. 캘린더 일정 테이블 (events)
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  end_date TEXT,
  time TEXT NOT NULL,
  category TEXT DEFAULT 'etc' NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE events ADD COLUMN IF NOT EXISTS end_date TEXT;

-- 6. 스몰톡 질문 리스트 테이블 (small_talk_topics)
CREATE TABLE IF NOT EXISTS small_talk_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE, -- NULL이면 모든 가족 공용 질문, 특정 ID면 가족 맞춤 질문
  question TEXT NOT NULL,
  category TEXT DEFAULT '일상' NOT NULL,
  assigned_date TEXT, -- 특정 일자 배정 시 (예: '2026-10-02')
  order_index INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 6-1. 스몰톡 답변 테이블 (small_talk_responses)
CREATE TABLE IF NOT EXISTS small_talk_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  topic TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 7~8. 구형 쿠폰/보상 레거시 테이블 정리 (포토북 실물 도서 & 반려몽 토크노믹스로 일원화됨)
DROP TABLE IF EXISTS public.user_coupons CASCADE;
DROP TABLE IF EXISTS public.rewards CASCADE;

-- 9. 가족 장보기 및 체크리스트 테이블 (shopping_items)
CREATE TABLE IF NOT EXISTS shopping_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  assignee TEXT DEFAULT '가족 전체' NOT NULL,
  is_completed BOOLEAN DEFAULT false NOT NULL,
  completed_by TEXT,
  points_earned BOOLEAN DEFAULT false NOT NULL,
  completed_date TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS points_earned BOOLEAN DEFAULT false NOT NULL;
ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS completed_date TEXT;
ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS repeat_type TEXT DEFAULT 'none';

-- 10. 트리거: 새 가족(families) 생성 시 포인트 행 자동 생성
CREATE OR REPLACE FUNCTION public.handle_new_family()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.family_points (family_id, points)
  VALUES (new.id, 0)
  ON CONFLICT (family_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_family_created ON public.families;
CREATE TRIGGER on_family_created
  AFTER INSERT ON public.families
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_family();

-- 11. 행 레벨 보안 (RLS) 설정 (하단 21번 및 32번 섹션에서 전 테이블 가족 단위 RLS 활성화)
-- (보안 감사 반영: 구형 DISABLE ROW LEVEL SECURITY 구문 제거 — 실행 중 RLS 무방비 구간 차단)

-- 12. 실시간 기능(Realtime) 추가 테이블 등록
DO $$
BEGIN
  BEGIN alter publication supabase_realtime add table messages; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table events; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table small_talk_topics; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table small_talk_responses; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table family_points; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table profiles; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table shopping_items; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table petmong_characters; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter publication supabase_realtime add table petmong_activities; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter table petmong_characters replica identity full; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN alter table petmong_activities replica identity full; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- 13. Supabase Storage 사진 업로드용 버킷 (family-photos) 생성
-- (Storage RLS 정책은 하단 21번 섹션의 get_my_family_id / is_admin 함수 정의 이후에 적용됩니다)
INSERT INTO storage.buckets (id, name, public)
VALUES ('family-photos', 'family-photos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 14~15. 구형 가구 배치/평면도 레거시 테이블 정리 (반려몽 감성 거실 테마로 일원화됨)
DROP TABLE IF EXISTS public.placed_furniture CASCADE;
DROP TABLE IF EXISTS public.house_layouts CASCADE;

-- 16. 반려몽 캐릭터 테이블 (petmong_characters)
CREATE TABLE IF NOT EXISTS petmong_characters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT,
  image_url TEXT,
  personality TEXT NOT NULL,
  level INTEGER DEFAULT 1 NOT NULL,
  exp INTEGER DEFAULT 0 NOT NULL,
  vitals JSONB DEFAULT '{"hunger":80,"happiness":85,"cleanliness":90,"energy":95}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE petmong_characters ADD COLUMN IF NOT EXISTS vitals JSONB DEFAULT '{"hunger":80,"happiness":85,"cleanliness":90,"energy":95}'::jsonb;
ALTER TABLE petmong_characters ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());
ALTER TABLE petmong_characters ADD COLUMN IF NOT EXISTS style_preset TEXT DEFAULT 'cozy_creature';
ALTER TABLE petmong_characters ENABLE ROW LEVEL SECURITY;

-- 17. 반려몽 활동 및 상호작용 기록 (petmong_activities)
CREATE TABLE IF NOT EXISTS petmong_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  actor_id UUID REFERENCES petmong_characters(id) ON DELETE CASCADE NOT NULL,
  target_id UUID REFERENCES petmong_characters(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE petmong_activities ENABLE ROW LEVEL SECURITY;

-- 18. 반려몽 비밀 귓속말 & 감성 편지 배달부 (petmong_whispers)
CREATE TABLE IF NOT EXISTS petmong_whispers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  from_user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  to_user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN DEFAULT false NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE petmong_whispers ENABLE ROW LEVEL SECURITY;

-- 19. 포토북 실물 주문 테이블 (photobook_orders)
CREATE TABLE IF NOT EXISTS photobook_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE,
  profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  volume_id TEXT DEFAULT 'vol-1',
  order_number TEXT UNIQUE NOT NULL,
  book_title TEXT NOT NULL,
  cover_type TEXT DEFAULT '양장본',
  page_count INTEGER DEFAULT 16,
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  postal_code TEXT,
  shipping_address TEXT NOT NULL,
  shipping_memo TEXT,
  points_deducted INTEGER DEFAULT 0,
  book_snapshot JSONB,
  status TEXT DEFAULT 'pending' NOT NULL,
  tracking_number TEXT,
  courier TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
ALTER TABLE photobook_orders ADD COLUMN IF NOT EXISTS volume_id TEXT DEFAULT 'vol-1';
ALTER TABLE photobook_orders ADD COLUMN IF NOT EXISTS points_deducted INTEGER DEFAULT 0;
ALTER TABLE photobook_orders ADD COLUMN IF NOT EXISTS book_snapshot JSONB;
ALTER TABLE photobook_orders ENABLE ROW LEVEL SECURITY;

-- 20. 가족 공동 포토북 편집 상태 테이블 (family_photobooks)
CREATE TABLE IF NOT EXISTS family_photobooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id UUID REFERENCES families(id) ON DELETE CASCADE NOT NULL,
  volume_id TEXT DEFAULT 'vol-1' NOT NULL,
  title TEXT DEFAULT '우리 가족의 첫 번째 이야기 (Vol. 1)' NOT NULL,
  subtitle TEXT DEFAULT '사소한 일상이 모여 만든 가장 눈부신 기적' NOT NULL,
  cover_signature TEXT DEFAULT '우리 가족의 따뜻한 이야기',
  cover_photo_url TEXT,
  cover_style TEXT DEFAULT 'classic',
  theme_id TEXT DEFAULT 'linen',
  font_family TEXT DEFAULT 'serif',
  font_size TEXT DEFAULT 'medium',
  spread_photos JSONB DEFAULT '{}'::jsonb,
  spread_layouts JSONB DEFAULT '{}'::jsonb,
  page_formats JSONB DEFAULT '{}'::jsonb,
  spread_captions JSONB DEFAULT '{}'::jsonb,
  custom_spread_topics JSONB DEFAULT '{}'::jsonb,
  custom_gallery_photos JSONB DEFAULT '[]'::jsonb,
  prologue_essay TEXT,
  epilogue_essay TEXT,
  is_locked BOOLEAN DEFAULT false,
  updated_by TEXT,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  UNIQUE(family_id, volume_id)
);
ALTER TABLE family_photobooks ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT false;
ALTER TABLE family_photobooks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all access to family_photobooks" ON family_photobooks;

-- Realtime 복제 활성화
DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE family_photobooks; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER TABLE family_photobooks REPLICA IDENTITY FULL; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;


-- =================================================================================
-- 21. 가족 단위 행 레벨 보안(RLS) 헬퍼 함수 및 성능 인덱스 (Phase 4 Security Hardening)
-- =================================================================================

-- 21-1. 무한 재귀 없이 현재 로그인 사용자의 family_id를 반환하는 SECURITY DEFINER 헬퍼
CREATE OR REPLACE FUNCTION public.get_my_family_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT family_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

-- 21-1b. 현재 로그인 사용자가 관리자(role = 'admin')인지 확인하는 SECURITY DEFINER 헬퍼
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 21-1c. 일반 사용자가 임의로 자신의 role을 'admin'으로 변경(권한 상승)하지 못하도록 차단하는 보안 트리거
CREATE OR REPLACE FUNCTION public.prevent_admin_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 새로 'admin' 권한을 넣으려 할 때, 기존에 이미 admin이 아니면서 일반 클라이언트(authenticated/anon) 요청인 경우 차단
  IF NEW.role = 'admin' AND (TG_OP = 'INSERT' OR OLD.role IS DISTINCT FROM 'admin') THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION '보안 정책 위반: 관리자(admin) 권한은 직접 부여할 수 없습니다.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_admin_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_admin_role_escalation
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_admin_role_escalation();

-- 21-2. 주요 조회 쿼리 성능 최적화 B-Tree 인덱스
CREATE INDEX IF NOT EXISTS idx_profiles_family_id ON public.profiles(family_id);
CREATE INDEX IF NOT EXISTS idx_messages_family_created ON public.messages(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_family_room ON public.messages(family_id, room_id);
CREATE INDEX IF NOT EXISTS idx_events_family_date ON public.events(family_id, date);
CREATE INDEX IF NOT EXISTS idx_small_talk_topics_family_order ON public.small_talk_topics(family_id, order_index);
CREATE INDEX IF NOT EXISTS idx_small_talk_responses_family_topic ON public.small_talk_responses(family_id, topic);
CREATE INDEX IF NOT EXISTS idx_shopping_items_family_created ON public.shopping_items(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_petmong_characters_family ON public.petmong_characters(family_id);
CREATE INDEX IF NOT EXISTS idx_petmong_activities_family_created ON public.petmong_activities(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_petmong_whispers_family_to ON public.petmong_whispers(family_id, to_user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_photobook_orders_family_created ON public.photobook_orders(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_family_photobooks_family_vol ON public.family_photobooks(family_id, volume_id);

-- 21-3. 핵심 테이블 RLS 활성화 및 가족 단위 접근 정책 정의 (관리자 public.is_admin() 전체 허용)
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.small_talk_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.small_talk_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petmong_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petmong_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petmong_whispers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photobook_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_photobooks ENABLE ROW LEVEL SECURITY;

-- (1) families: 소속 가족만 조회·수정 허용, 삭제는 관리자 전용, 신규 가족 생성은 로그인 유저만 허용
DROP POLICY IF EXISTS "families_select_policy" ON public.families;
CREATE POLICY "families_select_policy" ON public.families
  FOR SELECT USING (id = public.get_my_family_id() OR public.is_admin());

DROP POLICY IF EXISTS "families_insert_policy" ON public.families;
CREATE POLICY "families_insert_policy" ON public.families
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "families_update_policy" ON public.families;
CREATE POLICY "families_update_policy" ON public.families
  FOR UPDATE
  USING (id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (id = public.get_my_family_id() OR public.is_admin());

DROP POLICY IF EXISTS "families_delete_policy" ON public.families;
CREATE POLICY "families_delete_policy" ON public.families
  FOR DELETE USING (public.is_admin());

-- (1-b) 회원가입 전 가족 코드 유효성 및 10명 정원 검증 전용 SECURITY DEFINER RPC (anon/authenticated 허용)
CREATE OR REPLACE FUNCTION public.check_family_code_for_join(p_family_code TEXT)
RETURNS TABLE (
  family_id UUID,
  family_code TEXT,
  member_count BIGINT,
  is_full BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_family_id UUID;
  v_family_code TEXT;
  v_count BIGINT;
BEGIN
  SELECT f.id, f.family_code
  INTO v_family_id, v_family_code
  FROM public.families f
  WHERE upper(trim(f.family_code)) = upper(trim(p_family_code))
  LIMIT 1;

  IF v_family_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_count
  FROM public.profiles p
  WHERE p.family_id = v_family_id;

  RETURN QUERY SELECT v_family_id, v_family_code, v_count, (v_count >= 10);
END;
$$;
GRANT EXECUTE ON FUNCTION public.check_family_code_for_join(TEXT) TO anon, authenticated;

-- (2) profiles: 같은 가족 구성원만 조회 허용, 본인 프로필만 생성·수정·삭제 허용 (+ family_id 임의 변경 차단)
DROP POLICY IF EXISTS "profiles_select_family" ON public.profiles;
CREATE POLICY "profiles_select_family" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR family_id = public.get_my_family_id()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "profiles_insert_self" ON public.profiles;
CREATE POLICY "profiles_insert_self" ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_self_or_family" ON public.profiles;
CREATE POLICY "profiles_update_self_or_family" ON public.profiles
  FOR UPDATE
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    (id = auth.uid() AND family_id IS NOT DISTINCT FROM public.get_my_family_id())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "profiles_delete_self" ON public.profiles;
CREATE POLICY "profiles_delete_self" ON public.profiles
  FOR DELETE USING (id = auth.uid() OR public.is_admin());

-- (3) family_points: 소속 가족 포인트만 조회·적립·차감 허용 (+ 관리자 전체 허용)
DROP POLICY IF EXISTS "family_points_isolation" ON public.family_points;
CREATE POLICY "family_points_isolation" ON public.family_points
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- (4) messages: 소속 가족 대화방 메시지만 접근 허용 (+ 관리자 전체 허용)
DROP POLICY IF EXISTS "messages_family_isolation" ON public.messages;
CREATE POLICY "messages_family_isolation" ON public.messages
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- (5) events: 소속 가족 캘린더 일정만 접근 허용 (+ 관리자 전체 허용)
DROP POLICY IF EXISTS "events_family_isolation" ON public.events;
CREATE POLICY "events_family_isolation" ON public.events
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- (6) small_talk_topics: 공용 질문(family_id IS NULL)은 조회만 허용, 쓰기·삭제는 소속 가족 질문 또는 관리자만 허용
DROP POLICY IF EXISTS "small_talk_topics_family_isolation" ON public.small_talk_topics;
DROP POLICY IF EXISTS "small_talk_topics_select_policy" ON public.small_talk_topics;
DROP POLICY IF EXISTS "small_talk_topics_write_policy" ON public.small_talk_topics;
DROP POLICY IF EXISTS "small_talk_topics_update_policy" ON public.small_talk_topics;
DROP POLICY IF EXISTS "small_talk_topics_delete_policy" ON public.small_talk_topics;

CREATE POLICY "small_talk_topics_select_policy" ON public.small_talk_topics
  FOR SELECT USING (family_id IS NULL OR family_id = public.get_my_family_id() OR public.is_admin());

CREATE POLICY "small_talk_topics_write_policy" ON public.small_talk_topics
  FOR INSERT WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

CREATE POLICY "small_talk_topics_update_policy" ON public.small_talk_topics
  FOR UPDATE
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

CREATE POLICY "small_talk_topics_delete_policy" ON public.small_talk_topics
  FOR DELETE USING (family_id = public.get_my_family_id() OR public.is_admin());

-- (7) small_talk_responses: 소속 가족 스몰톡 답변만 접근 허용 (+ 관리자 전체 허용)
DROP POLICY IF EXISTS "small_talk_responses_family_isolation" ON public.small_talk_responses;
CREATE POLICY "small_talk_responses_family_isolation" ON public.small_talk_responses
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- (8) shopping_items: 소속 가족 장보기/집안일 항목만 접근 허용 (+ 관리자 전체 허용)
DROP POLICY IF EXISTS "shopping_items_family_isolation" ON public.shopping_items;
CREATE POLICY "shopping_items_family_isolation" ON public.shopping_items
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- (9) petmong_characters, petmong_activities, petmong_whispers: 소속 가족만 접근 허용 (+ 관리자 전체 허용)
DROP POLICY IF EXISTS "petmong_characters_family_isolation" ON public.petmong_characters;
CREATE POLICY "petmong_characters_family_isolation" ON public.petmong_characters
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

DROP POLICY IF EXISTS "petmong_activities_family_isolation" ON public.petmong_activities;
CREATE POLICY "petmong_activities_family_isolation" ON public.petmong_activities
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

DROP POLICY IF EXISTS "petmong_whispers_family_isolation" ON public.petmong_whispers;
CREATE POLICY "petmong_whispers_family_isolation" ON public.petmong_whispers
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- (10) photobook_orders & family_photobooks: 소속 가족만 조회·생성 허용, 주문 상태 변경·삭제는 관리자 전용
DROP POLICY IF EXISTS "photobook_orders_family_isolation" ON public.photobook_orders;
DROP POLICY IF EXISTS "photobook_orders_select_policy" ON public.photobook_orders;
DROP POLICY IF EXISTS "photobook_orders_insert_policy" ON public.photobook_orders;
DROP POLICY IF EXISTS "photobook_orders_admin_modify" ON public.photobook_orders;
DROP POLICY IF EXISTS "photobook_orders_admin_delete" ON public.photobook_orders;

CREATE POLICY "photobook_orders_select_policy" ON public.photobook_orders
  FOR SELECT USING (family_id = public.get_my_family_id() OR public.is_admin());

CREATE POLICY "photobook_orders_insert_policy" ON public.photobook_orders
  FOR INSERT WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

CREATE POLICY "photobook_orders_admin_modify" ON public.photobook_orders
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "photobook_orders_admin_delete" ON public.photobook_orders
  FOR DELETE USING (public.is_admin());

DROP POLICY IF EXISTS "Allow all access to family_photobooks" ON public.family_photobooks;
DROP POLICY IF EXISTS "family_photobooks_family_isolation" ON public.family_photobooks;
CREATE POLICY "family_photobooks_family_isolation" ON public.family_photobooks
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- (11) Storage 버킷(family-photos) 보안 강화: 비인증(anon) 목록 조회·쓰기·삭제 차단 및 소속 가족 경로 격리
DROP POLICY IF EXISTS "Allow Public Storage Access" ON storage.objects;
DROP POLICY IF EXISTS "family_photos_authenticated_select" ON storage.objects;
DROP POLICY IF EXISTS "family_photos_authenticated_insert" ON storage.objects;
DROP POLICY IF EXISTS "family_photos_authenticated_update" ON storage.objects;
DROP POLICY IF EXISTS "family_photos_authenticated_delete" ON storage.objects;

CREATE POLICY "family_photos_authenticated_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'family-photos'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = public.get_my_family_id()::text
      OR (storage.foldername(name))[1] IN ('petmong_stages', 'photobook', 'photobooks')
    )
  );

CREATE POLICY "family_photos_authenticated_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'family-photos'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = public.get_my_family_id()::text
      OR (storage.foldername(name))[1] IN ('petmong_stages', 'photobook', 'photobooks')
    )
  );

CREATE POLICY "family_photos_authenticated_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'family-photos'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = public.get_my_family_id()::text
      OR (storage.foldername(name))[1] IN ('petmong_stages', 'photobook', 'photobooks')
    )
  )
  WITH CHECK (
    bucket_id = 'family-photos'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = public.get_my_family_id()::text
      OR (storage.foldername(name))[1] IN ('petmong_stages', 'photobook', 'photobooks')
    )
  );

CREATE POLICY "family_photos_authenticated_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'family-photos'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = public.get_my_family_id()::text
      OR (storage.foldername(name))[1] = 'petmong_stages'
    )
  );

-- ==========================================
-- 22. 회원 탈퇴 시 auth.users 및 프로필 완전 삭제 RPC (Apple Guideline 5.1.1(v) 대응 & 관리자 강제 탈퇴 지원)
-- ==========================================
CREATE OR REPLACE FUNCTION public.delete_user_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '인증된 사용자만 회원 탈퇴를 진행할 수 있습니다.';
  END IF;

  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;
GRANT EXECUTE ON FUNCTION public.delete_user_account() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_user(target_user_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_admin() THEN
    DELETE FROM public.profiles WHERE id = target_user_id;
    DELETE FROM auth.users WHERE id = target_user_id;
  ELSE
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(UUID) TO authenticated;

-- ==========================================
-- 23. 전역 클라이언트·비즈니스 에러 로그 관제 테이블 (app_error_logs)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.app_error_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  family_id UUID REFERENCES public.families(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name TEXT,
  severity TEXT DEFAULT 'error' NOT NULL, -- 'fatal' | 'error' | 'warn'
  source TEXT DEFAULT 'app' NOT NULL,     -- 'ui_boundary' | 'show_error' | 'gemini_api' | 'photobook_order' 등
  screen TEXT,
  error_code TEXT,
  error_message TEXT NOT NULL,
  stack_trace TEXT,
  platform TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  is_resolved BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_app_error_logs_created ON public.app_error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_error_logs_family ON public.app_error_logs(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_error_logs_resolved ON public.app_error_logs(is_resolved, created_at DESC);

ALTER TABLE public.app_error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_error_logs_insert_any" ON public.app_error_logs;
CREATE POLICY "app_error_logs_insert_any" ON public.app_error_logs
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "app_error_logs_select_admin_or_family" ON public.app_error_logs;
CREATE POLICY "app_error_logs_select_admin_or_family" ON public.app_error_logs
  FOR SELECT USING (
    public.is_admin()
    OR family_id = public.get_my_family_id()
    OR user_id = auth.uid()
  );

DROP POLICY IF EXISTS "app_error_logs_update_admin_or_family" ON public.app_error_logs;
CREATE POLICY "app_error_logs_update_admin_or_family" ON public.app_error_logs
  FOR UPDATE USING (
    public.is_admin()
    OR family_id = public.get_my_family_id()
  );

DROP POLICY IF EXISTS "app_error_logs_delete_admin_or_family" ON public.app_error_logs;
CREATE POLICY "app_error_logs_delete_admin_or_family" ON public.app_error_logs
  FOR DELETE USING (
    public.is_admin()
    OR family_id = public.get_my_family_id()
  );

-- ==========================================
-- 24. 가족 포인트 원장 / 입출금 거래 내역 테이블 (point_transactions)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.point_transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  family_id UUID REFERENCES public.families(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name TEXT,
  tx_type TEXT DEFAULT 'earn' NOT NULL, -- 'earn' | 'spend' | 'refund' | 'admin'
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  title TEXT NOT NULL,
  category TEXT DEFAULT 'etc' NOT NULL, -- 'quest' | 'smalltalk' | 'petmong' | 'photobook' | 'feedback' | 'admin' | 'etc'
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_point_transactions_family_created ON public.point_transactions(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_point_transactions_type_created ON public.point_transactions(tx_type, created_at DESC);

ALTER TABLE public.point_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "point_transactions_family_or_admin" ON public.point_transactions;
DROP POLICY IF EXISTS "point_transactions_select_policy" ON public.point_transactions;
DROP POLICY IF EXISTS "point_transactions_insert_policy" ON public.point_transactions;
DROP POLICY IF EXISTS "point_transactions_admin_modify" ON public.point_transactions;
DROP POLICY IF EXISTS "point_transactions_admin_delete" ON public.point_transactions;

-- 포인트 원장 위변조 방지: 일반 가족 구성원은 조회·추가만 허용, 수정·삭제는 관리자 전용
CREATE POLICY "point_transactions_select_policy" ON public.point_transactions
  FOR SELECT USING (family_id = public.get_my_family_id() OR public.is_admin());

CREATE POLICY "point_transactions_insert_policy" ON public.point_transactions
  FOR INSERT WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

CREATE POLICY "point_transactions_admin_modify" ON public.point_transactions
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "point_transactions_admin_delete" ON public.point_transactions
  FOR DELETE USING (public.is_admin());

DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.point_transactions; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- ==========================================
-- 25. 고객 피드백 및 1:1 개선 의견 테이블 (user_feedbacks)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.user_feedbacks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  family_id UUID REFERENCES public.families(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name TEXT,
  category_chip TEXT,
  content TEXT NOT NULL,
  reward_claimed BOOLEAN DEFAULT false NOT NULL,
  points_awarded INTEGER DEFAULT 0 NOT NULL,
  platform TEXT,
  admin_memo TEXT,
  is_resolved BOOLEAN DEFAULT false NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_feedbacks_created ON public.user_feedbacks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_feedbacks_family ON public.user_feedbacks(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_feedbacks_resolved ON public.user_feedbacks(is_resolved, created_at DESC);

ALTER TABLE public.user_feedbacks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_feedbacks_insert_policy" ON public.user_feedbacks;
CREATE POLICY "user_feedbacks_insert_policy" ON public.user_feedbacks
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL OR public.is_admin());

DROP POLICY IF EXISTS "user_feedbacks_select_policy" ON public.user_feedbacks;
CREATE POLICY "user_feedbacks_select_policy" ON public.user_feedbacks
  FOR SELECT USING (
    public.is_admin()
    OR family_id = public.get_my_family_id()
    OR user_id = auth.uid()
  );

DROP POLICY IF EXISTS "user_feedbacks_admin_modify" ON public.user_feedbacks;
CREATE POLICY "user_feedbacks_admin_modify" ON public.user_feedbacks
  FOR UPDATE USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "user_feedbacks_admin_delete" ON public.user_feedbacks;
CREATE POLICY "user_feedbacks_admin_delete" ON public.user_feedbacks
  FOR DELETE USING (public.is_admin());

-- ==========================================
-- 26. Gemini AI 호출량·비용 감사 로그 테이블 (ai_usage_logs)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  family_id UUID REFERENCES public.families(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  user_name TEXT,
  feature_type TEXT DEFAULT 'general' NOT NULL, -- 'text_generation' | 'vision_analysis' | 'image_generation' | 'petmong_mascot' | 'photobook_essay'
  model TEXT NOT NULL,
  status TEXT DEFAULT 'success' NOT NULL,       -- 'success' | 'fallback' | 'error' | 'rate_limited'
  latency_ms INTEGER DEFAULT 0,
  error_message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created ON public.ai_usage_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_family_created ON public.ai_usage_logs(family_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_model_status ON public.ai_usage_logs(model, status, created_at DESC);

ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_usage_logs_insert_any" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_logs_insert_any" ON public.ai_usage_logs
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "ai_usage_logs_select_admin_or_family" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_logs_select_admin_or_family" ON public.ai_usage_logs
  FOR SELECT USING (
    public.is_admin()
    OR family_id = public.get_my_family_id()
  );

DROP POLICY IF EXISTS "ai_usage_logs_admin_delete" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_logs_admin_delete" ON public.ai_usage_logs
  FOR DELETE USING (public.is_admin());

-- ==========================================
-- 27. 원격 공지사항 · 긴급 점검 · 강제 업데이트 · AI 한도 제어 테이블 (app_system_config)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.app_system_config (
  id TEXT PRIMARY KEY DEFAULT 'global',
  maintenance_mode BOOLEAN DEFAULT false NOT NULL,
  maintenance_message TEXT DEFAULT '현재 서비스 안정화를 위한 시스템 점검 중입니다. 잠시 후 다시 이용해 주세요.' NOT NULL,
  min_required_version TEXT DEFAULT '1.0.0' NOT NULL,
  notice_banner_enabled BOOLEAN DEFAULT false NOT NULL,
  notice_banner_text TEXT DEFAULT '' NOT NULL,
  ai_generation_enabled BOOLEAN DEFAULT true NOT NULL,
  daily_ai_image_limit INTEGER DEFAULT 15 NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

INSERT INTO public.app_system_config (
  id,
  maintenance_mode,
  maintenance_message,
  min_required_version,
  notice_banner_enabled,
  notice_banner_text,
  ai_generation_enabled,
  daily_ai_image_limit
)
VALUES (
  'global',
  false,
  '현재 서비스 안정화를 위한 시스템 점검 중입니다. 잠시 후 다시 이용해 주세요.',
  '1.0.0',
  false,
  '',
  true,
  15
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.app_system_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_system_config_select_all" ON public.app_system_config;
CREATE POLICY "app_system_config_select_all" ON public.app_system_config
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "app_system_config_admin_write" ON public.app_system_config;
CREATE POLICY "app_system_config_admin_write" ON public.app_system_config
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ==========================================
-- 28. 활성 유저 지표(DAU/MAU) 및 접속 환경 추적 컬럼 (profiles 확장)
-- ==========================================
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now());
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS platform TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS app_version TEXT DEFAULT '1.0.0';

CREATE INDEX IF NOT EXISTS idx_profiles_last_active_at ON public.profiles(last_active_at DESC);

-- ==========================================
-- 29. 포토북 실물 주문 CS · 발송 · 취소/환불 관리 컬럼 및 RPC (photobook_orders 확장)
-- ==========================================
ALTER TABLE public.photobook_orders ADD COLUMN IF NOT EXISTS admin_memo TEXT;
ALTER TABLE public.photobook_orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT;
ALTER TABLE public.photobook_orders ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.photobook_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.photobook_orders ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.photobook_orders ADD COLUMN IF NOT EXISTS refunded_points INTEGER DEFAULT 0 NOT NULL;

CREATE INDEX IF NOT EXISTS idx_photobook_orders_status ON public.photobook_orders(status, created_at DESC);

-- 관리자 전용: 포토북 주문 취소 및 차감 포인트 자동 환급 RPC
CREATE OR REPLACE FUNCTION public.admin_cancel_photobook_order(
  target_order_id UUID,
  reason TEXT DEFAULT '관리자 주문 취소'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_new_balance INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  SELECT * INTO v_order
  FROM public.photobook_orders
  WHERE id = target_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '주문 내역을 찾을 수 없습니다.';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN;
  END IF;

  -- 차감되었던 포인트가 있고 아직 환불되지 않았다면 가족 포인트 원복 및 원장 기록
  IF COALESCE(v_order.points_deducted, 0) > 0 AND COALESCE(v_order.refunded_points, 0) = 0 AND v_order.family_id IS NOT NULL THEN
    UPDATE public.family_points
    SET points = points + v_order.points_deducted,
        updated_at = timezone('utc'::text, now())
    WHERE family_id = v_order.family_id
    RETURNING points INTO v_new_balance;

    INSERT INTO public.point_transactions (
      family_id,
      user_id,
      user_name,
      tx_type,
      amount,
      balance_after,
      title,
      category
    ) VALUES (
      v_order.family_id,
      v_order.profile_id,
      '관리자 환불',
      'refund',
      v_order.points_deducted,
      COALESCE(v_new_balance, v_order.points_deducted),
      '포토북 주문 취소 포인트 환급 (' || v_order.order_number || ')',
      'photobook'
    );
  END IF;

  UPDATE public.photobook_orders
  SET status = 'cancelled',
      cancel_reason = reason,
      cancelled_at = timezone('utc'::text, now()),
      refunded_points = COALESCE(v_order.points_deducted, 0),
      updated_at = timezone('utc'::text, now())
  WHERE id = target_order_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_cancel_photobook_order(UUID, TEXT) TO authenticated;

-- 30. 가족 애칭(families.nickname) 및 커스텀 채팅방·상단 고정 공지 영구 저장(public.chat_rooms)
ALTER TABLE public.families
  ADD COLUMN IF NOT EXISTS nickname TEXT;

CREATE TABLE IF NOT EXISTS public.chat_rooms (
  id TEXT NOT NULL,
  family_id UUID REFERENCES public.families(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL DEFAULT '가족 대화방',
  member_ids JSONB DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  pinned_notice JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
  PRIMARY KEY (family_id, id)
);

CREATE INDEX IF NOT EXISTS idx_chat_rooms_family ON public.chat_rooms (family_id, updated_at DESC);
ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Family members can manage own chat rooms" ON public.chat_rooms;
CREATE POLICY "Family members can manage own chat rooms" ON public.chat_rooms
  FOR ALL USING (family_id = public.get_my_family_id())
  WITH CHECK (family_id = public.get_my_family_id());

DO $$
BEGIN
  BEGIN alter publication supabase_realtime add table public.chat_rooms; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- ==========================================
-- 31. 패밀리 미니게임 주간 랭킹 보드 테이블 (minigame_scores)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.minigame_scores (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  family_id UUID REFERENCES public.families(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  user_name TEXT NOT NULL,
  user_avatar TEXT,
  game_type TEXT NOT NULL, -- 'bubble_merge' | 'fruit_slice'
  score INTEGER NOT NULL DEFAULT 0,
  week_key TEXT NOT NULL,  -- ISO 주간 키 (예: '2026-W51')
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_minigame_scores_family_week_game
  ON public.minigame_scores (family_id, week_key, game_type, score DESC);

ALTER TABLE public.minigame_scores ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "minigame_scores_select_family" ON public.minigame_scores;
CREATE POLICY "minigame_scores_select_family" ON public.minigame_scores
  FOR SELECT USING (family_id = public.get_my_family_id() OR public.is_admin());

DROP POLICY IF EXISTS "minigame_scores_insert_self" ON public.minigame_scores;
CREATE POLICY "minigame_scores_insert_self" ON public.minigame_scores
  FOR INSERT WITH CHECK (
    (family_id = public.get_my_family_id() AND user_id = auth.uid())
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "minigame_scores_admin_delete" ON public.minigame_scores;
CREATE POLICY "minigame_scores_admin_delete" ON public.minigame_scores
  FOR DELETE USING (public.is_admin());

-- =================================================================================
-- 32. 전 테이블 RLS 보안 최종 감사 및 정책 보강 (Final Launch RLS Hardening)
-- =================================================================================

-- 32-1. 전체 20개 public 테이블 RLS 강제 활성화 (멱등 보장)
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.small_talk_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.small_talk_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopping_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petmong_characters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petmong_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petmong_whispers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photobook_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_photobooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_error_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.point_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_system_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.minigame_scores ENABLE ROW LEVEL SECURITY;

-- 32-2. 신규 가족 생성 직후(profiles 생성 전) INSERT ... RETURNING * 42501 오류 방지 + created_by 사칭 차단
ALTER TABLE public.families
  ADD COLUMN IF NOT EXISTS created_by UUID DEFAULT auth.uid();

DROP POLICY IF EXISTS "families_select_policy" ON public.families;
CREATE POLICY "families_select_policy" ON public.families
  FOR SELECT USING (
    id = public.get_my_family_id()
    OR created_by = auth.uid()
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "families_insert_policy" ON public.families;
CREATE POLICY "families_insert_policy" ON public.families
  FOR INSERT WITH CHECK (
    (auth.uid() IS NOT NULL AND (created_by IS NULL OR created_by = auth.uid()))
    OR public.is_admin()
  );

-- 32-3. petmong_whispers(비밀 귓속말) 발신자·수신자 당사자 격리 강화 + Realtime 복제 등록
DROP POLICY IF EXISTS "petmong_whispers_family_isolation" ON public.petmong_whispers;
DROP POLICY IF EXISTS "petmong_whispers_select_participants" ON public.petmong_whispers;
DROP POLICY IF EXISTS "petmong_whispers_insert_sender" ON public.petmong_whispers;
DROP POLICY IF EXISTS "petmong_whispers_update_recipient" ON public.petmong_whispers;
DROP POLICY IF EXISTS "petmong_whispers_delete_participants" ON public.petmong_whispers;

CREATE POLICY "petmong_whispers_select_participants" ON public.petmong_whispers
  FOR SELECT USING (
    (family_id = public.get_my_family_id() AND (from_user_id = auth.uid() OR to_user_id = auth.uid()))
    OR public.is_admin()
  );

CREATE POLICY "petmong_whispers_insert_sender" ON public.petmong_whispers
  FOR INSERT WITH CHECK (
    (
      family_id = public.get_my_family_id()
      AND from_user_id = auth.uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = to_user_id
          AND p.family_id = public.get_my_family_id()
      )
    )
    OR public.is_admin()
  );

CREATE POLICY "petmong_whispers_update_recipient" ON public.petmong_whispers
  FOR UPDATE
  USING (
    (family_id = public.get_my_family_id() AND to_user_id = auth.uid())
    OR public.is_admin()
  )
  WITH CHECK (
    (family_id = public.get_my_family_id() AND to_user_id = auth.uid())
    OR public.is_admin()
  );

CREATE POLICY "petmong_whispers_delete_participants" ON public.petmong_whispers
  FOR DELETE USING (
    (family_id = public.get_my_family_id() AND (from_user_id = auth.uid() OR to_user_id = auth.uid()))
    OR public.is_admin()
  );

DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.petmong_whispers; EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN ALTER TABLE public.petmong_whispers REPLICA IDENTITY FULL; EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;

-- 32-4. petmong_activities / family_photobooks 가족 단위 격리 재확정
DROP POLICY IF EXISTS "petmong_activities_family_isolation" ON public.petmong_activities;
CREATE POLICY "petmong_activities_family_isolation" ON public.petmong_activities
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

DROP POLICY IF EXISTS "Allow all access to family_photobooks" ON public.family_photobooks;
DROP POLICY IF EXISTS "family_photobooks_family_isolation" ON public.family_photobooks;
CREATE POLICY "family_photobooks_family_isolation" ON public.family_photobooks
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- 32-5. chat_rooms 관리자 예외 일관성 보강
DROP POLICY IF EXISTS "Family members can manage own chat rooms" ON public.chat_rooms;
CREATE POLICY "Family members can manage own chat rooms" ON public.chat_rooms
  FOR ALL
  USING (family_id = public.get_my_family_id() OR public.is_admin())
  WITH CHECK (family_id = public.get_my_family_id() OR public.is_admin());

-- 32-6. 로그·피드백 테이블 타 가족/타 유저 사칭 INSERT 차단 (로그인 전 익명 에러 로깅은 family_id/user_id NULL로 허용)
DROP POLICY IF EXISTS "user_feedbacks_insert_policy" ON public.user_feedbacks;
CREATE POLICY "user_feedbacks_insert_policy" ON public.user_feedbacks
  FOR INSERT WITH CHECK (
    (
      auth.uid() IS NOT NULL
      AND (family_id IS NULL OR family_id = public.get_my_family_id())
      AND (user_id IS NULL OR user_id = auth.uid())
    )
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "ai_usage_logs_insert_any" ON public.ai_usage_logs;
CREATE POLICY "ai_usage_logs_insert_any" ON public.ai_usage_logs
  FOR INSERT WITH CHECK (
    (
      (family_id IS NULL OR family_id = public.get_my_family_id())
      AND (user_id IS NULL OR user_id = auth.uid())
    )
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "app_error_logs_insert_any" ON public.app_error_logs;
CREATE POLICY "app_error_logs_insert_any" ON public.app_error_logs
  FOR INSERT WITH CHECK (
    (
      (family_id IS NULL OR family_id = public.get_my_family_id())
      AND (user_id IS NULL OR user_id = auth.uid())
    )
    OR public.is_admin()
  );

-- =================================================================================
-- 33. 포인트·경험치·포토북 주문 원자적 트랜잭션 RPC (Race Condition 원천 차단)
-- =================================================================================

-- 33-1. 가족 포인트 원자적 증감 + point_transactions 원장 동시 기록 RPC
CREATE OR REPLACE FUNCTION public.adjust_family_points(
  p_family_id UUID,
  p_delta INTEGER,
  p_title TEXT,
  p_category TEXT DEFAULT 'etc',
  p_tx_type TEXT DEFAULT NULL,
  p_user_name TEXT DEFAULT NULL,
  p_allow_negative BOOLEAN DEFAULT false
)
RETURNS TABLE (
  new_balance INTEGER,
  applied_delta INTEGER,
  tx_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_balance INTEGER;
  v_new_balance INTEGER;
  v_applied_delta INTEGER;
  v_tx_type TEXT;
  v_actor_name TEXT;
  v_tx_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: 로그인이 필요합니다.';
  END IF;

  IF p_family_id IS NULL OR NOT (p_family_id = public.get_my_family_id() OR public.is_admin()) THEN
    RAISE EXCEPTION 'FORBIDDEN_FAMILY: 소속 가족 포인트만 변경할 수 있습니다.';
  END IF;

  -- 행이 누락된 구형 가족 데이터 자동 보정 후 행 잠금(FOR UPDATE) 획득
  INSERT INTO public.family_points (family_id, points)
  VALUES (p_family_id, 0)
  ON CONFLICT (family_id) DO NOTHING;

  SELECT points INTO v_current_balance
  FROM public.family_points
  WHERE family_id = p_family_id
  FOR UPDATE;

  v_current_balance := COALESCE(v_current_balance, 0);

  IF COALESCE(p_delta, 0) = 0 THEN
    RETURN QUERY SELECT v_current_balance, 0, NULL::UUID;
    RETURN;
  END IF;

  IF p_delta < 0 AND NOT COALESCE(p_allow_negative, false) AND v_current_balance < ABS(p_delta) THEN
    RAISE EXCEPTION 'INSUFFICIENT_POINTS: 보유 포인트가 부족합니다. (현재: %P, 필요: %P)', v_current_balance, ABS(p_delta);
  END IF;

  v_new_balance := GREATEST(0, v_current_balance + p_delta);
  v_applied_delta := v_new_balance - v_current_balance;

  UPDATE public.family_points
  SET points = v_new_balance,
      updated_at = timezone('utc'::text, now())
  WHERE family_id = p_family_id;

  IF v_applied_delta = 0 THEN
    RETURN QUERY SELECT v_new_balance, 0, NULL::UUID;
    RETURN;
  END IF;

  v_tx_type := lower(COALESCE(NULLIF(trim(p_tx_type), ''), CASE WHEN v_applied_delta >= 0 THEN 'earn' ELSE 'spend' END));
  IF v_tx_type NOT IN ('earn', 'spend', 'refund', 'admin') THEN
    v_tx_type := CASE WHEN v_applied_delta >= 0 THEN 'earn' ELSE 'spend' END;
  ELSIF v_tx_type = 'admin' AND NOT public.is_admin() THEN
    v_tx_type := CASE WHEN v_applied_delta >= 0 THEN 'earn' ELSE 'spend' END;
  END IF;

  SELECT COALESCE(NULLIF(trim(p_user_name), ''), pr.name, '가족')
  INTO v_actor_name
  FROM public.profiles pr
  WHERE pr.id = auth.uid()
  LIMIT 1;
  v_actor_name := COALESCE(v_actor_name, NULLIF(trim(p_user_name), ''), '가족');

  INSERT INTO public.point_transactions (
    family_id,
    user_id,
    user_name,
    tx_type,
    amount,
    balance_after,
    title,
    category
  )
  VALUES (
    p_family_id,
    auth.uid(),
    v_actor_name,
    v_tx_type,
    ABS(v_applied_delta),
    v_new_balance,
    COALESCE(NULLIF(trim(p_title), ''), CASE WHEN v_applied_delta >= 0 THEN '포인트 적립' ELSE '포인트 사용' END),
    COALESCE(NULLIF(trim(p_category), ''), 'etc')
  )
  RETURNING id INTO v_tx_id;

  RETURN QUERY SELECT v_new_balance, v_applied_delta, v_tx_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.adjust_family_points(UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;

-- 33-2. 포토북 실물 주문 원자적 트랜잭션 RPC (중복 발주 방지 + 포인트 차감 + 원장 기록 + 주문 생성 + 권차 잠금)
CREATE OR REPLACE FUNCTION public.create_photobook_order_atomic(
  p_family_id UUID,
  p_profile_id UUID,
  p_volume_id TEXT,
  p_order_number TEXT,
  p_book_title TEXT,
  p_cover_type TEXT,
  p_page_count INTEGER,
  p_recipient_name TEXT,
  p_recipient_phone TEXT,
  p_postal_code TEXT,
  p_shipping_address TEXT,
  p_shipping_memo TEXT,
  p_points_to_deduct INTEGER,
  p_book_snapshot JSONB,
  p_status TEXT DEFAULT 'pending',
  p_point_reason TEXT DEFAULT '실물 포토북 포인트 차감 주문',
  p_user_name TEXT DEFAULT NULL
)
RETURNS TABLE (
  order_id UUID,
  order_number TEXT,
  new_balance INTEGER,
  points_deducted INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_volume_id TEXT := COALESCE(NULLIF(trim(p_volume_id), ''), 'vol-1');
  v_is_locked BOOLEAN := false;
  v_current_balance INTEGER := 0;
  v_deduct INTEGER := GREATEST(0, COALESCE(p_points_to_deduct, 0));
  v_new_balance INTEGER := 0;
  v_actor_id UUID;
  v_actor_name TEXT;
  v_safe_status TEXT;
  v_order_id UUID;
  v_order_number TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: 로그인이 필요합니다.';
  END IF;

  IF p_family_id IS NULL OR NOT (p_family_id = public.get_my_family_id() OR public.is_admin()) THEN
    RAISE EXCEPTION 'FORBIDDEN_FAMILY: 소속 가족의 포토북만 주문할 수 있습니다.';
  END IF;

  -- 본인 외 타 유저 profile_id / 임의 주문 상태(shipped 등) 사칭 차단
  v_actor_id := CASE WHEN public.is_admin() THEN COALESCE(p_profile_id, auth.uid()) ELSE auth.uid() END;
  v_safe_status := COALESCE(NULLIF(trim(p_status), ''), 'pending');
  IF NOT public.is_admin() AND v_safe_status NOT IN ('pending', 'pending_payment') THEN
    v_safe_status := 'pending';
  END IF;

  -- 1) 동일 권차 동시 중복 주문 차단: 신규 권차 행이 없어도 선행 INSERT 후 행 잠금(FOR UPDATE) 보장
  INSERT INTO public.family_photobooks (
    family_id,
    volume_id,
    title,
    is_locked,
    updated_at
  )
  VALUES (
    p_family_id,
    v_volume_id,
    COALESCE(NULLIF(trim(p_book_title), ''), '우리 가족 이야기'),
    false,
    timezone('utc'::text, now())
  )
  ON CONFLICT (family_id, volume_id) DO NOTHING;

  SELECT is_locked INTO v_is_locked
  FROM public.family_photobooks
  WHERE family_id = p_family_id AND volume_id = v_volume_id
  FOR UPDATE;

  IF COALESCE(v_is_locked, false) OR EXISTS (
    SELECT 1
    FROM public.photobook_orders
    WHERE family_id = p_family_id
      AND volume_id = v_volume_id
      AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'VOLUME_ALREADY_ORDERED: 이미 발간 주문이 접수된 권차입니다.';
  END IF;

  -- 2) 가족 포인트 행 잠금(FOR UPDATE) 및 잔액 검증/차감
  INSERT INTO public.family_points (family_id, points)
  VALUES (p_family_id, 0)
  ON CONFLICT (family_id) DO NOTHING;

  SELECT points INTO v_current_balance
  FROM public.family_points
  WHERE family_id = p_family_id
  FOR UPDATE;

  v_current_balance := COALESCE(v_current_balance, 0);

  IF v_deduct > 0 THEN
    IF v_current_balance < v_deduct THEN
      RAISE EXCEPTION 'INSUFFICIENT_POINTS: 보유 포인트가 부족합니다. (현재: %P, 요청: %P)', v_current_balance, v_deduct;
    END IF;
    v_new_balance := v_current_balance - v_deduct;

    UPDATE public.family_points
    SET points = v_new_balance,
        updated_at = timezone('utc'::text, now())
    WHERE family_id = p_family_id;
  ELSE
    v_new_balance := v_current_balance;
  END IF;

  SELECT COALESCE(NULLIF(trim(p_user_name), ''), pr.name, '가족')
  INTO v_actor_name
  FROM public.profiles pr
  WHERE pr.id = v_actor_id
  LIMIT 1;
  v_actor_name := COALESCE(v_actor_name, NULLIF(trim(p_user_name), ''), '가족');

  -- 3) 포인트 차감 원장 기록
  IF v_deduct > 0 THEN
    INSERT INTO public.point_transactions (
      family_id,
      user_id,
      user_name,
      tx_type,
      amount,
      balance_after,
      title,
      category
    )
    VALUES (
      p_family_id,
      v_actor_id,
      v_actor_name,
      'spend',
      v_deduct,
      v_new_balance,
      COALESCE(NULLIF(trim(p_point_reason), ''), '실물 포토북 포인트 차감 주문'),
      'photobook'
    );
  END IF;

  -- 4) 실물 주문 레코드 생성
  INSERT INTO public.photobook_orders (
    family_id,
    profile_id,
    volume_id,
    order_number,
    book_title,
    cover_type,
    page_count,
    recipient_name,
    recipient_phone,
    postal_code,
    shipping_address,
    shipping_memo,
    points_deducted,
    book_snapshot,
    status
  )
  VALUES (
    p_family_id,
    v_actor_id,
    v_volume_id,
    p_order_number,
    COALESCE(NULLIF(trim(p_book_title), ''), '우리 가족 이야기'),
    COALESCE(NULLIF(trim(p_cover_type), ''), '양장본'),
    COALESCE(p_page_count, 16),
    p_recipient_name,
    p_recipient_phone,
    p_postal_code,
    p_shipping_address,
    p_shipping_memo,
    v_deduct,
    p_book_snapshot,
    v_safe_status
  )
  RETURNING id, photobook_orders.order_number INTO v_order_id, v_order_number;

  -- 5) 해당 권차 발간 완료 잠금(is_locked = true) 원자적 확정
  UPDATE public.family_photobooks
  SET is_locked = true,
      updated_by = v_actor_name,
      updated_at = timezone('utc'::text, now())
  WHERE family_id = p_family_id AND volume_id = v_volume_id;

  RETURN QUERY SELECT v_order_id, v_order_number, v_new_balance, v_deduct;
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_photobook_order_atomic(
  UUID, UUID, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, JSONB, TEXT, TEXT, TEXT
) TO authenticated;

-- 33-3. 반려몽 경험치·레벨업 원자적 트랜잭션 RPC (동시 미니게임/귓속말 EXP 덮어쓰기 방지)
CREATE OR REPLACE FUNCTION public.award_petmong_exp_atomic(
  p_character_id UUID,
  p_exp_gain INTEGER,
  p_reason TEXT DEFAULT NULL
)
RETURNS TABLE (
  new_level INTEGER,
  new_exp INTEGER,
  old_level INTEGER,
  leveled_up BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_char RECORD;
  v_level INTEGER;
  v_exp INTEGER;
  v_old_level INTEGER;
  v_req_exp INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: 로그인이 필요합니다.';
  END IF;

  IF COALESCE(p_exp_gain, 0) <= 0 THEN
    RAISE EXCEPTION 'INVALID_EXP_GAIN: 경험치 증가량은 양수여야 합니다.';
  END IF;

  SELECT id, family_id, level, exp
  INTO v_char
  FROM public.petmong_characters
  WHERE id = p_character_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CHARACTER_NOT_FOUND: 반려몽 캐릭터를 찾을 수 없습니다.';
  END IF;

  IF NOT (v_char.family_id = public.get_my_family_id() OR public.is_admin()) THEN
    RAISE EXCEPTION 'FORBIDDEN_FAMILY: 소속 가족의 반려몽만 성장시킬 수 있습니다.';
  END IF;

  v_old_level := GREATEST(1, COALESCE(v_char.level, 1));
  v_level := v_old_level;
  v_exp := GREATEST(0, COALESCE(v_char.exp, 0)) + p_exp_gain;

  -- lib/petmongEvolution.ts getRequiredExpForLevel 동일 공식 적용
  LOOP
    IF v_level < 5 THEN
      v_req_exp := 350 + (v_level - 1) * 100;
    ELSIF v_level < 10 THEN
      v_req_exp := 800 + (v_level - 5) * 100;
    ELSIF v_level < 20 THEN
      v_req_exp := 610 + (v_level - 10) * 20;
    ELSE
      v_req_exp := 1000;
    END IF;

    EXIT WHEN v_exp < v_req_exp;
    v_exp := v_exp - v_req_exp;
    v_level := v_level + 1;
  END LOOP;

  UPDATE public.petmong_characters
  SET exp = v_exp,
      level = v_level,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_character_id;

  IF p_reason IS NOT NULL AND length(trim(p_reason)) > 0 THEN
    INSERT INTO public.petmong_activities (
      family_id,
      actor_id,
      action_type
    )
    VALUES (
      v_char.family_id,
      p_character_id,
      p_reason
    );
  END IF;

  RETURN QUERY SELECT v_level, v_exp, v_old_level, (v_level > v_old_level);
END;
$$;
GRANT EXECUTE ON FUNCTION public.award_petmong_exp_atomic(UUID, INTEGER, TEXT) TO authenticated;

-- 33-4. 관리자 주문 취소 시 포인트 환급 + 해당 권차 잠금(is_locked) 자동 해제 동기화
CREATE OR REPLACE FUNCTION public.admin_cancel_photobook_order(
  target_order_id UUID,
  reason TEXT DEFAULT '관리자 주문 취소'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_new_balance INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION '관리자 권한이 필요합니다.';
  END IF;

  SELECT * INTO v_order
  FROM public.photobook_orders
  WHERE id = target_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '주문 내역을 찾을 수 없습니다.';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN;
  END IF;

  IF COALESCE(v_order.points_deducted, 0) > 0 AND COALESCE(v_order.refunded_points, 0) = 0 AND v_order.family_id IS NOT NULL THEN
    INSERT INTO public.family_points (family_id, points)
    VALUES (v_order.family_id, 0)
    ON CONFLICT (family_id) DO NOTHING;

    UPDATE public.family_points
    SET points = points + v_order.points_deducted,
        updated_at = timezone('utc'::text, now())
    WHERE family_id = v_order.family_id
    RETURNING points INTO v_new_balance;

    INSERT INTO public.point_transactions (
      family_id,
      user_id,
      user_name,
      tx_type,
      amount,
      balance_after,
      title,
      category
    ) VALUES (
      v_order.family_id,
      v_order.profile_id,
      '관리자 환불',
      'refund',
      v_order.points_deducted,
      COALESCE(v_new_balance, v_order.points_deducted),
      '포토북 주문 취소 포인트 환급 (' || v_order.order_number || ')',
      'photobook'
    );
  END IF;

  UPDATE public.photobook_orders
  SET status = 'cancelled',
      cancel_reason = reason,
      cancelled_at = timezone('utc'::text, now()),
      refunded_points = COALESCE(v_order.points_deducted, 0),
      updated_at = timezone('utc'::text, now())
  WHERE id = target_order_id;

  -- 동일 권차에 다른 유효 주문이 없다면 편집 잠금 해제(재주문 허용)
  IF v_order.family_id IS NOT NULL AND v_order.volume_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.photobook_orders
      WHERE family_id = v_order.family_id
        AND volume_id = v_order.volume_id
        AND id <> target_order_id
        AND status <> 'cancelled'
    ) THEN
      UPDATE public.family_photobooks
      SET is_locked = false,
          updated_at = timezone('utc'::text, now())
      WHERE family_id = v_order.family_id
        AND volume_id = v_order.volume_id;
    END IF;
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION public.admin_cancel_photobook_order(UUID, TEXT) TO authenticated;

-- =================================================================================
-- 34. 가족 피드(messages) RLS 소유자 검증 강화 & 공감/읽음/주간 컬러 챌린지 원자적 RPC
-- =================================================================================

-- 34-1. messages 테이블 RLS 세분화:
-- - SELECT: 소속 가족 메시지 조회 허용 (+ 관리자)
-- - INSERT: 소속 가족 + 본인(profile_id = auth.uid()) 명의로만 작성 허용 (+ 관리자)
-- - UPDATE: 본인 글(profile_id = auth.uid()) 또는 관리자만 수정/전송취소 허용 (타인 글 본문·이미지 변조 차단)
-- - DELETE: 본인 글(profile_id = auth.uid()) 또는 관리자만 삭제 허용
DROP POLICY IF EXISTS "messages_family_isolation" ON public.messages;
DROP POLICY IF EXISTS "messages_select_family" ON public.messages;
DROP POLICY IF EXISTS "messages_insert_self" ON public.messages;
DROP POLICY IF EXISTS "messages_update_owner" ON public.messages;
DROP POLICY IF EXISTS "messages_delete_owner" ON public.messages;

CREATE POLICY "messages_select_family" ON public.messages
  FOR SELECT USING (
    family_id = public.get_my_family_id()
    OR public.is_admin()
  );

CREATE POLICY "messages_insert_self" ON public.messages
  FOR INSERT WITH CHECK (
    (family_id = public.get_my_family_id() AND profile_id = auth.uid())
    OR public.is_admin()
  );

CREATE POLICY "messages_update_owner" ON public.messages
  FOR UPDATE
  USING (
    (family_id = public.get_my_family_id() AND profile_id = auth.uid())
    OR public.is_admin()
  )
  WITH CHECK (
    (family_id = public.get_my_family_id() AND profile_id = auth.uid())
    OR public.is_admin()
  );

CREATE POLICY "messages_delete_owner" ON public.messages
  FOR DELETE USING (
    (family_id = public.get_my_family_id() AND profile_id = auth.uid())
    OR public.is_admin()
  );

-- 34-2. 타인 게시글 본문/이미지를 건드리지 않고 하트 공감 리액션([[REACT:{...}]])만 안전하게 토글하는 RPC
CREATE OR REPLACE FUNCTION public.toggle_message_reaction(
  p_message_id UUID,
  p_emoji TEXT DEFAULT '❤️',
  p_actor_name TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_msg RECORD;
  v_emoji TEXT := COALESCE(NULLIF(trim(p_emoji), ''), '❤️');
  v_actor_name TEXT;
  v_raw TEXT;
  v_base TEXT;
  v_react_match TEXT[];
  v_reactions JSONB := '{}'::jsonb;
  v_current_arr JSONB := '[]'::jsonb;
  v_next_arr JSONB := '[]'::jsonb;
  v_exists BOOLEAN := false;
  v_has_any BOOLEAN := false;
  v_next_text TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: 로그인이 필요합니다.';
  END IF;

  IF p_message_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_MESSAGE_ID: 메시지 ID가 필요합니다.';
  END IF;

  SELECT * INTO v_msg
  FROM public.messages
  WHERE id = p_message_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MESSAGE_NOT_FOUND: 메시지를 찾을 수 없습니다.';
  END IF;

  IF NOT (v_msg.family_id = public.get_my_family_id() OR public.is_admin()) THEN
    RAISE EXCEPTION 'FORBIDDEN_FAMILY: 소속 가족 게시글에만 공감할 수 있습니다.';
  END IF;

  v_raw := COALESCE(v_msg.text, '');
  IF trim(v_raw) = '[삭제된 메시지입니다]' THEN
    RAISE EXCEPTION 'MESSAGE_DELETED: 삭제된 게시글에는 공감할 수 없습니다.';
  END IF;

  SELECT COALESCE(NULLIF(trim(pr.name), ''), NULLIF(trim(p_actor_name), ''), '가족')
  INTO v_actor_name
  FROM public.profiles pr
  WHERE pr.id = v_uid
  LIMIT 1;
  v_actor_name := COALESCE(v_actor_name, NULLIF(trim(p_actor_name), ''), '가족');

  -- 기존 말미 [[REACT:{...}]] 블록만 분리 (본문 text와 image_url은 절대 변경하지 않음)
  v_react_match := regexp_match(v_raw, E'\\n?\\[\\[REACT:(\\{[^\\r\\n]*\\})\\]\\]\\s*$');
  IF v_react_match IS NOT NULL THEN
    v_base := regexp_replace(v_raw, E'\\n?\\[\\[REACT:\\{[^\\r\\n]*\\}\\]\\]\\s*$', '');
    BEGIN
      v_reactions := COALESCE(v_react_match[1]::jsonb, '{}'::jsonb);
      IF jsonb_typeof(v_reactions) <> 'object' THEN
        v_reactions := '{}'::jsonb;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_reactions := '{}'::jsonb;
    END;
  ELSE
    v_base := v_raw;
  END IF;

  IF jsonb_typeof(v_reactions -> v_emoji) = 'array' THEN
    v_current_arr := v_reactions -> v_emoji;
  ELSE
    v_current_arr := '[]'::jsonb;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(v_current_arr) AS elem(val)
    WHERE elem.val = v_actor_name
  ) INTO v_exists;

  IF v_exists THEN
    SELECT COALESCE(jsonb_agg(to_jsonb(elem.val)), '[]'::jsonb)
    INTO v_next_arr
    FROM jsonb_array_elements_text(v_current_arr) AS elem(val)
    WHERE elem.val <> v_actor_name;
  ELSE
    v_next_arr := v_current_arr || jsonb_build_array(v_actor_name);
  END IF;

  IF jsonb_array_length(v_next_arr) > 0 THEN
    v_reactions := jsonb_set(v_reactions, ARRAY[v_emoji], v_next_arr, true);
  ELSE
    v_reactions := v_reactions - v_emoji;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_each(v_reactions) AS kv(k, v)
    WHERE jsonb_typeof(kv.v) = 'array' AND jsonb_array_length(kv.v) > 0
  ) INTO v_has_any;

  IF NOT v_has_any THEN
    v_next_text := v_base;
  ELSIF length(v_base) > 0 THEN
    v_next_text := v_base || E'\n[[REACT:' || v_reactions::text || ']]';
  ELSE
    v_next_text := '[[REACT:' || v_reactions::text || ']]';
  END IF;

  UPDATE public.messages
  SET text = v_next_text
  WHERE id = p_message_id;

  RETURN v_next_text;
END;
$$;
GRANT EXECUTE ON FUNCTION public.toggle_message_reaction(UUID, TEXT, TEXT) TO authenticated;

-- 34-3. 타인 메시지의 read_by 배열에만 본인 auth.uid()를 안전하게 추가하는 읽음 처리 RPC
CREATE OR REPLACE FUNCTION public.mark_messages_read(
  p_message_ids UUID[]
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_family_id UUID := public.get_my_family_id();
  v_updated INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: 로그인이 필요합니다.';
  END IF;

  IF p_message_ids IS NULL OR array_length(p_message_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.messages
  SET read_by = array_append(COALESCE(read_by, '{}'::uuid[]), v_uid)
  WHERE id = ANY(p_message_ids)
    AND (family_id = v_family_id OR public.is_admin())
    AND NOT (v_uid = ANY(COALESCE(read_by, '{}'::uuid[])));

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;
GRANT EXECUTE ON FUNCTION public.mark_messages_read(UUID[]) TO authenticated;

-- 34-4. 주간 컬러 챌린지 가족 전원 달성 보너스(+30P) 서버 측 원자적 1회 지급 RPC (다중 기기 동시 중복 지급 원천 차단)
CREATE OR REPLACE FUNCTION public.award_weekly_color_challenge_points(
  p_family_id UUID,
  p_week_key TEXT,
  p_color_name TEXT,
  p_points INTEGER DEFAULT 30,
  p_user_name TEXT DEFAULT NULL
)
RETURNS TABLE (
  new_balance INTEGER,
  applied_delta INTEGER,
  already_awarded BOOLEAN,
  tx_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_week_key TEXT := upper(trim(COALESCE(p_week_key, '')));
  v_color_name TEXT := COALESCE(NULLIF(trim(p_color_name), ''), '컬러');
  v_points INTEGER := LEAST(30, GREATEST(0, COALESCE(p_points, 30)));
  v_current_balance INTEGER;
  v_new_balance INTEGER;
  v_actor_name TEXT;
  v_tx_id UUID;
  v_title TEXT;
  v_exists BOOLEAN := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED: 로그인이 필요합니다.';
  END IF;

  IF p_family_id IS NULL OR NOT (p_family_id = public.get_my_family_id() OR public.is_admin()) THEN
    RAISE EXCEPTION 'FORBIDDEN_FAMILY: 소속 가족 포인트만 적립할 수 있습니다.';
  END IF;

  IF v_week_key = '' OR v_week_key !~ '^[0-9]{4}-W(0[1-9]|[1-4][0-9]|5[0-3])$' OR v_points <= 0 THEN
    RAISE EXCEPTION 'INVALID_WEEK_KEY: 유효한 ISO 주차 키(YYYY-Www)와 포인트가 필요합니다.';
  END IF;

  -- 행이 누락된 구형 가족 데이터 보정 후 family_points 행 잠금(FOR UPDATE)으로 동시성 직렬화
  INSERT INTO public.family_points (family_id, points)
  VALUES (p_family_id, 0)
  ON CONFLICT (family_id) DO NOTHING;

  SELECT points INTO v_current_balance
  FROM public.family_points
  WHERE family_id = p_family_id
  FOR UPDATE;

  v_current_balance := COALESCE(v_current_balance, 0);

  -- 동일 가족 + 동일 ISO 주차 키의 주간 컬러 챌린지 보상 원장 존재 여부 검사
  SELECT EXISTS (
    SELECT 1
    FROM public.point_transactions pt
    WHERE pt.family_id = p_family_id
      AND pt.tx_type = 'earn'
      AND pt.title LIKE '%주간 컬러 챌린지%'
      AND upper(pt.title) LIKE '%' || v_week_key || '%'
  ) INTO v_exists;

  IF v_exists THEN
    RETURN QUERY SELECT v_current_balance, 0, true, NULL::UUID;
    RETURN;
  END IF;

  v_new_balance := v_current_balance + v_points;

  UPDATE public.family_points
  SET points = v_new_balance,
      updated_at = timezone('utc'::text, now())
  WHERE family_id = p_family_id;

  SELECT COALESCE(NULLIF(trim(p_user_name), ''), pr.name, '가족')
  INTO v_actor_name
  FROM public.profiles pr
  WHERE pr.id = auth.uid()
  LIMIT 1;
  v_actor_name := COALESCE(v_actor_name, NULLIF(trim(p_user_name), ''), '가족');

  v_title := '주간 컬러 챌린지 전원 달성 (' || v_week_key || ' · ' || v_color_name || ')';

  INSERT INTO public.point_transactions (
    family_id,
    user_id,
    user_name,
    tx_type,
    amount,
    balance_after,
    title,
    category
  )
  VALUES (
    p_family_id,
    auth.uid(),
    v_actor_name,
    'earn',
    v_points,
    v_new_balance,
    v_title,
    'color_challenge'
  )
  RETURNING id INTO v_tx_id;

  RETURN QUERY SELECT v_new_balance, v_points, false, v_tx_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.award_weekly_color_challenge_points(UUID, TEXT, TEXT, INTEGER, TEXT) TO authenticated;





