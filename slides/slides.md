---
theme: default
layout: default
title: SmartHire-AI — Capstone Project Final Defense
info: |
  ## SmartHire-AI
  Multi-Tenant Enterprise SaaS Recruitment Platform Powered by AI.
  Official Final Defense Presentation.
class: sh-cover-slide
highlighter: shiki
drawings:
  persist: false
transition: slide-left
mdc: true
fonts:
  sans: Inter
  mono: IBM Plex Mono
---

<div class="flex flex-col justify-between h-full">
  <div>
    <div class="flex items-center justify-between pt-1">
      <img src="/logo-smarthire.png" class="h-10 object-contain" alt="SmartHire-AI Logo" />
      <img src="/logo-fpt.png" class="h-12 object-contain" alt="FPT University Logo" />
    </div>
    <div class="text-center mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-blue-800/90">
      FPT University Da Nang · Capstone Project Defense
    </div>
  </div>
  <div class="flex flex-col items-center text-center my-auto px-6">
    <h1 class="!text-[4.25rem] !leading-[1.05] !font-extrabold !mb-3 sh-title-gradient">
      SmartHire-AI
    </h1>
    <p class="text-[1.18rem] text-slate-600 font-medium leading-relaxed mb-5 max-w-2xl">
      Enterprise <strong class="text-slate-800">Multi-Tenant SaaS</strong> Recruitment Platform Powered by Explainable AI, Vector RAG &amp; Automated Assessment.
    </p>
    <div class="w-20 h-1 rounded-full bg-gradient-to-r from-blue-700 via-blue-500 to-sky-400 mb-5"></div>
    <div class="flex flex-wrap justify-center gap-2.5 text-xs">
      <span class="px-3.5 py-1.5 rounded-full bg-white/90 border border-slate-200/90 text-slate-700 font-medium shadow-xs">Java 21 · Spring Boot 3.3</span>
      <span class="px-3.5 py-1.5 rounded-full bg-white/90 border border-slate-200/90 text-slate-700 font-medium shadow-xs">React 19 · TypeScript</span>
      <span class="px-3.5 py-1.5 rounded-full bg-white/90 border border-slate-200/90 text-slate-700 font-medium shadow-xs">PostgreSQL + MySQL</span>
      <span class="px-3.5 py-1.5 rounded-full bg-white/90 border border-slate-200/90 text-slate-700 font-medium shadow-xs">Redis · RabbitMQ · WebSocket</span>
    </div>
  </div>
  <div class="flex items-center justify-between text-xs text-slate-500 border-t border-slate-200/80 pt-2.5">
    <div class="flex items-center gap-4">
      <span>Project Code: <strong class="text-slate-800">SA</strong></span>
      <span>•</span>
      <span>Team: <strong class="text-slate-800">5 Members</strong></span>
      <span>•</span>
      <span>Duration: <strong class="text-slate-800">18 Weeks (9 Sprints)</strong></span>
    </div>
    <div class="font-medium text-slate-700">Da Nang, 2026</div>
  </div>
</div>

<!--
Chào mừng hội đồng! Hôm nay nhóm xin trình bày đồ án tốt nghiệp SmartHire-AI — nền tảng tuyển dụng SaaS đa doanh nghiệp tích hợp AI toàn trình.
-->

---
layout: center
class: sh-section-slide text-center
---

<div class="text-xs uppercase tracking-[0.25em] opacity-80 mb-3">Part 1</div>

# Introduction

<p class="text-lg opacity-90 mt-2">
  Project Information · Problem Statement · Objectives & Vision · Scope & Limitations
</p>

---

# Project Information & Team Members

<div class="space-y-4 mt-3">
  <div class="sh-card">
    <div class="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
      <h2 class="!text-sm !m-0 uppercase tracking-wider">Project Information</h2>
      <span class="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200/80 px-3 py-0.5 rounded-full">
        Supervisor: <strong>Trần Văn Hoàng</strong>
      </span>
    </div>
    <div class="grid grid-cols-5 gap-3 text-xs">
      <div class="bg-slate-50/90 rounded-xl p-2.5 border border-slate-100">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Project Name</div>
        <div class="font-bold text-slate-800 mt-0.5">SmartHire-AI</div>
      </div>
      <div class="bg-slate-50/90 rounded-xl p-2.5 border border-slate-100">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Project Code</div>
        <div class="font-bold text-slate-800 mt-0.5">SA</div>
      </div>
      <div class="bg-slate-50/90 rounded-xl p-2.5 border border-slate-100">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Domain</div>
        <div class="font-bold text-slate-800 mt-0.5">HR-Tech SaaS</div>
      </div>
      <div class="bg-slate-50/90 rounded-xl p-2.5 border border-slate-100">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Duration</div>
        <div class="font-bold text-slate-800 mt-0.5">18 Weeks (9 Sprints)</div>
      </div>
      <div class="bg-slate-50/90 rounded-xl p-2.5 border border-slate-100">
        <div class="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Platforms</div>
        <div class="font-bold text-slate-800 mt-0.5">Web + Mobile (APK)</div>
      </div>
    </div>
  </div>

  <div>
    <div class="flex items-center justify-between mb-2.5">
      <h2 class="!text-sm !m-0 uppercase tracking-wider">Team Members (5 Members)</h2>
      <span class="text-[11px] text-slate-400">Capstone Group SA</span>
    </div>
    <div class="grid grid-cols-5 gap-3">
      <div class="sh-card text-center flex flex-col items-center py-4 px-2.5">
        <div class="w-11 h-11 rounded-full bg-gradient-to-br from-blue-700 to-blue-500 text-white font-bold text-sm flex items-center justify-center shadow-sm mb-2.5">MH</div>
        <div class="font-bold text-slate-800 text-xs leading-snug">Nguyễn Minh Hiếu</div>
        <code class="mt-2 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-full">DE180173</code>
      </div>
      <div class="sh-card text-center flex flex-col items-center py-4 px-2.5">
        <div class="w-11 h-11 rounded-full bg-gradient-to-br from-sky-700 to-sky-500 text-white font-bold text-sm flex items-center justify-center shadow-sm mb-2.5">NS</div>
        <div class="font-bold text-slate-800 text-xs leading-snug">Nguyễn Nhất Sinh</div>
        <code class="mt-2 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-full">DE180169</code>
      </div>
      <div class="sh-card text-center flex flex-col items-center py-4 px-2.5">
        <div class="w-11 h-11 rounded-full bg-gradient-to-br from-indigo-700 to-indigo-500 text-white font-bold text-sm flex items-center justify-center shadow-sm mb-2.5">ML</div>
        <div class="font-bold text-slate-800 text-xs leading-snug">Lê Mỹ Lộc</div>
        <code class="mt-2 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-full">DE180171</code>
      </div>
      <div class="sh-card text-center flex flex-col items-center py-4 px-2.5">
        <div class="w-11 h-11 rounded-full bg-gradient-to-br from-blue-600 to-cyan-500 text-white font-bold text-sm flex items-center justify-center shadow-sm mb-2.5">PT</div>
        <div class="font-bold text-slate-800 text-xs leading-snug">Lê Phúc Tiến</div>
        <code class="mt-2 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-full">DE180018</code>
      </div>
      <div class="sh-card text-center flex flex-col items-center py-4 px-2.5">
        <div class="w-11 h-11 rounded-full bg-gradient-to-br from-violet-700 to-indigo-500 text-white font-bold text-sm flex items-center justify-center shadow-sm mb-2.5">CC</div>
        <div class="font-bold text-slate-800 text-xs leading-snug">Lê Công Cường</div>
        <code class="mt-2 text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 px-2.5 py-0.5 rounded-full">DE180015</code>
      </div>
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 1</span>
</div>

<!--
Thông tin dự án và 5 thành viên trong nhóm trích từ Report 2 (Project Management Plan). Nhớ cập nhật họ tên đầy đủ và tên giảng viên hướng dẫn trước khi báo cáo.
-->

---

# Problem Statement & Motivation

