-- Tự động tạo thêm database riêng cho pytest ngay lần đầu khởi tạo container Postgres
SELECT 'CREATE DATABASE cv_matcher_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cv_matcher_test')\gexec
