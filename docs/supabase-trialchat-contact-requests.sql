-- =====================================================
-- Table: trialchat_contact_requests
-- 用户"Contact trial site"请求：用户同意被该试验的研究团队联系。
-- 由运营团队跟进（status 字段），不会自动转发给站点。
-- 写入方：apps/web/app/api/contact-requests/route.ts（服务端 secret key）
-- =====================================================

CREATE TABLE IF NOT EXISTS trialchat_contact_requests (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- 试验与站点
  trial_id          TEXT        NOT NULL,           -- NCT ID
  trial_title       TEXT,
  site              JSONB,                          -- { facility_name, city, state, zipcode, country }，用户所选站点

  -- 联系人（个人信息，仅运营可见）
  name              TEXT        NOT NULL,
  email             TEXT,
  phone             TEXT,
  preferred_contact TEXT        NOT NULL CHECK (preferred_contact IN ('email', 'phone')),  -- 不提供短信
  relationship      TEXT        CHECK (relationship IN ('self', 'caregiver')),
  age               INTEGER,
  zipcode           TEXT,

  -- 同意记录：提交即视为 opt-in，保存当时展示的文案及版本
  consent_version   TEXT        NOT NULL,
  consent_text      TEXT        NOT NULL,

  -- 来源
  guest_user_id     TEXT,
  is_test           BOOLEAN     NOT NULL DEFAULT FALSE,
  source_thread_id  TEXT,
  source_search_id  TEXT,

  -- 运营跟进
  status            TEXT        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  ops_notes         TEXT,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT trialchat_contact_requests_has_contact CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_trialchat_contact_requests_created_at ON trialchat_contact_requests (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trialchat_contact_requests_trial_id   ON trialchat_contact_requests (trial_id);
CREATE INDEX IF NOT EXISTS idx_trialchat_contact_requests_status     ON trialchat_contact_requests (status);
CREATE INDEX IF NOT EXISTS idx_trialchat_contact_requests_is_test    ON trialchat_contact_requests (is_test);

-- RLS：开启且不建任何 policy —— 含个人信息，anon/publishable key 无法读写；
-- 服务端 secret key 绕过 RLS 写入，运营通过 Supabase 后台查看。
ALTER TABLE trialchat_contact_requests ENABLE ROW LEVEL SECURITY;

-- 触发器：运营更新 status / ops_notes 时自动刷新 updated_at。
-- 函数在本文件内自带定义（项目里没有执行过 supabase-user-profiles.sql，共享的 update_updated_at_column() 不存在）。
CREATE OR REPLACE FUNCTION trialchat_contact_requests_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS update_trialchat_contact_requests_updated_at ON trialchat_contact_requests;
CREATE TRIGGER update_trialchat_contact_requests_updated_at
  BEFORE UPDATE ON trialchat_contact_requests
  FOR EACH ROW
  EXECUTE FUNCTION trialchat_contact_requests_set_updated_at();