<div class="grid grid-cols-3 gap-4 mt-4">
  <div class="sh-card border-t-4 border-t-blue-600">
    <div class="text-xs font-semibold text-blue-700 uppercase mb-1">1. Recruiters & HR Teams</div>
    <h2 class="!text-base !text-slate-900 !mb-2">Manual Bottlenecks & Bias</h2>
    <ul class="text-xs text-slate-600 space-y-2 list-disc pl-4">
      <li>High volume of unstructured CVs (PDF/DOCX) makes manual screening slow and inconsistent.</li>
      <li>Fragmented tools for ATS, technical coding tests, and first-round interviews.</li>
      <li>Hard to objectively compare candidates across skills, experience, tests, and interviews.</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-amber-600">
    <div class="text-xs font-semibold text-amber-700 uppercase mb-1">2. IT Candidates</div>
    <h2 class="!text-base !text-slate-900 !mb-2">Opaque Hiring Experience</h2>
    <ul class="text-xs text-slate-600 space-y-2 list-disc pl-4">
      <li>Long waiting times and lack of real-time application status updates.</li>
      <li>Limited access to realistic technical & behavioral interview preparation with actionable feedback.</li>
      <li>No unified portal to build ATS-friendly CVs, take tests, and track offers.</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-emerald-600">
    <div class="text-xs font-semibold text-emerald-700 uppercase mb-1">3. Enterprise SaaS Security</div>
    <h2 class="!text-base !text-slate-900 !mb-2">Data Isolation & Compliance</h2>
    <ul class="text-xs text-slate-600 space-y-2 list-disc pl-4">
      <li>Shared-table multi-tenancy risks cross-tenant PII & CV data leaks.</li>
      <li>Need strict compliance (Vietnam Personal Data Protection Law 2025, click-wrap consent, e-contracts).</li>
      <li>Uncontrolled LLM API costs without per-tenant quota & metering.</li>
    </ul>
  </div>
</div>

<div class="sh-card-blue mt-4 flex items-center justify-between">
  <div class="text-xs text-slate-700">
    <strong class="text-blue-800">Core Motivation:</strong> Build a unified, enterprise-grade AI recruitment platform that combines <strong>explainable AI scoring</strong>, <strong>automated technical evaluation</strong>, and <strong>physical database isolation</strong> per enterprise.
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 2</span>
</div>

---

# Project Objectives & Product Vision

<div class="grid grid-cols-12 gap-4 mt-3">
  <div class="col-span-5 sh-card-blue flex flex-col justify-between">
    <div>
      <div class="text-xs font-semibold uppercase tracking-wider text-blue-700 mb-1">Product Vision</div>
      <h2 class="!text-lg !text-slate-900 !mb-2">End-to-End Intelligent Hiring OS</h2>
      <p class="text-xs text-slate-600 leading-relaxed">
        An intelligent <strong>Web & Mobile SaaS platform</strong> leveraging AI, NLP, LLMs, and Vector RAG to automate and elevate the entire IT recruitment lifecycle—from job publishing and CV screening to coding assessments, AI interviews, and data-driven hiring decisions.
      </p>
    </div>
    <div class="grid grid-cols-2 gap-2 mt-4">
      <div class="bg-white/80 rounded-lg p-2.5 border border-blue-100">
        <div class="text-lg font-bold text-blue-700">3 Languages</div>
        <div class="text-[11px] text-slate-500">EN · VI · JA (i18n)</div>
      </div>
      <div class="bg-white/80 rounded-lg p-2.5 border border-blue-100">
        <div class="text-lg font-bold text-blue-700">100% Isolated</div>
        <div class="text-[11px] text-slate-500">Separate DB per Tenant</div>
      </div>
    </div>
  </div>

  <div class="col-span-7 grid grid-cols-2 gap-3">
    <div class="sh-card">
      <div class="text-xs font-bold text-blue-700 mb-1">01 · Reduce Manual Effort</div>
      <p class="text-xs text-slate-600">Automate CV parsing, skill extraction, GitHub authenticity checks, and first-round AI screening via async RabbitMQ workers.</p>
    </div>
    <div class="sh-card">
      <div class="text-xs font-bold text-blue-700 mb-1">02 · Explainable & Fair Hiring</div>
      <p class="text-xs text-slate-600">Deterministic scoring formulas (Hybrid CV, <code>rank-v1</code>, RAG Cosine Similarity) paired with AI explanations—preventing black-box bias.</p>
    </div>
    <div class="sh-card">
      <div class="text-xs font-bold text-blue-700 mb-1">03 · Enterprise SaaS Governance</div>
      <p class="text-xs text-slate-600">Two-tier B2B subscription plans, Dropbox Sign e-contracts, VNPay/SePay/PayPal billing, AI token metering, and rate/quota enforcement.</p>
    </div>
    <div class="sh-card">
      <div class="text-xs font-bold text-blue-700 mb-1">04 · Superior Candidate UX</div>
      <p class="text-xs text-slate-600">Built-in CV Builder, real-time WebSocket & Email notifications, companion mobile app (<code>smarthire-app</code>), and AI Practice Interviews.</p>
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 3</span>
</div>

---

# Project Scope, Major Features & Limitations

<div class="grid grid-cols-12 gap-4 mt-2">
  <div class="col-span-8 sh-card">
    <h2 class="!text-sm !mb-2">Major Functional Scope (52+ Features · 2 Portals)</h2>
    <div class="grid grid-cols-2 gap-3 text-xs">
      <div class="bg-blue-50/70 rounded-xl p-3 border border-blue-100">
        <div class="font-bold text-blue-800 mb-1.5">Master Platform (MASTER-01..08)</div>
        <ul class="space-y-1 text-slate-700 list-disc pl-4">
          <li>Tenant Onboarding & Deferred DB Provisioning</li>
          <li>Two-Tier B2B Subscriptions & V27 Snapshots</li>
          <li>Billing & Payment (SePay, VNPay, PayPal)</li>
          <li>Click-wrap Consent & Dropbox Sign E-Contracts</li>
          <li>Sales Leads & 3-Step B2B Deal Wizard</li>
          <li>AI Model Routing, Fallback Chain & Cost Metering</li>
          <li>Platform Analytics (MRR/ARR) & System Logs</li>
        </ul>
      </div>
      <div class="bg-slate-50 rounded-xl p-3 border border-slate-200">
        <div class="font-bold text-slate-800 mb-1.5">Tenant Workspace (11 Domains)</div>
        <ul class="space-y-1 text-slate-700 list-disc pl-4">
          <li><strong>Auth & Company:</strong> JWT, Google OAuth, RBAC, Landing</li>
          <li><strong>Jobs & Workflow:</strong> CRUD, Stages, Pipeline, Decisions</li>
          <li><strong>AI CV Screening:</strong> Parse, Extract, GitHub, CV Builder</li>
          <li><strong>Matching & Ranking:</strong> <code>rank-v1</code> & Recommendations</li>
          <li><strong>Assessment:</strong> MCQ, Essay, Coding Judge, Proctoring</li>
          <li><strong>AI & Live Interview:</strong> Voice/Chat, RAG Eval, Jitsi</li>
          <li><strong>Analytics & Notify:</strong> Charts, WebSocket, Email, Mobile</li>
        </ul>
      </div>
    </div>
  </div>

  <div class="col-span-4 sh-card border-l-4 border-l-amber-500 flex flex-col justify-between">
    <div>
      <h2 class="!text-sm !text-amber-800 !mb-2">Current Limitations</h2>
      <ul class="text-xs text-slate-600 space-y-2 list-disc pl-4">
        <li><strong>AI Practice Interview (PRACT-01..03):</strong> Architecture designed; core UI/flows still in roadmap.</li>
        <li><strong>OCR for Scanned PDFs:</strong> System detects likely scanned CVs (<code>text &lt; 80 chars</code>) but does not run full image OCR yet.</li>
        <li><strong>LLM Provider Dependency:</strong> Relies on external APIs (Gemini/Groq/OpenRouter); mitigated via Fallback Cascade & Heuristic fallback.</li>
        <li><strong>Single-VPS Deployment:</strong> Currently deployed via Docker Compose on GCP VPS rather than auto-scaling Kubernetes.</li>
      </ul>
    </div>
    <div class="text-[11px] text-slate-500 border-t border-slate-100 pt-2">
      Scope strictly aligned with <code>docs/features/README.md</code>.
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 4</span>
</div>

---
layout: center
class: sh-section-slide text-center
---

<div class="text-xs uppercase tracking-[0.25em] opacity-80 mb-3">Part 2</div>

# Requirement Analysis & Project Management

<p class="text-lg opacity-90 mt-2">
  SDLC Methodology · System Actors · Overall Use Case Diagram · Recruitment Lifecycle
