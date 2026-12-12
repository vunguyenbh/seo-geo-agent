-- 1.SQL create table
-- 1. Start extentsion for UUID and vector support
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Site (Setup & Brand)
CREATE TABLE public.sites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL, -- Liên kết với auth.users khi mở rộng đa người dùng
    domain VARCHAR(255) NOT NULL,
    platform VARCHAR(50) NOT NULL CHECK (platform IN ('wordpress', 'shopify', 'custom')),
    cms_credentials JSONB DEFAULT '{}'::jsonb, -- Lưu {username, app_password} hoặc {api_token}
    brand_summary TEXT,
    brand_voice VARCHAR(100) DEFAULT 'expert_trustworthy',
    gsc_config JSONB DEFAULT '{}'::jsonb,
    setup_status VARCHAR(50) DEFAULT 'pending', -- pending | indexing | ready | error
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3.  SITE_KNOWLEDGE_VECTORS:  (RAG) &  Internal Link Data
CREATE TABLE public.site_knowledge_vectors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    site_id UUID REFERENCES public.sites(id) ON DELETE CASCADE,
    source_type VARCHAR(50) NOT NULL CHECK (source_type IN ('existing_url', 'brand_doc')),
    url TEXT, -- Dùng khi source_type = 'existing_url' để chèn Internal Link
    title TEXT,
    content_chunk TEXT NOT NULL,
    embedding VECTOR(1536), -- Tương thích text-embedding-3-small (có thể đổi thành 768 nếu dùng model khác)
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tạo index tìm kiếm vector nhanh (HNSW)
CREATE INDEX ON public.site_knowledge_vectors USING hnsw (embedding vector_cosine_ops);

-- 4. KEYWORDS: 
CREATE TABLE public.keywords (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    site_id UUID REFERENCES public.sites(id) ON DELETE CASCADE,
    keyword VARCHAR(255) NOT NULL,
    suggested_title TEXT NOT NULL,
    intent_tag VARCHAR(50) DEFAULT 'informational', -- informational | commercial | geo_target
    ai_rationale TEXT, -- 1 câu giải thích lý do AI đề xuất từ khóa này
    status VARCHAR(50) DEFAULT 'suggested', -- suggested | queued | processing | completed | rejected
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5.  ARTICLES: 
CREATE TABLE public.articles (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    site_id UUID REFERENCES public.sites(id) ON DELETE CASCADE,
    keyword_id UUID REFERENCES public.keywords(id) ON DELETE SET NULL,
    
    -- Theo dõi tiến độ Realtime cho Frontend
    status VARCHAR(50) DEFAULT 'queued', -- queued | researching | outlining | drafting | verifying | ready_for_review | publishing | published | failed
    progress INTEGER DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
    current_step_label VARCHAR(255) DEFAULT 'Đang khởi tạo...',
    error_message TEXT,

    -- Nội dung & Dữ liệu SEO/GEO
    title TEXT,
    slug VARCHAR(255),
    meta_description TEXT,
    content_html TEXT,
    content_markdown TEXT,
    schema_json_ld JSONB DEFAULT '{}'::jsonb,
    
    -- Kết quả chấm điểm của Agent Verifier
    quality_score INTEGER DEFAULT 0,
    audit_checklist JSONB DEFAULT '{
        "intent_matched": false,
        "geo_optimized": false,
        "internal_links_count": 0,
        "fact_checked": false
    }'::jsonb,

    -- Thông tin xuất bản CMS
    cms_category_id VARCHAR(100),
    cms_post_id VARCHAR(100),
    published_url TEXT,
    published_at TIMESTAMPTZ,
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Bật Supabase Realtime cho bảng keywords và articles để Frontend tự cập nhật thanh tiến trình
ALTER PUBLICATION supabase_realtime ADD TABLE public.keywords;
ALTER PUBLICATION supabase_realtime ADD TABLE public.articles;

-- 7 SQL Auto Internal Link (Find 3 5 post on website)