-- =====================================================
-- Table: ut_recordings
-- User-testing session recordings: DOM events (rrweb) + microphone audio.
-- 每条记录对应一次录制会话(参与者一次完整的测试,可跨多次页面加载);录制数据本身存在
-- 私有 Storage bucket `recordings`,路径为 {id}/{track}/{segment}-{seq}_{startMs}.{ext},
-- segment = 第几次页面加载。本表只存元数据和 manifest。
-- 写入方:apps/web/app/api/recordings/**(服务端 secret key,绕过 RLS)
-- 读取方:/admin/user-testing(需要 ADMIN_PASSWORD)
-- =====================================================

CREATE TABLE IF NOT EXISTS ut_recordings (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- 来自签名邀请链接(admin 生成),不是用户输入
  participant   TEXT        NOT NULL,
  invite_note   TEXT,

  status        TEXT        NOT NULL DEFAULT 'recording'
                CHECK (status IN ('recording', 'complete')),
  duration_ms   INTEGER,
  -- recorder-core 的 SessionManifest:{ sessionId, startedAt, durationMs, tracks[], meta }
  manifest      JSONB,
  -- 已收到的 chunk 数(按轨道),用于发现上传丢失
  received      JSONB       NOT NULL DEFAULT '{}'::jsonb,
  bytes         BIGINT      NOT NULL DEFAULT 0,

  user_agent    TEXT,
  start_url     TEXT
);

-- Step 3 (participant flow): consent record. Safe to re-run.
ALTER TABLE ut_recordings ADD COLUMN IF NOT EXISTS consent_version TEXT;
ALTER TABLE ut_recordings ADD COLUMN IF NOT EXISTS consented_at    TIMESTAMPTZ;
-- Optional label the participant types on the consent page (one invite link can serve many people).
ALTER TABLE ut_recordings ADD COLUMN IF NOT EXISTS participant_label TEXT;

-- =====================================================
-- Table: ut_invites
-- 每次在 /admin/user-testing 生成的邀请链接。链接本身(签名 token)不存:
-- token 由这里的字段确定性地签出,需要时可重新生成同一条链接。
-- revoked_at 不为空时,该链接不能再开始新会话。
-- =====================================================
CREATE TABLE IF NOT EXISTS ut_invites (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  participant TEXT        NOT NULL,
  note        TEXT,
  start_path  TEXT        NOT NULL DEFAULT '/',
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ut_invites_created_at_idx ON ut_invites (created_at DESC);
ALTER TABLE ut_invites ENABLE ROW LEVEL SECURITY;

-- 录制来自哪条邀请链接(旧链接生成的录制为 NULL)
ALTER TABLE ut_recordings ADD COLUMN IF NOT EXISTS invite_id UUID REFERENCES ut_invites(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS ut_recordings_invite_id_idx ON ut_recordings (invite_id);

CREATE INDEX IF NOT EXISTS ut_recordings_created_at_idx ON ut_recordings (created_at DESC);

-- 只允许服务端(secret key)访问:开启 RLS 且不建任何 policy,anon/authenticated 都无权限。
ALTER TABLE ut_recordings ENABLE ROW LEVEL SECURITY;

-- 原子地累加已收到的 chunk 计数和字节数(避免并发上传时读-改-写丢失)
CREATE OR REPLACE FUNCTION ut_recordings_add_chunk(p_id UUID, p_track TEXT, p_bytes BIGINT)
RETURNS VOID
LANGUAGE sql
AS $$
  UPDATE ut_recordings
  SET received   = jsonb_set(received, ARRAY[p_track], to_jsonb(COALESCE((received ->> p_track)::INT, 0) + 1)),
      bytes      = bytes + p_bytes,
      updated_at = NOW()
  WHERE id = p_id;
$$;

-- 私有 bucket(若已通过 API 创建则跳过)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('recordings', 'recordings', FALSE, 5242880)
ON CONFLICT (id) DO NOTHING;