</p>

---

# SDLC Methodology & Project Management

<div class="grid grid-cols-12 gap-4 mt-2">
  <div class="col-span-5 space-y-3">
    <div class="sh-card">
      <h2 class="!text-sm !mb-1.5">Agile / Scrum + Parallel AI R&D Track</h2>
      <ul class="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
        <li><strong>9 Two-Week Sprints</strong> across <strong>18 weeks</strong> (~553 est. man-days).</li>
        <li><strong>Ceremonies:</strong> Daily Standups (15m), Sprint Planning, Sprint Review & Retrospective.</li>
        <li><strong>Parallel AI Track:</strong> Independent Prompt Engineering, RAG & Evaluation branch merged per Sprint.</li>
        <li><strong>Tooling:</strong> GitHub Projects & Issues, GitHub Actions CI/CD, Docker Compose, Swagger/OpenAPI.</li>
      </ul>
    </div>
    <div class="sh-card-blue">
      <div class="text-xs font-bold text-blue-800 mb-1.5">Effort Allocation (553 Man-Days)</div>
      <div class="space-y-1 text-[11px] text-slate-700">
        <div class="flex justify-between"><span>Coding & Implementation</span><strong>40% (239 md)</strong></div>
        <div class="flex justify-between"><span>System Design</span><strong>20% (105 md)</strong></div>
        <div class="flex justify-between"><span>Testing & Bug Fixing</span><strong>20% (105 md)</strong></div>
        <div class="flex justify-between"><span>Requirement Analysis</span><strong>15% (78 md)</strong></div>
        <div class="flex justify-between"><span>PM & Documentation</span><strong>5% (26 md)</strong></div>
      </div>
    </div>
  </div>

  <div class="col-span-7 sh-card">
    <h2 class="!text-sm !mb-2">9-Sprint Roadmap (Rolling Delivery)</h2>
    <div class="grid grid-cols-3 gap-2 text-[11px]">
      <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
        <div class="font-bold text-blue-700">Sprint 1</div>
        <div class="text-slate-600">Initiation, SRS & Requirements</div>
      </div>
      <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
        <div class="font-bold text-blue-700">Sprint 2</div>
        <div class="text-slate-600">SDS, Multi-Tenant Core & Auth</div>
      </div>
      <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
        <div class="font-bold text-blue-700">Sprint 3</div>
        <div class="text-slate-600">Company, Job & Application Core</div>
      </div>
      <div class="p-2 rounded-lg bg-blue-50/70 border border-blue-200">
        <div class="font-bold text-blue-800">Sprint 4</div>
        <div class="text-slate-700">AI CV Screening, Matching & Ranking</div>
      </div>
      <div class="p-2 rounded-lg bg-blue-50/70 border border-blue-200">
        <div class="font-bold text-blue-800">Sprint 5</div>
        <div class="text-slate-700">Online Technical Assessment & Judge</div>
      </div>
      <div class="p-2 rounded-lg bg-blue-50/70 border border-blue-200">
        <div class="font-bold text-blue-800">Sprint 6</div>
        <div class="text-slate-700">AI Interview, RAG & Live Interview</div>
      </div>
      <div class="p-2 rounded-lg bg-emerald-50/60 border border-emerald-200">
        <div class="font-bold text-emerald-800">Sprint 7</div>
        <div class="text-slate-700">Recruitment Intelligence & Mobile</div>
      </div>
      <div class="p-2 rounded-lg bg-emerald-50/60 border border-emerald-200">
        <div class="font-bold text-emerald-800">Sprint 8</div>
        <div class="text-slate-700">Master Billing, E-Contracts & DevOps</div>
      </div>
      <div class="p-2 rounded-lg bg-emerald-50/60 border border-emerald-200">
        <div class="font-bold text-emerald-800">Sprint 9</div>
        <div class="text-slate-700">QA, UAT, Report 5 & Final Release</div>
      </div>
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 5</span>
</div>

---

# System Actors & Role-Based Access Control (RBAC)

<div class="grid grid-cols-5 gap-3 mt-4">
  <div class="sh-card border-t-4 border-t-indigo-600">
    <div class="text-[11px] font-bold uppercase text-indigo-700 mb-1">Master Portal</div>
    <h2 class="!text-sm !text-slate-900 !mb-2">Platform Super Admin</h2>
    <ul class="text-[11px] text-slate-600 space-y-1.5 list-disc pl-3.5">
      <li>Onboard & provision Tenant DBs</li>
      <li>Manage B2B Plans, Billing & Contracts</li>
      <li>Configure AI Models & Fallbacks</li>
      <li>Monitor MRR/ARR, AI Usage & System Logs</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-blue-600">
    <div class="text-[11px] font-bold uppercase text-blue-700 mb-1">Tenant Workspace</div>
    <h2 class="!text-sm !text-slate-900 !mb-2">Tenant Admin</h2>
    <ul class="text-[11px] text-slate-600 space-y-1.5 list-disc pl-3.5">
      <li>Manage Company Profile & Branding</li>
      <li>Invite & manage staff roles/permissions</li>
      <li>Configure Gmail SMTP & directory</li>
      <li>Manage subscription & tenant quotas</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-sky-500">
    <div class="text-[11px] font-bold uppercase text-sky-700 mb-1">Tenant Workspace</div>
    <h2 class="!text-sm !text-slate-900 !mb-2">Recruiter / HR</h2>
    <ul class="text-[11px] text-slate-600 space-y-1.5 list-disc pl-3.5">
      <li>Create/Publish Jobs & Screening rules</li>
      <li>Review AI CV Screening & Rankings</li>
      <li>Author Assessments & review Proctoring</li>
      <li>Schedule AI/Live Interviews & Hire</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-emerald-600">
    <div class="text-[11px] font-bold uppercase text-emerald-700 mb-1">Candidate Portal</div>
    <h2 class="!text-sm !text-slate-900 !mb-2">Candidate</h2>
    <ul class="text-[11px] text-slate-600 space-y-1.5 list-disc pl-3.5">
      <li>Login via Email/Google OAuth</li>
      <li>Build/Upload CV & Apply to Jobs</li>
      <li>Take MCQ/Coding Tests & AI Interviews</li>
      <li>Track status on Web & Mobile App</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-slate-400">
    <div class="text-[11px] font-bold uppercase text-slate-500 mb-1">Public Access</div>
    <h2 class="!text-sm !text-slate-900 !mb-2">Guest / Enterprise Lead</h2>
    <ul class="text-[11px] text-slate-600 space-y-1.5 list-disc pl-3.5">
      <li>Browse Tenant Career Landing Pages</li>
      <li>Search public published Jobs</li>
      <li>View shared read-only CV links</li>
      <li>Request B2B Demo or Self-serve Checkout</li>
    </ul>
  </div>
</div>

<div class="sh-card-blue mt-4 text-xs text-slate-700">
  <strong>Security Isolation:</strong> Physical separation of <code>candidates</code> vs <code>users</code> (Tenant V51), JWT + <code>RecruiterFeatureFilter</code> for granular feature-level RBAC, and strict <code>X-Tenant-ID</code> / Subdomain routing.
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 6</span>
</div>

---

# Overall Use Case Diagram

<div class="sh-card mt-2 p-3">

```mermaid {scale: 0.72}
flowchart LR
    SA(("Platform<br/>Super Admin"))
    TA(("Tenant<br/>Admin"))
    REC(("Recruiter<br/>/ HR"))
    CAN(("Candidate"))
    GST(("Guest /<br/>B2B Lead"))

    subgraph MASTER["Master SaaS Platform (PostgreSQL)"]
        UC_M1["Onboard & Provision Tenants"]
        UC_M2["Manage Plans, Billing & E-Contracts"]
        UC_M3["Govern AI Models, Quotas & Analytics"]
    end

    subgraph TENANT["Tenant Recruitment Workspace (MySQL per Tenant)"]
        UC_T1["Manage Company, Staff & RBAC"]
        UC_T2["Manage Jobs, Pipeline & Screening Rules"]
        UC_T3["AI CV Screening, Matching & Ranking"]
        UC_T4["Online Technical Assessment & Proctoring"]
        UC_T5["AI Interview (Voice/Chat) & Live Schedule"]
        UC_T6["Hiring Decisions & Recruitment Analytics"]
    end

    subgraph PUBLIC["Public & Candidate Experience"]
        UC_P1["Browse Jobs & Career Portal"]
        UC_P2["Build/Upload CV & Apply"]
        UC_P3["Track Status, Notifications & Mobile App"]
    end

    SA --> UC_M1 & UC_M2 & UC_M3
    GST --> UC_P1 & UC_M2
    TA --> UC_T1 & UC_T6
    REC --> UC_T2 & UC_T3 & UC_T4 & UC_T5 & UC_T6
    CAN --> UC_P1 & UC_P2 & UC_T4 & UC_T5 & UC_P3
```

