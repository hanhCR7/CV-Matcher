SHELL := /bin/bash
.DEFAULT_GOAL := help

PYTHON := ./backend/venv/bin/python
PIP := ./backend/venv/bin/pip
UVICORN := ./backend/venv/bin/uvicorn
ALEMBIC := ./backend/venv/bin/alembic
PYTEST := ./backend/venv/bin/pytest

PG_USER ?= cvmatcher
PG_DB ?= cv_matcher
BACKEND_PORT ?= 8000
FRONTEND_PORT ?= 3000

.PHONY: help install \
	dev backend frontend \
	db-up db-down db-logs db-psql db-backup \
	migrate migrate-down migrate-new import-sqlite \
	test lint eval eval-live \
	docker-up docker-down docker-restart docker-logs docker-ps

help: ## Hiển thị danh sách lệnh hỗ trợ
	@echo "======================================================================"
	@echo "  CV-JD Matcher — Bảng điều khiển Makefile (PostgreSQL + Docker)"
	@echo "======================================================================"
	@echo ""
	@echo "  [Phát triển hàng ngày - Hybrid Dev]"
	@echo "    make dev             Bật Postgres Docker + migrate + chạy cả Backend & Frontend"
	@echo "    make backend         Bật Postgres Docker + migrate + chạy FastAPI (cổng $(BACKEND_PORT))"
	@echo "    make frontend        Chạy giao diện Next.js dev (cổng $(FRONTEND_PORT))"
	@echo "    make install         Tạo venv (nếu chưa có) và cài thư viện Backend + Frontend"
	@echo ""
	@echo "  [PostgreSQL & Migration]"
	@echo "    make db-up           Chỉ bật container PostgreSQL (localhost:5433)"
	@echo "    make db-down         Tắt container PostgreSQL (giữ nguyên dữ liệu trong volume)"
	@echo "    make db-psql         Mở cửa sổ dòng lệnh SQL trực tiếp vào DB $(PG_DB)"
	@echo "    make db-logs         Xem log container PostgreSQL"
	@echo "    make db-backup       Sao lưu DB PostgreSQL ra thư mục backups/"
	@echo "    make migrate         Cập nhật schema PostgreSQL mới nhất (alembic upgrade head)"
	@echo "    make migrate-down    Lùi 1 phiên bản migration (alembic downgrade -1)"
	@echo "    make migrate-new MSG=ten_thay_doi   Tạo file Alembic migration mới"
	@echo "    make import-sqlite   Chuyển dữ liệu từ backups/legacy-sqlite/cv_matcher.db sang PostgreSQL"
	@echo ""
	@echo "  [Kiểm thử]"
	@echo "    make test            Chạy toàn bộ pytest trên DB kiểm thử cv_matcher_test"
	@echo "    make lint            Kiểm tra ESLint cho Frontend Next.js"
	@echo "    make eval            Đánh giá ngưỡng/trọng số trên tập CV-JD có nhãn (offline)"
	@echo "    make eval-live       Như trên nhưng gọi embedding + OpenAI thật (tốn token)"
	@echo ""
	@echo "  [Full Docker Compose - Chạy trọn bộ 3 container]"
	@echo "    make docker-up       Build và chạy trọn bộ db + backend + frontend"
	@echo "    make docker-down     Dừng toàn bộ cụm container"
	@echo "    make docker-restart  Khởi động lại cụm container"
	@echo "    make docker-logs     Xem log trực tiếp của cả cụm container"
	@echo "    make docker-ps       Xem trạng thái các container đang chạy"
	@echo ""

# ---------------------------------------------------------------------------
# Cài đặt môi trường
# ---------------------------------------------------------------------------
install:
	@if [ ! -x "$(PYTHON)" ]; then \
		echo "-> Tạo môi trường ảo Python tại backend/venv..."; \
		python3 -m venv backend/venv; \
	fi
	$(PIP) install --upgrade pip
	$(PIP) install -r backend/requirements-dev.txt
	cd frontend && npm install

# ---------------------------------------------------------------------------
# Chế độ Phát triển (Postgres trong Docker + Code chạy trực tiếp trên máy)
# ---------------------------------------------------------------------------
db-up:
	docker compose up -d db
	@echo "-> Đang chờ PostgreSQL sẵn sàng..."
	@until docker compose exec -T db pg_isready -U $(PG_USER) -d $(PG_DB) >/dev/null 2>&1; do \
		sleep 0.5; \
	done
	@echo "-> PostgreSQL đã sẵn sàng tại localhost:$${POSTGRES_PORT:-5433}"

db-down:
	docker compose stop db

db-logs:
	docker compose logs -f db

db-psql:
	docker compose exec db psql -U $(PG_USER) -d $(PG_DB)

db-backup:
	@mkdir -p backups
	@FILE="backups/$(PG_DB)_$$(date +%Y-%m-%d_%H%M%S).dump"; \
	docker compose exec -T db pg_dump -U $(PG_USER) -Fc $(PG_DB) > "$$FILE" && \
	echo "-> Đã sao lưu PostgreSQL vào $$FILE"

backend: db-up migrate
	cd backend && ./venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port $(BACKEND_PORT)

frontend:
	cd frontend && npm run dev -- -p $(FRONTEND_PORT)

dev: db-up migrate
	@echo "-> Khởi chạy đồng thời Backend (http://localhost:$(BACKEND_PORT)) và Frontend (http://localhost:$(FRONTEND_PORT))..."
	@echo "-> Nhấn Ctrl+C để dừng cả hai."
	@trap 'kill 0' INT TERM; \
	(cd backend && ./venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port $(BACKEND_PORT)) & \
	(cd frontend && npm run dev -- -p $(FRONTEND_PORT)) & \
	wait

# ---------------------------------------------------------------------------
# Quản lý Schema (Alembic) & Chuyển dữ liệu
# ---------------------------------------------------------------------------
migrate:
	$(ALEMBIC) -c backend/alembic.ini upgrade head

migrate-down:
	$(ALEMBIC) -c backend/alembic.ini downgrade -1

migrate-new:
	@if [ -z "$(MSG)" ]; then \
		echo "Thiếu tham số MSG. Ví dụ: make migrate-new MSG=\"add_candidate_tags\""; \
		exit 1; \
	fi
	$(ALEMBIC) -c backend/alembic.ini revision -m "$(MSG)"

SQLITE_DB ?= backups/legacy-sqlite/cv_matcher.db

import-sqlite: db-up
	$(PYTHON) backend/scripts/migrate_sqlite_to_postgres.py --sqlite $(SQLITE_DB)

# ---------------------------------------------------------------------------
# Kiểm thử & Chất lượng mã nguồn
# ---------------------------------------------------------------------------
test: db-up
	$(PYTEST) -c backend/pytest.ini backend/tests $(ARGS)

eval: ## Đánh giá ngưỡng/trọng số trên tập CV-JD có nhãn (offline, không tốn token)
	cd backend && ./venv/bin/python -m eval.run_eval $(ARGS)

eval-live: ## Đánh giá với embedding + OpenAI thật, lưu điểm vào backend/eval/scores.json
	cd backend && ./venv/bin/python -m eval.run_eval --live --save eval/scores.json $(ARGS)

lint:
	cd frontend && npm run lint

# ---------------------------------------------------------------------------
# Full Docker Compose (db + backend + frontend)
# ---------------------------------------------------------------------------
docker-up:
	docker compose up -d --build

docker-down:
	docker compose down

docker-restart:
	docker compose restart

docker-logs:
	docker compose logs -f

docker-ps:
	docker compose ps
