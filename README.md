# SEO & GEO Multi-Agent Platform

The system automates keyword research, SEO/GEO-optimized content production, and CMS publishing using a **3-monitor Frontend + Supabase (PostgreSQL/pgvector) + n8n** architecture.

# SEO & GEO Multi-Agent Platform

An automated AI agent system for keyword research, SEO/GEO (Generative Engine Optimization) content production, and multi-CMS publishing.

## Architecture

- **Frontend:** Simplified 3-screen web dashboard (Site & Brand Setup → Keyword Pipeline → Human-in-the-Loop Review & Publish).
- **Database & Vector Store:** Supabase (PostgreSQL, `pgvector` for RAG & automated internal linking, Realtime progress tracking).
- **Orchestration:** Self-hosted n8n workflows powered by OpenRouter LLMs.

## Project Structure

- `supabase/migrations/` — PostgreSQL schema, `pgvector` indexes, and RPC functions.
- `n8n-workflows/` — Exported n8n automation workflows.
- `frontend/` — Web application source code.