</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 7</span>
</div>

---

# Main Business Workflow / Recruitment Lifecycle

<div class="sh-card !p-3.5 mt-1.5">
  <div class="flex items-center justify-between mb-2">
    <span class="text-[10px] font-bold uppercase tracking-wider text-blue-700">Phase 1 · Onboarding, Job Setup &amp; AI CV Screening</span>
    <span class="text-[10px] font-medium text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded-full">Fail Gate → Rejected (Retention Timer)</span>
  </div>
  <div class="grid grid-cols-11 gap-1.5 items-center text-xs">
    <div class="col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">01</span>
        <span class="font-bold text-slate-800 text-[11px] leading-tight">Tenant Setup</span>
      </div>
      <div class="text-[10px] text-slate-500 leading-snug">Subdomain &amp; isolated MySQL DB</div>
    </div>
    <div class="col-span-1 text-center text-blue-400 font-bold text-base">→</div>
    <div class="col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">02</span>
        <span class="font-bold text-slate-800 text-[11px] leading-tight">Job Publish</span>
      </div>
      <div class="text-[10px] text-slate-500 leading-snug">Skills, Gates &amp; Pipeline Stages</div>
    </div>
    <div class="col-span-1 text-center text-blue-400 font-bold text-base">→</div>
    <div class="col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">03</span>
        <span class="font-bold text-slate-800 text-[11px] leading-tight">Candidate Apply</span>
      </div>
      <div class="text-[10px] text-slate-500 leading-snug">Upload CV or built-in CV Builder</div>
    </div>
    <div class="col-span-1 text-center text-blue-400 font-bold text-base">→</div>
    <div class="col-span-2 bg-blue-50/90 border border-blue-300 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">04</span>
        <span class="font-bold text-blue-900 text-[11px] leading-tight">AI CV Pipeline</span>
      </div>
      <div class="text-[10px] text-blue-800/80 leading-snug">Parse · Extract · GitHub · Match</div>
    </div>
  </div>
  <div class="flex items-center justify-between my-2 px-1">
    <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-700">Phase 2 · Ranking, Evaluation &amp; Hiring Settlement</span>
    <span class="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">Pass Formula Gate ↓</span>
  </div>
  <div class="grid grid-cols-14 gap-1 items-center text-xs">
    <div class="col-span-2 bg-indigo-50/80 border border-indigo-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">05</span>
        <span class="font-bold text-slate-800 text-[11px] leading-tight">Ranking</span>
      </div>
      <div class="text-[10px] text-slate-600 leading-snug"><code>rank-v1</code> Cohort Leaderboard</div>
    </div>
    <div class="col-span-1 text-center text-indigo-400 font-bold text-sm">→</div>
    <div class="col-span-2 bg-indigo-50/80 border border-indigo-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">06</span>
        <span class="font-bold text-slate-800 text-[11px] leading-tight">Assessment</span>
      </div>
      <div class="text-[10px] text-slate-600 leading-snug">MCQ · Coding Judge · Proctor</div>
    </div>
    <div class="col-span-1 text-center text-indigo-400 font-bold text-sm">→</div>
    <div class="col-span-2 bg-violet-50/80 border border-violet-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-purple-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">07</span>
        <span class="font-bold text-slate-800 text-[11px] leading-tight">AI / Live Int.</span>
      </div>
      <div class="text-[10px] text-slate-600 leading-snug">Voice/Chat RAG &amp; Jitsi Meet</div>
    </div>
    <div class="col-span-1 text-center text-emerald-500 font-bold text-sm">→</div>
    <div class="col-span-2 bg-emerald-50/80 border border-emerald-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">08</span>
        <span class="font-bold text-emerald-900 text-[11px] leading-tight">Decision</span>
      </div>
      <div class="text-[10px] text-emerald-800/80 leading-snug">Offer · Hire · Reject</div>
    </div>
    <div class="col-span-1 text-center text-emerald-500 font-bold text-sm">→</div>
    <div class="col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-2 h-full">
      <div class="flex items-center gap-1.5 mb-1">
        <span class="w-5 h-5 rounded-md bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0">09</span>
        <span class="font-bold text-slate-800 text-[11px] leading-tight">Analytics</span>
      </div>
      <div class="text-[10px] text-slate-500 leading-snug">Dashboard · WS &amp; Email</div>
    </div>
  </div>
</div>

<div class="grid grid-cols-3 gap-2.5 mt-2.5 text-[11px] leading-snug">
  <div class="sh-card !py-2 !px-3">
    <div class="font-bold text-blue-700 mb-0.5">Event-Driven Async Workers</div>
    <p class="text-slate-600 m-0">CV parsing, GitHub checks, code grading, AI scoring &amp; emails run via <strong>RabbitMQ</strong> with <code>X-Tenant-ID</code> propagation.</p>
  </div>
  <div class="sh-card !py-2 !px-3">
    <div class="font-bold text-blue-700 mb-0.5">Automated Stage Progression</div>
    <p class="text-slate-600 m-0">Configurable screening gates, <code>auto_grading_enabled</code>, and live ranking recomputation after every score update.</p>
  </div>
  <div class="sh-card !py-2 !px-3">
    <div class="font-bold text-blue-700 mb-0.5">Real-Time Feedback Loop</div>
    <p class="text-slate-600 m-0">WebSocket notifications, Company Gmail outbox &amp; Mobile App keep recruiters and candidates synced in real time.</p>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 8</span>
</div>

---
layout: center
class: sh-section-slide text-center
---

<div class="text-xs uppercase tracking-[0.25em] opacity-80 mb-3">Part 3</div>

# System Architecture & Software Design

<p class="text-lg opacity-90 mt-2">
  System Architecture · Package Diagram · Core Class Diagram · Database Design (ERD)
</p>

---

# System Architecture

<div class="bg-white rounded-xl border border-slate-200 p-1.5 shadow-sm">
  <img src="/diagrams/system-architecture.png" class="w-full max-h-[385px] object-contain mx-auto" alt="SmartHire-AI System Architecture" />
</div>

<div class="grid grid-cols-3 gap-2 mt-2 text-[10.5px] leading-snug">
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Multi-Tenant Core:</span> Subdomain / <code>X-Tenant-ID</code> → <code>TenantContext</code> → dynamic HikariCP pool per tenant.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Polyglot Storage:</span> PostgreSQL Master (+ <code>pgvector</code>) · MySQL 8.4 per Tenant · Redis (Cache/OTP/Quota).
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Async &amp; Integrations:</span> RabbitMQ · WebSocket · Judge0 · Cloudinary · LLM Cascade · Dropbox Sign · Payment.
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 9</span>
</div>

---

# Package Diagram

<div class="bg-white rounded-xl border border-slate-200 p-1.5 shadow-sm">
  <img src="/diagrams/package-diagram.png" class="w-full max-h-[385px] object-contain mx-auto" alt="SmartHire-AI Package Diagram" />
</div>

<div class="grid grid-cols-3 gap-2 mt-2 text-[10.5px] leading-snug">
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Multi-Tenant &amp; Security:</span> <code>multitenancy.*</code> (Context, DataSource, Quota AOP), <code>security.*</code> (JWT, RBAC), <code>config.*</code>.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Dual Domains (700 Java):</span> <code>master.*</code> (SaaS Billing, AI, Leads) vs <code>tenant.*</code> (17 recruitment contexts) &amp; <code>messaging.*</code>.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Frontend (549 TS/React):</span> Mirrors <code>features/master</code> &amp; <code>features/tenant</code> with TanStack Query, Zustand &amp; Zod.
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 11</span>
</div>

---

# Class Diagram — Core Modules

<div class="sh-card mt-1 p-2.5">

