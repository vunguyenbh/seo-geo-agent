"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import {
  Globe,
  Sparkles,
  FileCheck2,
  Plus,
  Send,
  Loader2,
  CheckCircle2,
  ExternalLink,
  AlertCircle,
  Info,
  X,
} from "lucide-react";

type Tab = "sites" | "keywords" | "articles";

type ToastState = {
  type: "success" | "error" | "info";
  message: string;
} | null;

export default function DashboardPage() {
  const [activeTab, setActiveTab] = useState<Tab>("sites");
  const [sites, setSites] = useState<any[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<string>("");
  const [keywords, setKeywords] = useState<any[]>([]);
  const [articles, setArticles] = useState<any[]>([]);
  const [selectedArticle, setSelectedArticle] = useState<any>(null);

  // Form states
  const [domain, setDomain] = useState("");
  const [brandVoice, setBrandVoice] = useState("expert_trustworthy");
  const [bulkText, setBulkText] = useState("");
  const [enrichMode, setEnrichMode] = useState<"quick" | "ai">("ai");

  // Granular loading states
  const [addingSite, setAddingSite] = useState(false);
  const [addingKeywords, setAddingKeywords] = useState(false);
  const [writingKeywordId, setWritingKeywordId] = useState<string | null>(null);
  const [publishingAction, setPublishingAction] = useState<
    "draft" | "publish" | null
  >(null);

  // Toast notification state
  const [toast, setToast] = useState<ToastState>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (type: "success" | "error" | "info", message: string) => {
    setToast({ type, message });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  const loadData = async () => {
    const { data: s, error: sErr } = await supabase
      .from("sites")
      .select("*")
      .order("created_at", { ascending: false });

    if (sErr) {
      showToast("error", `Failed to load sites: ${sErr.message}`);
    } else if (s) {
      setSites(s);
      if (s.length > 0 && !selectedSiteId) setSelectedSiteId(s[0].id);
    }

    const { data: k } = await supabase
      .from("keywords")
      .select("*")
      .order("created_at", { ascending: false });
    if (k) setKeywords(k);

    const { data: a } = await supabase
      .from("articles")
      .select("*")
      .order("created_at", { ascending: false });
    if (a) {
      setArticles(a);
      if (selectedArticle) {
        const updated = a.find((item: any) => item.id === selectedArticle.id);
        if (updated) setSelectedArticle(updated);
      }
    }
  };

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel("realtime-dashboard")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "articles" },
        loadData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "keywords" },
        loadData,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "sites" },
        loadData,
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [selectedSiteId]);

  // Screen 1: Add Website -> triggers Workflow 1 (Branch 4A)
  const handleAddSite = async () => {
    const cleaned = domain.trim();
    if (!cleaned) {
      showToast(
        "error",
        "Please enter a valid website URL (e.g. https://example.com).",
      );
      return;
    }

    setAddingSite(true);
    try {
      const { data, error } = await supabase
        .from("sites")
        .insert({
          domain: cleaned,
          brand_voice: brandVoice,
          platform: "wordpress",
          setup_status: "pending",
        })
        .select()
        .single();

      if (error) throw error;

      if (data) {
        setDomain("");
        setSelectedSiteId(data.id);
        setActiveTab("keywords");
        showToast(
          "success",
          `Website "${cleaned}" added. Sitemap crawl started.`,
        );
      }
    } catch (err: any) {
      showToast(
        "error",
        err?.message || "Unable to add website. Please try again.",
      );
    } finally {
      setAddingSite(false);
    }
  };

  // Screen 2: Manual / Bulk Keyword Input (2 modes)
  const handleBulkKeywords = async () => {
    const list = bulkText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    if (!selectedSiteId) {
      showToast("error", "Please select or add a website first.");
      return;
    }
    if (!list.length) {
      showToast("error", "Please enter at least one keyword (one per line).");
      return;
    }

    setAddingKeywords(true);
    try {
      if (enrichMode === "quick") {
        const rows = list.map((kw) => ({
          site_id: selectedSiteId,
          keyword: kw,
          suggested_title: kw,
          intent_tag: "commercial",
          source: "manual",
          ai_rationale: "Manually added keyword",
          status: "suggested",
        }));

        const { error } = await supabase.from("keywords").insert(rows);
        if (error) throw error;

        showToast(
          "success",
          `Added ${list.length} keyword(s) in Quick Add mode.`,
        );
      } else {
        const webhookUrl = process.env.NEXT_PUBLIC_N8N_INIT_WEBHOOK;
        if (!webhookUrl)
          throw new Error(
            "Missing NEXT_PUBLIC_N8N_INIT_WEBHOOK configuration.",
          );

        const site = sites.find((s) => s.id === selectedSiteId);
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "manual_enrich",
            site_id: selectedSiteId,
            domain: site?.domain || "",
            brand_voice: site?.brand_voice || "expert_trustworthy",
            keywords: list,
          }),
        });

        if (!res.ok) {
          throw new Error(`AI keyword workflow failed (HTTP ${res.status}).`);
        }

        showToast(
          "info",
          `Sent ${list.length} keyword(s) to AI for title & intent analysis.`,
        );
      }

      setBulkText("");
    } catch (err: any) {
      showToast(
        "error",
        err?.message || "Failed to add keywords. Please try again.",
      );
    } finally {
      setAddingKeywords(false);
    }
  };

  // Screen 2 -> 3: Click "Write Article" -> triggers Workflow 2 via Supabase Webhook
  const handleWriteArticle = async (kw: any) => {
    setWritingKeywordId(kw.id);
    try {
      const { data, error } = await supabase
        .from("articles")
        .insert({
          site_id: kw.site_id,
          keyword_id: kw.id,
          status: "queued",
          progress: 0,
          current_step_label: "Queued — waiting for Agent 4...",
        })
        .select()
        .single();

      if (error) throw error;

      if (data) {
        setSelectedArticle(data);
      }
      setActiveTab("articles");
      showToast(
        "success",
        `Article queued for "${kw.keyword}". Tracking live progress...`,
      );
    } catch (err: any) {
      showToast("error", err?.message || "Failed to queue article.");
    } finally {
      setWritingKeywordId(null);
    }
  };

  // Screen 3: Publish to WordPress -> triggers Workflow 3
  const handlePublishWP = async (
    articleId: string,
    publishStatus: "draft" | "publish",
  ) => {
    setPublishingAction(publishStatus);
    try {
      const webhookUrl = process.env.NEXT_PUBLIC_N8N_PUBLISH_WEBHOOK;
      if (!webhookUrl)
        throw new Error(
          "Missing NEXT_PUBLIC_N8N_PUBLISH_WEBHOOK configuration.",
        );

      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          article_id: articleId,
          publish_status: publishStatus,
        }),
      });

      if (!res.ok) {
        throw new Error(`WordPress publishing failed (HTTP ${res.status}).`);
      }

      showToast(
        "success",
        publishStatus === "draft"
          ? "Draft sent to WordPress. Status will update shortly."
          : "Publishing article to WordPress. Status will update shortly.",
      );
    } catch (err: any) {
      showToast(
        "error",
        err?.message || "Unable to reach publishing workflow.",
      );
    } finally {
      setPublishingAction(null);
    }
  };

  const filteredKeywords = keywords.filter(
    (k) => !selectedSiteId || k.site_id === selectedSiteId,
  );
  const filteredArticles = articles.filter(
    (a) => !selectedSiteId || a.site_id === selectedSiteId,
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-lg border text-sm max-w-md ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : toast.type === "error"
                ? "bg-red-50 border-red-200 text-red-800"
                : "bg-blue-50 border-blue-200 text-blue-800"
          }`}
        >
          {toast.type === "success" && (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          {toast.type === "error" && (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          {toast.type === "info" && <Info className="w-4 h-4 shrink-0" />}
          <span className="flex-1">{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="opacity-60 hover:opacity-100"
            aria-label="Close notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Sparkles className="w-6 h-6 text-indigo-600" />
          <h1 className="font-bold text-lg">SEO & GEO Multi-Agent Platform</h1>
        </div>
        <select
          className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm bg-slate-50 min-w-[200px]"
          value={selectedSiteId}
          onChange={(e) => setSelectedSiteId(e.target.value)}
        >
          {sites.length === 0 && <option value="">No sites added yet</option>}
          {sites.map((s) => (
            <option key={s.id} value={s.id}>
              {s.domain} ({s.setup_status})
            </option>
          ))}
        </select>
      </header>

      <nav className="max-w-6xl mx-auto px-6 pt-6 flex gap-2">
        {[
          { id: "sites", label: "1. Site & Brand Setup", icon: Globe },
          { id: "keywords", label: "2. Keyword Pipeline", icon: Plus },
          { id: "articles", label: "3. Review & Publish", icon: FileCheck2 },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id as Tab)}
            className={`flex items-center gap-2 px-4 py-2 rounded-t-lg text-sm font-medium border-b-2 transition ${
              activeTab === id
                ? "bg-white border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </nav>

      <main className="max-w-6xl mx-auto px-6 pb-12">
        {/* SCREEN 1 */}
        {activeTab === "sites" && (
          <div className="bg-white border border-slate-200 rounded-b-xl rounded-tr-xl p-6 space-y-6">
            <h2 className="font-semibold text-base">
              Add New Website (Auto-triggers Workflow 1)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                placeholder="https://example.com"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                disabled={addingSite}
              />
              <select
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                value={brandVoice}
                onChange={(e) => setBrandVoice(e.target.value)}
                disabled={addingSite}
              >
                <option value="expert_trustworthy">Expert & Trustworthy</option>
                <option value="friendly_conversational">
                  Friendly & Conversational
                </option>
                <option value="b2b_formal">B2B Formal</option>
              </select>
              <button
                onClick={handleAddSite}
                disabled={addingSite}
                className="flex items-center justify-center gap-2 bg-indigo-600 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
              >
                {addingSite && <Loader2 className="w-4 h-4 animate-spin" />}
                {addingSite
                  ? "Initializing..."
                  : "Initialize Site & Crawl Sitemap"}
              </button>
            </div>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {sites.length === 0 ? (
                <div className="p-4 text-sm text-slate-500">
                  No websites yet. Add your first domain above to start.
                </div>
              ) : (
                sites.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 flex items-center justify-between text-sm"
                  >
                    <span className="font-medium">{s.domain}</span>
                    <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700">
                      {s.setup_status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* SCREEN 2 */}
        {activeTab === "keywords" && (
          <div className="bg-white border border-slate-200 rounded-b-xl rounded-tr-xl p-6 space-y-6">
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
              <h3 className="font-semibold text-sm">
                Bulk Keyword Input (one keyword per line)
              </h3>
              <textarea
                rows={4}
                className="w-full border border-slate-300 rounded-lg p-3 text-sm bg-white"
                placeholder={
                  "b2b enterprise seo services\ngenerative engine optimization guide"
                }
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                disabled={addingKeywords}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-4 text-sm">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      checked={enrichMode === "ai"}
                      onChange={() => setEnrichMode("ai")}
                      disabled={addingKeywords}
                    />
                    AI Analyze & Generate Titles (Workflow 1 - 4B)
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      checked={enrichMode === "quick"}
                      onChange={() => setEnrichMode("quick")}
                      disabled={addingKeywords}
                    />
                    Quick Add (No AI tokens)
                  </label>
                </div>
                <button
                  onClick={handleBulkKeywords}
                  disabled={addingKeywords}
                  className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-60"
                >
                  {addingKeywords && (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  )}
                  {addingKeywords
                    ? enrichMode === "ai"
                      ? "Analyzing with AI..."
                      : "Adding..."
                    : "Add Keywords"}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2">Keyword</th>
                    <th className="py-2">Suggested Title</th>
                    <th className="py-2">Source</th>
                    <th className="py-2">Intent</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredKeywords.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-6 text-center text-slate-500 text-sm"
                      >
                        No keywords yet for this site. Add some above to begin.
                      </td>
                    </tr>
                  ) : (
                    filteredKeywords.map((kw) => {
                      const isQueuing = writingKeywordId === kw.id;
                      return (
                        <tr key={kw.id}>
                          <td className="py-3 font-medium">{kw.keyword}</td>
                          <td className="py-3 text-slate-600">
                            {kw.suggested_title}
                          </td>
                          <td className="py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs ${
                                kw.source === "manual"
                                  ? "bg-blue-50 text-blue-700"
                                  : "bg-purple-50 text-purple-700"
                              }`}
                            >
                              {kw.source === "manual"
                                ? "Manual"
                                : "AI Suggested"}
                            </span>
                          </td>
                          <td className="py-3 text-xs text-slate-500">
                            {kw.intent_tag}
                          </td>
                          <td className="py-3 text-right">
                            <button
                              onClick={() => handleWriteArticle(kw)}
                              disabled={isQueuing}
                              className="inline-flex items-center gap-1.5 text-xs bg-slate-900 text-white px-3 py-1.5 rounded-md hover:bg-slate-700 disabled:opacity-60"
                            >
                              {isQueuing && (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              )}
                              {isQueuing ? "Queuing..." : "Write Article"}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SCREEN 3 */}
        {activeTab === "articles" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 h-fit">
              <h3 className="font-semibold text-sm">
                Articles Queue (Realtime)
              </h3>
              {filteredArticles.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No articles yet. Start one from the Keyword Pipeline tab.
                </p>
              ) : (
                filteredArticles.map((art) => (
                  <div
                    key={art.id}
                    onClick={() => setSelectedArticle(art)}
                    className={`p-3 border rounded-lg cursor-pointer space-y-2 ${
                      selectedArticle?.id === art.id
                        ? "border-indigo-600 bg-indigo-50/40"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-sm font-medium line-clamp-2">
                      {art.title || "Initializing article..."}
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>{art.status}</span>
                      <span>{art.progress}%</span>
                    </div>
                    <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-indigo-600 h-full transition-all"
                        style={{ width: `${art.progress || 0}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {art.current_step_label}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 min-h-[400px]">
              {!selectedArticle ? (
                <p className="text-sm text-slate-500">
                  Select an article on the left to review content and publish.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <h2 className="font-bold text-lg">
                        {selectedArticle.title || "Processing..."}
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        SEO/GEO Quality Score:{" "}
                        <strong>
                          {selectedArticle.quality_score ?? "--"}/100
                        </strong>
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {selectedArticle.published_url ? (
                        <a
                          href={selectedArticle.published_url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1.5 text-xs bg-emerald-600 text-white px-3 py-2 rounded-lg"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Published{" "}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <>
                          <button
                            onClick={() =>
                              handlePublishWP(selectedArticle.id, "draft")
                            }
                            disabled={
                              selectedArticle.progress < 100 ||
                              publishingAction !== null
                            }
                            className="flex items-center gap-1.5 text-xs border border-slate-300 px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                          >
                            {publishingAction === "draft" && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            {publishingAction === "draft"
                              ? "Saving Draft..."
                              : "Save WP Draft"}
                          </button>
                          <button
                            onClick={() =>
                              handlePublishWP(selectedArticle.id, "publish")
                            }
                            disabled={
                              selectedArticle.progress < 100 ||
                              publishingAction !== null
                            }
                            className="flex items-center gap-1.5 text-xs bg-indigo-600 text-white px-3 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-40"
                          >
                            {publishingAction === "publish" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            {publishingAction === "publish"
                              ? "Publishing..."
                              : "Publish to WordPress"}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {selectedArticle.progress < 100 ? (
                    <div className="flex items-center gap-2 text-sm text-indigo-600 py-8">
                      <Loader2 className="w-4 h-4 animate-spin" />{" "}
                      {selectedArticle.current_step_label}
                    </div>
                  ) : (
                    <>
                      <div
                        className="prose prose-sm max-w-none"
                        dangerouslySetInnerHTML={{
                          __html: selectedArticle.content_html || "",
                        }}
                      />
                      <details className="border border-slate-200 rounded-lg p-3 bg-slate-50 text-xs">
                        <summary className="cursor-pointer font-medium">
                          View JSON-LD Schema
                        </summary>
                        <pre className="mt-2 overflow-x-auto">
                          {JSON.stringify(
                            selectedArticle.schema_json_ld,
                            null,
                            2,
                          )}
                        </pre>
                      </details>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
