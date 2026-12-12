-- Cập nhật bảng keywords để hỗ trợ nhập/dán từ khóa thủ công
ALTER TABLE public.keywords
ADD COLUMN IF NOT EXISTS source VARCHAR(50) DEFAULT 'ai_suggested' 
CHECK (source IN ('ai_suggested', 'manual'));

-- Cho phép suggested_title tạm thời dùng chính keyword nếu user chọn "Thêm nhanh"
ALTER TABLE public.keywords
ALTER COLUMN suggested_title DROP NOT NULL;