```mermaid {scale: 0.63}
classDiagram
    direction LR
    class TenantInfo {
        +Long id
        +String code
        +String subdomain
        +String dbName
        +TenantStatus status
    }
    class Job {
        +Long id
        +String title
        +JobStatus status
        +JsonNode screeningConfig
        +JsonNode assessmentConfig
        +JsonNode interviewPolicy
    }
    class Candidate {
        +Long id
        +String email
        +String fullName
        +UserStatus status
    }
    class Application {
        +Long id
        +ApplicationStatus status
        +CvScreeningStatus cvStatus
        +Instant appliedAt
    }
    class Cv {
        +Long id
        +CvStatus status
        +String shareToken
        +JsonNode builderData
    }
    class MatchScore {
        +BigDecimal score
        +String algorithmVersion
        +JsonNode breakdownJson
    }
    class CandidateRanking {
        +BigDecimal overallScore
        +Integer rankPosition
        +String cohort
    }
    class Submission {
        +Long id
        +TestSubmissionStatus status
        +BigDecimal score
        +Integer proctorViolations
    }
    class AiInterview {
        +Long id
        +AiInterviewStatus status
        +BigDecimal overallScore
        +String screenRecordingUrl
    }

    TenantInfo ..> Job : "isolates via Separate DB"
    Job "1" --> "0..*" Application
    Candidate "1" --> "0..*" Application
    Candidate "1" --> "0..*" Cv
    Application "1" --> "0..1" Cv : "snapshot copy"
    Cv "1" --> "0..*" MatchScore
    Application "1" --> "0..1" CandidateRanking
    Application "1" --> "0..*" Submission
    Application "1" --> "0..*" AiInterview
```

</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 12</span>
</div>

---

# Database Design — Master DB (PostgreSQL + pgvector)

<div class="bg-white rounded-xl border border-slate-200 p-1.5 shadow-sm">
  <img src="/diagrams/erd-master.png" class="w-full max-h-[385px] object-contain mx-auto" alt="Master Database ERD PostgreSQL" />
</div>

<div class="grid grid-cols-3 gap-2 mt-2 text-[10.5px] leading-snug">
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">19 Tables + pgvector:</span> 41 Flyway migrations managing <code>tenants</code>, encrypted DB credentials &amp; provisioning.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">B2B SaaS &amp; Legal:</span> <code>subscription_plans</code>, <code>tenant_subscriptions</code>, <code>invoices</code>, Dropbox Sign <code>contracts</code> &amp; <code>master_consent_logs</code>.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">AI Governance &amp; Logs:</span> <code>ai_model_configs</code> (fallback chain), <code>ai_model_pricings</code>, <code>tenant_ai_usage_daily</code> &amp; <code>tenant_system_logs</code>.
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Master Database (PostgreSQL + pgvector)</span>
  <span>Slide 13A</span>
</div>

---

# Database Design — Tenant DB (Part 1: Core, CV, Ranking &amp; Hiring)

<div class="bg-white rounded-xl border border-slate-200 p-1.5 shadow-sm">
  <img src="/diagrams/erd-tenant-part1.png" class="w-full max-h-[385px] object-contain mx-auto" alt="Tenant Database ERD Part 1 — Core Recruitment, CV, Ranking & Hiring" />
</div>

<div class="grid grid-cols-3 gap-2 mt-2 text-[10.5px] leading-snug">
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Auth &amp; Company:</span> Physical split of <code>users</code> vs <code>candidates</code>, RBAC (<code>roles</code>/<code>role_permissions</code>), directory &amp; Gmail SMTP.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Jobs, CV &amp; GitHub:</span> <code>jobs</code>, <code>applications</code>, <code>cvs</code>, <code>cv_extractions</code>, <code>cv_analyses</code>, <code>github_analyses</code> &amp; <code>github_repo_caches</code>.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Matching &amp; Hiring:</span> <code>match_scores</code>, <code>gate_scores</code>, <code>candidate_rankings</code>, <code>recommendations</code>, <code>interviews</code>, <code>hiring_decisions</code> &amp; <code>offers</code>.
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Separate MySQL DB per Tenant (75 Tables · 98 FKs · 64 Flyway Migrations)</span>
  <span>Slide 13B</span>
</div>

---

# Database Design — Tenant DB (Part 2: Assessment, AI Interview &amp; Practice)

<div class="bg-white rounded-xl border border-slate-200 p-1.5 shadow-sm">
  <img src="/diagrams/erd-tenant-part2.png" class="w-full max-h-[385px] object-contain mx-auto" alt="Tenant Database ERD Part 2 — Assessment, Proctoring, AI Interview & Practice" />
</div>

<div class="grid grid-cols-3 gap-2 mt-2 text-[10.5px] leading-snug">
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Assessment &amp; Proctor:</span> <code>tests</code>, <code>questions</code>, <code>coding_problems</code>, <code>test_cases</code>, <code>submissions</code>, <code>coding_submissions</code> &amp; <code>proctor_reports</code>.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">AI Interview &amp; RAG:</span> <code>ai_interviews</code>, <code>ai_interview_process_runs</code>, <code>ai_questions</code>, <code>ai_answers</code>, <code>ai_feedbacks</code> &amp; <code>ai_interview_rag_audits</code>.
  </div>
  <div class="sh-card !py-1.5 !px-2.5">
    <span class="font-bold text-blue-700">Practice &amp; Isolation:</span> Isolated <code>practice_sessions</code>/<code>practice_answers</code>/<code>practice_feedbacks</code>; linked via FKs to <code>applications</code> &amp; <code>candidates</code>.
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Zero Cross-Tenant Leakage (No tenant_id column needed)</span>
  <span>Slide 13C</span>
</div>

---
layout: center
class: sh-section-slide text-center
---

<div class="text-xs uppercase tracking-[0.25em] opacity-80 mb-3">Part 4</div>

# Key Algorithms & AI Implementation

<p class="text-lg opacity-90 mt-2">
  CV Parsing & Screening · Candidate–Job Matching · Ranking & Recommendation · AI Interview & RAG · Technical Assessment
</p>

---

# AI-Powered CV Parsing & Screening Pipeline

<div class="sh-card !p-3.5 mt-1.5">
  <div class="flex items-center justify-between mb-2.5">
    <span class="text-[10px] font-bold uppercase tracking-wider text-blue-700">Asynchronous RabbitMQ Processing Pipeline (X-Tenant-ID Context)</span>
    <span class="text-[10px] font-mono font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">4 Async Workers + Fallback</span>
  </div>
  <div class="grid grid-cols-14 gap-1 items-stretch text-xs">
    <div class="col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="w-5 h-5 rounded-md bg-slate-700 text-white text-[10px] font-bold flex items-center justify-center">01</span>
          <span class="text-[9px] font-mono text-slate-500 bg-white border border-slate-200 px-1.5 py-0.5 rounded">INPUT</span>
        </div>
        <div class="font-bold text-slate-800 text-[11px] leading-tight">CV Upload / Builder</div>
      </div>
      <div class="text-[10px] text-slate-500 mt-1.5 leading-snug">PDF, DOCX, DOC · Snapshot copy</div>
    </div>
    <div class="col-span-1 flex items-center justify-center text-blue-400 font-bold text-base">→</div>
    <div class="col-span-2 bg-sky-50/70 border border-sky-200 rounded-xl p-2.5 flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="w-5 h-5 rounded-md bg-sky-600 text-white text-[10px] font-bold flex items-center justify-center">02</span>
          <span class="text-[9px] font-mono text-sky-700 bg-white border border-sky-200 px-1.5 py-0.5 rounded">cv.parse</span>
        </div>
        <div class="font-bold text-slate-800 text-[11px] leading-tight">Text Parsing</div>
      </div>
      <div class="text-[10px] text-slate-600 mt-1.5 leading-snug">PDFBox 3.0.3 · POI 5.3.0 · Scan check</div>
    </div>
    <div class="col-span-1 flex items-center justify-center text-blue-400 font-bold text-base">→</div>
    <div class="col-span-2 bg-blue-50/80 border border-blue-200 rounded-xl p-2.5 flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="w-5 h-5 rounded-md bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">03</span>
          <span class="text-[9px] font-mono text-blue-700 bg-white border border-blue-200 px-1.5 py-0.5 rounded">cv.extract</span>
        </div>
        <div class="font-bold text-slate-800 text-[11px] leading-tight">AI Extraction</div>
      </div>
      <div class="text-[10px] text-slate-600 mt-1.5 leading-snug">Gemini JSON + Heuristic fallback</div>
    </div>
    <div class="col-span-1 flex items-center justify-center text-indigo-400 font-bold text-base">→</div>
    <div class="col-span-2 bg-indigo-50/80 border border-indigo-200 rounded-xl p-2.5 flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="w-5 h-5 rounded-md bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center">04</span>
          <span class="text-[9px] font-mono text-indigo-700 bg-white border border-indigo-200 px-1.5 py-0.5 rounded">cv.analysis</span>
        </div>
        <div class="font-bold text-slate-800 text-[11px] leading-tight">Skill &amp; GitHub</div>
      </div>
      <div class="text-[10px] text-slate-600 mt-1.5 leading-snug">Taxonomy norm. &amp; repo authenticity</div>
    </div>
    <div class="col-span-1 flex items-center justify-center text-emerald-500 font-bold text-base">→</div>
    <div class="col-span-2 bg-emerald-50/80 border border-emerald-300 rounded-xl p-2.5 flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between mb-1.5">
          <span class="w-5 h-5 rounded-md bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">05</span>
          <span class="text-[9px] font-mono text-emerald-700 bg-white border border-emerald-200 px-1.5 py-0.5 rounded">cv.matching</span>
        </div>
        <div class="font-bold text-emerald-900 text-[11px] leading-tight">Hybrid Screening</div>
      </div>
      <div class="text-[10px] text-emerald-800/80 mt-1.5 leading-snug">Score · Formula Gate · Gemini Advisor</div>
    </div>
  </div>
</div>

<div class="grid grid-cols-3 gap-3 mt-3 text-xs">
  <div class="sh-card">
    <div class="font-bold text-blue-700 mb-1">Document Parsing & Safety</div>
    <ul class="text-slate-600 space-y-1 list-disc pl-3.5">
      <li><code>CvDocumentParser</code> extracts clean text & page count from PDF/DOC/DOCX.</li>
      <li>Detects likely image-only scans (<code>length &lt; 80 chars</code>) to prevent silent AI hallucination.</li>
      <li>Application creates an immutable <strong>CV snapshot copy</strong> for audit integrity.</li>
    </ul>
  </div>

  <div class="sh-card">
    <div class="font-bold text-blue-700 mb-1">Structured Extraction & GitHub</div>
    <ul class="text-slate-600 space-y-1 list-disc pl-3.5">
      <li>Extracts skills, experience duration, education, and project roles into structured JSON.</li>
      <li><code>GithubAnalysisService</code> verifies real commits, repo authenticity, and tech stack (cached in <code>github_repo_caches</code>, no source stored).</li>
    </ul>
  </div>

  <div class="sh-card">
    <div class="font-bold text-blue-700 mb-1">Resilience & AI Governance</div>
    <ul class="text-slate-600 space-y-1 list-disc pl-3.5">
      <li><strong>Cascade Fallback Chain:</strong> Auto-switches models on HTTP 429/503 with Redis cooldown TTL.</li>
      <li><strong>Heuristic Fallback:</strong> Deterministic parser guarantees pipeline continuity even if LLM APIs fail.</li>
    </ul>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 15</span>
</div>

---

# Candidate–Job Matching Algorithm (`hybrid-v1`)

<div class="grid grid-cols-12 gap-4 mt-2">
  <div class="col-span-7 space-y-3">
    <div class="sh-card">
      <h2 class="!text-sm !mb-1.5">Deterministic Hybrid Scoring Engine (<code>CvMatchingService</code>)</h2>
      <p class="text-xs text-slate-600 mb-2">
        Combines normalized skill taxonomy, set overlap, semantic hits, experience, and education into a transparent 0–100 breakdown:
      </p>
      <div class="bg-slate-50 rounded-lg p-2.5 border border-slate-200 text-sm text-center font-mono text-slate-800">
        Jaccard(C, J) = ( |C ∩ J| / |C ∪ J| ) × 100
      </div>
      <ul class="text-xs text-slate-600 space-y-1 list-disc pl-4 mt-2">
        <li><strong>Exact &amp; Partial Semantic Matches:</strong> Normalized via <code>SkillScoringService</code>; partial semantic hits weighted at <code>0.5x</code>.</li>
        <li><strong>Required vs Optional Skills:</strong> Tracks <code>matched</code>, <code>partialMatches</code>, <code>missing</code>, and critical <code>requiredMissing</code>.</li>
        <li><strong>Experience &amp; Education Fit:</strong> Compares extracted career months and degree level against job config.</li>
      </ul>
    </div>
  </div>

  <div class="col-span-5 space-y-3">
    <div class="sh-card-blue">
      <h2 class="!text-sm !text-blue-800 !mb-1.5">Guardrail: AI Advisor Cannot Override Hard Gates</h2>
      <ul class="text-xs text-slate-700 space-y-1.5 list-disc pl-4">
        <li><strong>Step 1 — Formula Gate:</strong> Knockout criteria (mandatory skills, min score threshold, min experience) evaluated deterministically.</li>
        <li><strong>Step 2 — Gemini Advisor:</strong> Generates human-readable screening explanation & pass/fail recommendation from the breakdown.</li>
        <li><strong>Safety Rule:</strong> Gemini <em>never</em> emits raw numeric scores and <em>cannot</em> overturn a failed formula gate.</li>
      </ul>
    </div>
    <div class="sh-card text-xs">
      <div class="font-bold text-slate-800 mb-1">Performance & Explainability</div>
      <p class="text-slate-600">Match breakdowns are persisted in <code>match_scores.breakdown_json</code> and cached in <strong>Redis</strong> (TTL 30m) with progressive i18n localization (EN/VI/JA).</p>
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 16</span>
</div>

---

# Candidate Ranking & Recommendation Engine

<div class="grid grid-cols-12 gap-4 mt-2">
  <div class="col-span-7 sh-card">
    <h2 class="!text-sm !mb-1.5">Multi-Component Ranking Formula (<code>RankingCalculator · rank-v1</code>)</h2>
    <p class="text-xs text-slate-600 mb-2">
      Configurable per-job weights (default: <strong>Skills 35%</strong> · <strong>Experience 15%</strong> · <strong>Assessment 30%</strong> · <strong>Interview 20%</strong>, total = 100%).
    </p>
    <div class="bg-slate-50 rounded-lg p-2.5 border border-slate-200 text-xs text-center font-mono text-slate-800">
      S<sub>overall</sub> = ( Σ<sub>i∈A</sub> w<sub>i</sub> · s<sub>i</sub> ) / ( Σ<sub>i∈A</sub> w<sub>i</sub> ) &nbsp;&nbsp;where A = { i | w<sub>i</sub> &gt; 0 ∧ s<sub>i</sub> ≠ null }
    </div>
    <ul class="text-xs text-slate-600 space-y-1.5 list-disc pl-4 mt-2.5">
      <li><strong>Dynamic Normalization:</strong> Candidates in earlier stages (e.g., before Interview) are fairly normalized over available weight <code>Σ w_i</code>.</li>
      <li><strong>Cohort-Based Ranking:</strong> Ranks are computed within matching availability cohorts (e.g., <code>skills+experience+assessment</code>) with tie-handling; <code>REJECTED / WITHDRAWN / HIRED</code> excluded.</li>
      <li><strong>Realtime Recompute:</strong> Triggered asynchronously via <code>RankingRecomputeWorker</code> and pushed over WebSocket.</li>
    </ul>
  </div>

  <div class="col-span-5 space-y-3">
    <div class="sh-card-blue">
      <h2 class="!text-sm !text-blue-800 !mb-1.5">Bidirectional Recommendation (<code>JobRecommendationService</code>)</h2>
      <ul class="text-xs text-slate-700 space-y-1.5 list-disc pl-4">
        <li><strong>Candidate → Jobs:</strong> Selects candidate's best primary CV profile and scores against all active <code>PUBLISHED</code> jobs.</li>
        <li><strong>Job → Candidates:</strong> Surfaces top-fit talent pool candidates for recruiters.</li>
        <li><strong>Indexed Persistence:</strong> Stored in <code>recommendations</code> with composite index <code>(subject_type, subject_id, target_type, score DESC)</code>.</li>
      </ul>
    </div>
    <div class="sh-card text-xs">
      <div class="font-bold text-slate-800 mb-1">Component Status Transparency</div>
      <div class="flex flex-wrap gap-1.5 mt-1">
        <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium">READY</span>
        <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-medium">MISSING</span>
        <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">DISABLED</span>
      </div>
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 17</span>
</div>

---

# AI Interview — Question Generation & RAG Evaluation

<div class="grid grid-cols-12 gap-3 mt-2">
  <div class="col-span-6 sh-card">
    <h2 class="!text-sm !mb-1.5">1. V2 Process State Machine &amp; Realtime Voice</h2>
    <ul class="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
      <li><strong>Anti-Leakage Engine (<code>AiInterviewProcessEngine</code>):</strong> Generates questions stage-by-stage (<code>PENDING → GENERATING → READY → IN_PROGRESS</code>); future-process questions are never exposed early.</li>
      <li><strong>Context-Aware Prompts:</strong> Tailors questions to Job Requirements, Candidate CV, and custom Rubric criteria.</li>
      <li><strong>Multimodal Interaction:</strong> Real-time WebSocket voice/chat (<code>INTERVIEW_STT</code> / <code>INTERVIEW_TTS</code>), speech metrics tracking, and Cloudinary screen recording.</li>
    </ul>
  </div>

  <div class="col-span-6 sh-card-blue">
    <h2 class="!text-sm !text-blue-800 !mb-1.5">2. Semantic RAG Verification (<code>InterviewRagService</code>)</h2>
    <p class="text-xs text-slate-700 mb-1.5">
      Verifies candidate answers against expected rubric key points using <strong>768-dim Embeddings</strong> &amp; <strong>Cosine Similarity</strong>:
    </p>
    <div class="bg-white/90 rounded-lg p-2 border border-blue-100 text-xs text-center font-mono text-slate-800">
      sim(a, b) = (a · b) / (‖a‖ · ‖b‖) ≥ τ &nbsp;&nbsp;(τ<sub>default</sub> = 0.65)
    </div>
    <ul class="text-xs text-slate-700 space-y-1 list-disc pl-4 mt-1.5">
      <li>Outputs <code>matchedKeyPoints</code>, <code>missingKeyPoints</code>, and <code>overallSemanticMatchPercentage</code>.</li>
      <li>Audited in <code>ai_interview_rag_audits</code> (Tenant V62) &amp; <code>pgvector</code> (Master V41) to ground LLM rubric scoring.</li>
    </ul>
  </div>
</div>

<div class="sh-card mt-3 py-2 px-3 flex items-center justify-between text-xs">
  <div class="font-semibold text-slate-700">Interview Lifecycle:</div>
  <div class="flex items-center gap-1.5 text-[11px] font-medium">
    <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700">CREATED</span> →
    <span class="px-2 py-0.5 rounded bg-violet-100 text-violet-800">GENERATING</span> →
    <span class="px-2 py-0.5 rounded bg-blue-100 text-blue-800">QUESTIONS_READY</span> →
    <span class="px-2 py-0.5 rounded bg-sky-100 text-sky-800">IN_PROGRESS</span> →
    <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800">SCORING</span> →
    <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">PASSED / FAILED</span>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 18</span>
</div>

---

# Technical Assessment & Code Evaluation

<div class="grid grid-cols-12 gap-4 mt-2">
  <div class="col-span-6 sh-card">
    <h2 class="!text-sm !mb-1.5">Multi-Format Exam &amp; Sandboxed Code Judge</h2>
    <ul class="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
      <li><strong>3 Question Types:</strong> MCQ (auto-locked &amp; instant score), Essay (AI rubric suggestion), and Coding Challenge (Monaco Editor).</li>
      <li><strong>5 Languages Supported (<code>CodingJudge</code>):</strong> Java (62), Python (71), JavaScript (63), SQL (82), C++ (54).</li>
      <li><strong>Strict Sandbox Isolation:</strong> Executable harness injection (<code v-pre>{{SOURCE}}</code>), CPU time limit, RAM cap, <code>enable_network = false</code>, max file size 1MB.</li>
      <li><strong>AI Question Bank:</strong> Recruiter-authored or AI-generated questions with difficulty, skill tags, and verified reference solutions.</li>
    </ul>
  </div>

  <div class="col-span-6 space-y-3">
    <div class="sh-card-blue">
      <h2 class="!text-sm !text-blue-800 !mb-1.5">Hybrid Coding Grading &amp; Auto-Settlement</h2>
      <ul class="text-xs text-slate-700 space-y-1 list-disc pl-4">
        <li><strong>90% Hidden Test Cases (configurable):</strong> Weighted execution pass rate in Judge0 / Local Runner.</li>
        <li><strong>10% AI Code Quality Review:</strong> Evaluates readability, edge-case handling, and complexity via <code>CODE_GRADING</code> model.</li>
        <li><strong>Auto-Grading Mode:</strong> Optionally auto-finalizes score, settles candidate stage, and dispatches result email.</li>
      </ul>
    </div>
    <div class="sh-card border-l-4 border-l-red-500">
      <h2 class="!text-sm !text-red-700 !mb-1">Hybrid Anti-Cheating Proctoring</h2>
      <p class="text-xs text-slate-600">Tracks tab switches, fullscreen exits, paste/device events (<code>ProctorRisk</code>), optional <strong>Strict Live Proctor</strong> (HR approval via Meet), and <strong>Screen Recording</strong>. High-risk submissions are held for HR manual review.</p>
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 19</span>
</div>

---
layout: center
class: sh-section-slide text-center
---

<div class="text-xs uppercase tracking-[0.25em] opacity-80 mb-3">Part 5</div>

# Implementation, Testing & Demonstration

<p class="text-lg opacity-90 mt-2">
  Testing Results · Quality Verification · Live System Demonstration
</p>

---

# Testing Results & Quality Verification

<div class="grid grid-cols-4 gap-3 mt-2">
  <div class="sh-card text-center">
    <div class="sh-kpi">145</div>
    <div class="text-xs font-semibold text-slate-700 mt-1">Backend Unit/Int Suites</div>
    <div class="text-[11px] text-slate-500">JUnit 5 + Mockito (700 Java files)</div>
  </div>
  <div class="sh-card text-center">
    <div class="sh-kpi">16</div>
    <div class="text-xs font-semibold text-slate-700 mt-1">Frontend Test Suites</div>
    <div class="text-[11px] text-slate-500">Browser &amp; Logic Tests (549 TS files)</div>
  </div>
  <div class="sh-card text-center">
    <div class="sh-kpi">620</div>
    <div class="text-xs font-semibold text-slate-700 mt-1">System Test Cases</div>
    <div class="text-[11px] text-slate-500">Report 5 v2.0 · 52 Features</div>
  </div>
  <div class="sh-card text-center">
    <div class="sh-kpi text-emerald-700">71.3%</div>
    <div class="text-xs font-semibold text-slate-700 mt-1">Passed (Report 5 v2.0)</div>
    <div class="text-[11px] text-slate-500">442 Passed · 95 Failed · 77 Pending</div>
  </div>
</div>

<div class="grid grid-cols-12 gap-4 mt-3">
  <div class="col-span-7 sh-card">
    <h2 class="!text-sm !mb-2">Testing Pyramid &amp; Coverage Highlights</h2>
    <table class="sh-table">
      <thead>
        <tr>
          <th>Test Layer</th>
          <th>Scope &amp; Tools</th>
          <th>Key Verified Areas</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="font-semibold text-slate-800">Unit &amp; Service</td>
          <td>JUnit 5, Mockito</td>
          <td>Multi-tenant isolation, <code>RankingCalculator</code>, <code>CvMatchingService</code>, <code>InterviewRagService</code>, <code>CodingJudge</code></td>
        </tr>
        <tr>
          <td class="font-semibold text-slate-800">Integration</td>
          <td>Spring Boot Test, Flyway</td>
          <td>Multi-DB switching, RabbitMQ job expiry &amp; tenant propagation, Billing/SePay &amp; Quota AOP</td>
        </tr>
        <tr>
          <td class="font-semibold text-slate-800">E2E / Browser</td>
          <td>Playwright / Browser Scripts</td>
          <td>Exam authoring, Candidate exam flow, Proctoring devices, AI Interview conversation stream</td>
        </tr>
        <tr>
          <td class="font-semibold text-slate-800">CI/CD Gate</td>
          <td>GitHub Actions (<code>ci.yml</code>)</td>
          <td>Automated Maven test + TypeScript/Vite build + Docker image deploy to GCP VPS</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="col-span-5 sh-card-blue flex flex-col justify-between">
    <div>
      <h2 class="!text-sm !text-blue-800 !mb-2">Report 5 v2.0 Breakdown</h2>
      <div class="space-y-2 text-xs">
        <div>
          <div class="flex justify-between mb-0.5"><span class="text-emerald-800 font-medium">Passed</span><strong>442 (71.3%)</strong></div>
          <div class="w-full h-2 bg-white rounded-full overflow-hidden"><div class="h-full bg-emerald-500" style="width:71.3%"></div></div>
        </div>
        <div>
          <div class="flex justify-between mb-0.5"><span class="text-red-700 font-medium">Failed (Fixing)</span><strong>95 (15.3%)</strong></div>
          <div class="w-full h-2 bg-white rounded-full overflow-hidden"><div class="h-full bg-red-500" style="width:15.3%"></div></div>
        </div>
        <div>
          <div class="flex justify-between mb-0.5"><span class="text-amber-700 font-medium">Pending / N/A</span><strong>83 (13.4%)</strong></div>
          <div class="w-full h-2 bg-white rounded-full overflow-hidden"><div class="h-full bg-amber-400" style="width:13.4%"></div></div>
        </div>
      </div>
    </div>
    <div class="text-[11px] text-amber-800 bg-white/80 rounded-lg p-2 border border-amber-200 mt-2">
      Update with final pre-defense re-test numbers once remaining defect fixes are closed.
    </div>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 22</span>
</div>

---

# System Demonstration (Live Walkthrough)

<div class="grid grid-cols-2 gap-4 mt-3">
  <div class="sh-card">
    <div class="flex items-center gap-2 mb-1.5">
      <span class="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">1</span>
      <h2 class="!text-sm !m-0">Master Portal &amp; Tenant Provisioning</h2>
    </div>
    <p class="text-xs text-slate-600">
      Show B2B Self-serve Checkout / Deal Wizard → Automated MySQL Database creation &amp; Flyway migration → AI Model Governance &amp; Platform Analytics (MRR/AI Usage).
    </p>
  </div>

  <div class="sh-card">
    <div class="flex items-center gap-2 mb-1.5">
      <span class="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">2</span>
      <h2 class="!text-sm !m-0">Recruiter Job, AI CV Screening &amp; Ranking</h2>
    </div>
    <p class="text-xs text-slate-600">
      Publish a Job with skill gates → Candidate applies via CV Upload / CV Builder → Live RabbitMQ AI screening breakdown, GitHub verification &amp; <code>rank-v1</code> cohort leaderboard.
    </p>
  </div>

  <div class="sh-card">
    <div class="flex items-center gap-2 mb-1.5">
      <span class="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">3</span>
      <h2 class="!text-sm !m-0">Technical Assessment &amp; AI Interview</h2>
    </div>
    <p class="text-xs text-slate-600">
      Candidate takes timed MCQ + Coding Challenge (Monaco + Judge0 sandbox + Proctoring) → Completes Voice/Chat AI Interview → View RAG semantic key-point audit &amp; rubric score.
    </p>
  </div>

  <div class="sh-card">
    <div class="flex items-center gap-2 mb-1.5">
      <span class="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">4</span>
      <h2 class="!text-sm !m-0">Hiring Decision, Notifications &amp; Mobile App</h2>
    </div>
    <p class="text-xs text-slate-600">
      Recruiter schedules Jitsi interview / issues Offer → Real-time WebSocket &amp; Email alerts → Candidate tracks application &amp; notifications on <code>smarthire-app</code> (Android APK).
    </p>
  </div>
</div>

<div class="sh-card-blue mt-4 flex items-center justify-between text-xs">
  <div>
    <strong class="text-blue-800">Demo Environment:</strong> Production GCP VPS / Local Docker Stack · Swagger API: <code>/swagger-ui.html</code>
  </div>
  <div class="font-mono text-blue-700 font-semibold">[Insert Live Demo URL / QR Code]</div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 23</span>
</div>

---
layout: center
class: sh-section-slide text-center
---

<div class="text-xs uppercase tracking-[0.25em] opacity-80 mb-3">Part 6</div>

# Conclusion & Future Work

<p class="text-lg opacity-90 mt-2">
  Achievements · Limitations · Future Improvements · Q&A
</p>

---

# Achievements, Limitations & Future Improvements

<div class="grid grid-cols-3 gap-4 mt-3">
  <div class="sh-card border-t-4 border-t-emerald-600">
    <h2 class="!text-sm !text-emerald-800 !mb-2">Key Achievements</h2>
    <ul class="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
      <li><strong>Enterprise Multi-Tenancy:</strong> Separate MySQL DB per tenant + PostgreSQL Master + Dual Flyway pipeline.</li>
      <li><strong>Explainable AI Pipeline:</strong> Hybrid CV Screening, GitHub authenticity, <code>rank-v1</code>, Coding Judge, and RAG-audited AI Interviews.</li>
      <li><strong>Full B2B SaaS Readiness:</strong> Subscriptions, VNPay/SePay/PayPal, Dropbox Sign e-contracts, AI cost metering, i18n (EN/VI/JA).</li>
      <li><strong>Production Engineering:</strong> 145 BE + 16 FE test suites, CI/CD to GCP VPS, companion Mobile APK.</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-amber-500">
    <h2 class="!text-sm !text-amber-800 !mb-2">Limitations</h2>
    <ul class="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
      <li><strong>Practice Interview:</strong> Candidate mock interview module (PRACT-01..03) still under development.</li>
      <li><strong>Scanned CV OCR:</strong> Image-based PDFs are flagged but not yet OCR-extracted.</li>
      <li><strong>Remaining Test Defects:</strong> Final closure of pending/failed edge-case tickets from Report 5 v2.0.</li>
      <li><strong>Infrastructure Scale:</strong> Single-host Docker Compose deployment limits elastic horizontal scaling.</li>
    </ul>
  </div>

  <div class="sh-card border-t-4 border-t-blue-600">
    <h2 class="!text-sm !text-blue-800 !mb-2">Future Improvements</h2>
    <ul class="text-xs text-slate-600 space-y-1.5 list-disc pl-4">
      <li><strong>Complete AI Practice Hub:</strong> Full mock interviews with personalized career coaching for candidates.</li>
      <li><strong>Vision/OCR Pipeline:</strong> Multimodal PDF OCR for scanned certificates and graphic CVs.</li>
      <li><strong>Enterprise Integrations:</strong> HRIS/Slack/MS Teams webhooks and SSO (SAML 2.0 / OIDC).</li>
      <li><strong>Cloud-Native Scaling:</strong> Migrate workers &amp; sandbox runners to Kubernetes with auto-scaling.</li>
    </ul>
  </div>
</div>

<div class="sh-footer">
  <span>SmartHire-AI · Capstone Project Defense</span>
  <span>Slide 24</span>
</div>

---
layout: center
class: sh-cover-slide text-center
---

<div class="flex flex-col items-center justify-center h-full">
  <img src="/logo-smarthire.png" class="h-12 mb-6 object-contain" alt="SmartHire-AI Logo" />
  <h1 class="!text-5xl !mb-3">Thank You &amp; Q&amp;A</h1>
  <p class="text-lg text-slate-600 max-w-xl mb-8">
    We appreciate your time and valuable feedback on <strong>SmartHire-AI</strong>.
  </p>

  <div class="grid grid-cols-3 gap-4 max-w-2xl w-full text-xs">
    <div class="sh-card">
      <div class="font-semibold text-blue-700 mb-0.5">Repository</div>
      <div class="text-slate-600 font-mono text-[11px]">github.com/hieupnh12/SmartHire-AI</div>
    </div>
    <div class="sh-card">
      <div class="font-semibold text-blue-700 mb-0.5">Architecture</div>
      <div class="text-slate-600">Separate DB per Tenant SaaS</div>
    </div>
    <div class="sh-card">
      <div class="font-semibold text-blue-700 mb-0.5">Team</div>
      <div class="text-slate-600">FPT University Da Nang · Group SA</div>
    </div>
  </div>
</div>

<!--
Cảm ơn quý thầy cô trong hội đồng đã lắng nghe. Nhóm xin phép bước vào phần hỏi đáp (Q&A).
-->
