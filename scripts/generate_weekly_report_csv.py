import csv
from pathlib import Path

# Weekly report data compiled directly from Git commit history of SmartHire-AI in English
weeks_data = [
    {
        "week_range": "06/07/2026-12/07/2026",
        "status_report": [
            ("1", "Initialize Git repository for SmartHire-AI and configure initial codebase", "Nguyen Minh Hieu", "Completed", "Created initial GitHub repository, configured main branch protection rules, assigned team member permissions, and established commit conventions."),
            ("2", "Conduct business requirements survey and research Enterprise AI SaaS recruitment architecture", "Whole Team", "Completed", "Identified enterprise hiring challenges, defined the 6-stage recruitment funnel, and evaluated technical feasibility of multi-tenant architecture."),
            ("3", "Assign project roles and architectural responsibilities among team members", "Nguyen Minh Hieu", "Completed", "Assigned core ownerships: Hieu (Leader, Intelligence, DevOps), Sinh (Multi-Tenant Core, Security, Auth), Tien (Candidate Domain, Job Application), Cuong (CV Screening, Matching), Loc (Assessment Engine, AI Interview).")
        ],
        "issues": [
            ("1", "Evaluate Multi-Tenant database isolation strategy (Shared DB vs. Separate DB per Tenant)", "Nguyen Nhat Sinh", "Resolved", "To ensure enterprise-grade data security and prevent cross-tenant data leakage, the team selected the Separate Database per Tenant strategy (PostgreSQL Master DB + MySQL Tenant DB per enterprise)."),
            ("2", "Establish project communication channels and task tracking workflow", "Nguyen Minh Hieu", "Resolved", "Set up Discord for weekly sprint meetings and GitHub Projects/Issues for tracking feature backlogs and milestones.")
        ],
        "next_week_plan": [
            ("1", "Design initial project skeleton for Spring Boot 3 Backend and React Vite Frontend", "Nguyen Minh Hieu", "09/08/2026", "Initialize project structure, configure Maven multi-module dependencies, Lombok, MapStruct, and TypeScript setup."),
            ("2", "Set up CI/CD pipeline on GitHub Actions for automated build and testing", "Nguyen Minh Hieu", "09/08/2026", "Configure GitHub Actions workflows to automatically trigger builds and run unit tests on push and pull requests."),
            ("3", "Research Dynamic Routing DataSource mechanism in Hibernate 6", "Nguyen Nhat Sinh", "09/08/2026", "Investigate Hibernate Multi-Tenancy connection routing based on ThreadLocal TenantContext.")
        ],
        "suggestions": [
            ("1", "Schedule weekly sprint review meetings every Sunday evening", "Nguyen Minh Hieu", "12/07/2026", "Agreed on fixed weekly sync sessions to review sprint deliverables and plan upcoming week workloads.")
        ]
    },
    {
        "week_range": "03/08/2026-09/08/2026",
        "status_report": [
            ("1", "Bootstrap Backend Java 21 / Spring Boot 3.3 and Frontend React 19 Vite projects", "Nguyen Minh Hieu", "Completed", "Set up base monorepo structure, integrated core Maven dependencies, Lombok, MapStruct, and configured TypeScript with Tailwind CSS."),
            ("2", "Configure CI/CD automation pipeline with GitHub Actions", "Nguyen Minh Hieu", "Completed", "Configured ci.yml workflow to automate linting, compilation, and unit test execution across frontend and backend modules on pull requests."),
            ("3", "Research Hibernate Dynamic Connection Provider for multi-tenant isolation", "Nguyen Nhat Sinh", "Completed", "Explored dynamic datasource routing via AbstractMultiTenantConnectionProvider and CurrentTenantIdentifierResolver.")
        ],
        "issues": [
            ("1", "Initial CI build duration on GitHub Actions was prolonged (~8 minutes)", "Nguyen Minh Hieu", "Resolved", "Implemented caching mechanisms for Maven .m2 repository and npm node_modules, reducing pipeline execution time down to 2.5 minutes."),
            ("2", "Ensure environment consistency across local developer machines", "Le Phuc Tien", "Resolved", "Authored SETUP_GUIDE.md standardizing required versions for JDK 21, Node.js 20+, and Docker Desktop.")
        ],
        "next_week_plan": [
            ("1", "Implement core Multi-Tenant Separate Database per Tenant engine", "Nguyen Nhat Sinh", "06/09/2026", "Integrate PostgreSQL Master DB and dynamic HikariCP connection pools for Tenant MySQL databases."),
            ("2", "Restructure backend packages into Master Domain vs. Tenant Domain", "Nguyen Minh Hieu", "06/09/2026", "Explicitly decouple platform SaaS landlord modules from enterprise tenant recruitment services."),
            ("3", "Configure Dual-Pipeline Database Migrations with Flyway", "Nguyen Nhat Sinh", "06/09/2026", "Separate Flyway migration scripts into db/migration/master and db/migration/tenant pipelines.")
        ],
        "suggestions": [
            ("1", "Enforce strict security policy prohibiting secrets and credentials from being committed to Git", "Nguyen Nhat Sinh", "09/08/2026", "Updated .gitignore to strictly exclude .env files, private keys, local certificates, and database password configs.")
        ]
    },
    {
        "week_range": "31/08/2026-06/09/2026",
        "status_report": [
            ("1", "Implement core Multi-Tenant Separate Database per Tenant engine", "Nguyen Nhat Sinh", "Completed", "Implemented DynamicMultiTenantConnectionProvider, CurrentTenantIdentifierResolverImpl, TenantContext ThreadLocal, and TenantWebInterceptor."),
            ("2", "Establish Dual-Pipeline Database Migration architecture using Flyway", "Nguyen Nhat Sinh", "Completed", "Segregated Flyway migrations into db/migration/master (PostgreSQL) and db/migration/tenant (MySQL) with independent schema history tables."),
            ("3", "Refactor backend package architecture and enforce coding style conventions", "Nguyen Minh Hieu", "Completed", "Standardized package structure across domain, multitenancy, master, tenant, messaging, and security; successfully merged PR #164.")
        ],
        "issues": [
            ("1", "Risk of TenantContext leakage across HTTP worker threads in thread pool", "Nguyen Nhat Sinh", "Resolved", "Enforced ThreadLocal.remove() inside try-finally block in TenantWebInterceptor.afterCompletion to guarantee thread hygiene."),
            ("2", "SQL syntax and dialect discrepancies between PostgreSQL (Master) and MySQL (Tenant)", "Nguyen Nhat Sinh", "Resolved", "Separated Hibernate dialect configurations and standardized migration SQL syntax specific to each database engine.")
        ],
        "next_week_plan": [
            ("1", "Standardize Enterprise PlantUML specification and UML class/sequence diagrams", "Nguyen Minh Hieu", "13/09/2026", "Create enterprise-uml-diagram skill and guideline for consistent architectural modeling."),
            ("2", "Refine 4-layer Package Diagram to prevent circular dependencies", "Nguyen Nhat Sinh", "13/09/2026", "Verify clean separation across Controllers, Services, Repositories, and Entities."),
            ("3", "Design baseline database schemas for Master Platform and Tenant Workspaces", "Nguyen Nhat Sinh", "13/09/2026", "Construct DDL scripts for TenantInfo, SubscriptionPlan, PlatformUser, User, and Role entities.")
        ],
        "suggestions": [
            ("1", "Standardize table and entity naming conventions in lowercase snake_case", "Nguyen Minh Hieu", "06/09/2026", "Ensured seamless case-sensitivity compatibility between Windows development machines and Linux Production servers.")
        ]
    },
    {
        "week_range": "07/09/2026-13/09/2026",
        "status_report": [
            ("1", "Establish Enterprise UML diagramming tooling and PlantUML standards", "Nguyen Minh Hieu", "Completed", "Developed enterprise-uml-diagram skill, configured standardized C4/Enterprise styling with clear visual hierarchy."),
            ("2", "Refine package structure and complete overall System Architecture Diagram", "Nguyen Minh Hieu", "Completed", "Constructed 4-layer Package Diagram (Controllers, Services, Repositories, Entities) and end-to-end System Architecture diagram."),
            ("3", "Design initial Master Platform and Tenant Workspace database schemas", "Nguyen Nhat Sinh", "Completed", "Designed schema for TenantInfo, SubscriptionPlan, and PlatformUser on Master DB, alongside User and Role entities on Tenant DB.")
        ],
        "issues": [
            ("1", "Local port collisions when running multi-database services simultaneously", "Nguyen Minh Hieu", "Resolved", "Created docker-compose.local.yml assigning dedicated port bindings for PostgreSQL (5432), MySQL (3306), Redis (6379), and RabbitMQ (5672)."),
            ("2", "Rendered UML diagram labels were pixelated when embedded in markdown documents", "Nguyen Minh Hieu", "Resolved", "Standardized diagram rendering to minimum 300 DPI with Arial typography and high-contrast color palette.")
        ],
        "next_week_plan": [
            ("1", "Develop Master SaaS Landing Page, Master Admin Auth, and Enterprise Consultation flow", "Nguyen Nhat Sinh", "20/09/2026", "Deliver landlord portal UI and enterprise sales inquiry intake form."),
            ("2", "Implement Google OAuth 2.0 Candidate Authentication and Tenant routing", "Nguyen Nhat Sinh, Nguyen Minh Hieu", "20/09/2026", "Provide one-click Google social login and multi-tenant subdomain resolution."),
            ("3", "Implement Company Profile and RBAC Employee Management for tenants", "Le Cong Cuong", "20/09/2026", "Enable recruiter accounts provisioning and granular role-permission assignments."),
            ("4", "Build Candidate Job Application and initial CV upload flow", "Le Phuc Tien", "20/09/2026", "Develop public job listing view, application form, and document upload handling."),
            ("5", "Configure Google Cloud VPS Production deployment environment", "Nguyen Minh Hieu", "20/09/2026", "Set up Nginx reverse proxy, production Docker Compose stack, and automated SSH deployment.")
        ],
        "suggestions": [
            ("1", "Require at least one peer code review approval before merging pull requests", "Nguyen Minh Hieu", "13/09/2026", "Enforced code quality gates as the team enters the high-velocity feature development phase.")
        ]
    },
    {
        "week_range": "14/09/2026-20/09/2026",
        "status_report": [
            ("1", "Deliver Master Landing Page, Admin Authentication & Enterprise Consultation flow", "Nguyen Nhat Sinh", "Completed", "Built SaaS landing page presenting subscription tiers, alongside Enterprise Consultation inquiry API and admin review panel."),
            ("2", "Implement Google OAuth 2.0 Candidate Auth & Tenant Routing Subdomain Resolver", "Nguyen Nhat Sinh, Nguyen Minh Hieu", "Completed", "Integrated Google Identity Services, issued JWT tokens with tenant_id claims, and set up dynamic routing for Recruiter/Candidate/Admin."),
            ("3", "Build Company Profile, Department Management & RBAC Employee Permissions", "Le Cong Cuong", "Completed", "Enabled enterprise profile branding, employee invitation workflows, and role assignment (RECRUITER / INTERVIEWER / ADMIN)."),
            ("4", "Develop Job Application flow and Candidate CV Document Storage", "Le Phuc Tien", "Completed", "Implemented job browsing interface, online application submission, and PDF/DOCX resume file upload processing."),
            ("5", "Configure Google Cloud VPS Production Deployment & Docker Compose Stack", "Nguyen Minh Hieu", "Completed", "Authored deploy-gcp.yml workflow, configured Nginx reverse proxy, wildcard subdomain routing, and automated Let's Encrypt SSL certificates."),
            ("6", "Specify Technical Assessment & AI Interview Architecture Specifications", "Le My Loc", "Completed", "Submitted technical specifications, data models, interaction flows, and UI mockups for technical testing and AI interview room.")
        ],
        "issues": [
            ("1", "Subdomain routing conflicts between tenant workspaces and master platform on Production", "Nguyen Minh Hieu", "Resolved", "Configured regex-based server_name directives in Nginx to dynamically extract tenant subdomains and inject the X-Tenant-ID header."),
            ("2", "Timezone offset discrepancy (UTC vs. GMT+7) affecting interview schedule timestamps", "Le Cong Cuong", "Resolved", "Standardized Jackson serializer with TimeZone.getTimeZone('Asia/Ho_Chi_Minh') and stored timestamps in standardized UTC format in DB.")
        ],
        "next_week_plan": [
            ("1", "Develop Technical Assessment module (JobTest, Question, Option, Submission, Answer)", "Le My Loc", "27/09/2026", "Build question bank management, test authoring tools, and candidate exam submission flow."),
            ("2", "Enhance Candidate CV Storage and inline Resume Preview capabilities", "Le Phuc Tien", "27/09/2026", "Provide in-browser PDF rendering and preliminary text parsing."),
            ("3", "Integrate RabbitMQ asynchronous workers for background Job & CV processing", "Nguyen Minh Hieu", "27/09/2026", "Offload compute-heavy CV parsing tasks to message queues to protect HTTP thread availability."),
            ("4", "Implement System Settings, AI Configuration, and Master Subscription Analytics", "Nguyen Nhat Sinh", "27/09/2026", "Support AI model selection (Gemini Flash/Pro), token throttling, and tier-based quota monitoring.")
        ],
        "suggestions": [
            ("1", "Require members to run mvn clean test and npm run build before submitting PRs", "Nguyen Minh Hieu", "20/09/2026", "Mitigated broken CI builds caused by minor TypeScript syntax errors or missing component imports.")
        ]
    },
    {
        "week_range": "21/09/2026-27/09/2026",
        "status_report": [
            ("1", "Develop Backend & Frontend for Technical Assessment Engine", "Le My Loc", "Completed", "Constructed REST APIs and UI for question banks, automated test generation for job postings, and candidate test taking view."),
            ("2", "Upgrade CV Document Storage and in-browser PDF Resume Preview", "Le Phuc Tien", "Completed", "Optimized resume upload endpoint, extracted metadata, and implemented responsive in-browser PDF document preview."),
            ("3", "Integrate RabbitMQ Async Message Workers for CV Screening and Background Jobs", "Nguyen Minh Hieu", "Completed", "Built JobPublisher and RabbitListener consumers with concurrency 3-10, injecting X-Tenant-ID headers into message properties."),
            ("4", "Implement System Settings, AI Model Configuration & SaaS Subscription Management", "Nguyen Nhat Sinh", "Completed", "Added configurable AI model selectors, token throttling, and plan quota management (STARTER, PROFESSIONAL, ENTERPRISE)."),
            ("5", "Develop Interview Scheduling view and preliminary candidate evaluation summary", "Le My Loc", "Completed", "Constructed recruiter interview timetable schedule view and aggregated applicant performance scores.")
        ],
        "issues": [
            ("1", "TypeScript compilation errors occurred following merge of shared recruiter/candidate components", "Nguyen Minh Hieu", "Resolved", "Centralized shared types and interfaces inside src/types directory and refactored conflicting imports."),
            ("2", "RabbitMQ background workers failed to resolve tenant context during asynchronous execution", "Nguyen Minh Hieu", "Resolved", "Introduced RabbitMQ MessagePostProcessor to automatically attach tenant headers and restore TenantContext at consumer worker.")
        ],
        "next_week_plan": [
            ("1", "Upgrade Assessment to v1.5 and scaffold AI Interview Room v1.3", "Le My Loc", "04/10/2026", "Incorporate voice interaction capabilities and automated rubric scoring."),
            ("2", "Implement SaaS Subscription Checkout Platform and Invoice Generation", "Nguyen Nhat Sinh", "04/10/2026", "Simulate VNPay/Stripe checkout flow with automatic tenant subscription provisioning."),
            ("3", "Refactor Recruiter Candidate Management into interactive Kanban Pipeline", "Le Phuc Tien", "04/10/2026", "Support drag-and-drop applicant transitions across recruitment funnel stages."),
            ("4", "Design AI Candidate-Job Matching algorithm for skill compatibility scoring", "Le Cong Cuong", "04/10/2026", "Apply Named Entity Recognition (NER) and weighted skill similarity scoring.")
        ],
        "suggestions": [
            ("1", "Enforce Google Stitch Design System visual tokens across all screens", "Nguyen Minh Hieu", "27/09/2026", "Standardized button dimensions, typography scale, and color palette defined in DESIGN.md to avoid visual inconsistencies.")
        ]
    },
    {
        "week_range": "28/09/2026-04/10/2026",
        "status_report": [
            ("1", "Upgrade Technical Assessment to v1.5 and develop AI Interview Room v1.3", "Le My Loc", "Completed", "Added timed exam sessions, real-time progress saving, and online interview room interface with guided AI questioning bot."),
            ("2", "Implement SaaS Subscription Checkout Platform & Billing Lifecycle", "Nguyen Nhat Sinh", "Completed", "Implemented plan tier selection, monthly/annual billing calculation, checkout invoice generation, and automated tenant activation."),
            ("3", "Build Recruiter Candidate Pipeline Management (Kanban Board UI)", "Le Phuc Tien", "Completed", "Delivered interactive Kanban board managing candidate lifecycle stages: Applied, Screening, Assessment, Interview, Offered."),
            ("4", "Build Candidate Profile Analytics & Match Score Detail Inspection Panel", "Nguyen Minh Hieu", "Completed", "Constructed breakdown drawer displaying overall match score, matched skills breakdown, and missing prerequisite skills."),
            ("5", "Implement Text Normalization and Baseline Keyword Scoring Algorithm", "Le Cong Cuong", "Completed", "Applied NFKC text normalization for Vietnamese, stop-word filtering, and keyword density matching against job requirements.")
        ],
        "issues": [
            ("1", "Out-of-memory (OOM) error during simultaneous frontend and backend Docker builds on VPS", "Nguyen Minh Hieu", "Resolved", "Decoupled multi-stage Docker build steps and configured 2GB swap space on the Google Cloud VPS instance."),
            ("2", "Candidates lost exam progress upon accidental browser page refresh", "Le My Loc", "Resolved", "Stored interim draft answers in LocalStorage with automatic background synchronization to backend every 30 seconds.")
        ],
        "next_week_plan": [
            ("1", "Develop online Resume Builder for candidates (CV Builder v1.0 & v1.1)", "Nguyen Minh Hieu", "11/10/2026", "Enable candidates to design professional ATS-friendly resumes directly within the web portal."),
            ("2", "Integrate Gemini AI Auto-Grading for open-ended assessment questions", "Nguyen Minh Hieu, Le My Loc", "11/10/2026", "Connect Gemini 3.5 API to grade essay responses against predefined rubrics and key points."),
            ("3", "Set up automated transactional email delivery via Gmail SMTP / SendGrid", "Le Cong Cuong", "11/10/2026", "Dispatch interview invitations, exam results, and application status update emails.")
        ],
        "suggestions": [
            ("1", "Rigorously audit multi-tenant data access boundaries across all tenant endpoints", "Nguyen Nhat Sinh", "04/10/2026", "Created dedicated integration test suites verifying recruiters cannot access records belonging to other tenants.")
        ]
    },
    {
        "week_range": "05/10/2026-11/10/2026",
        "status_report": [
            ("1", "Deliver Online CV Builder (v1.0 & v1.1) with Strict Ownership Authorization", "Nguyen Minh Hieu", "Completed", "Supported modern resume templates, print-ready PDF export, and secured edit access restricted to CV owners."),
            ("2", "Integrate Transactional Email Notification Service via Gmail SMTP", "Le Cong Cuong", "Completed", "Configured HTML email templates for test invitations, application status confirmations, and interview reminders."),
            ("3", "Develop AI Auto-Grading Engine for Technical Assessment Evaluations", "Nguyen Minh Hieu", "Completed", "Integrated Gemini 3.5 prompt pipeline evaluating candidate essays against standardized rubrics and scoring criteria."),
            ("4", "Enhance AI Interview Module with Real-Time Candidate Speech Transcription", "Le My Loc", "Completed", "Refined conversational dialogue pacing and persisted candidate interview transcripts into database.")
        ],
        "issues": [
            ("1", "Google SMTP service rejected automated email dispatch due to 2FA policy", "Le Cong Cuong", "Resolved", "Generated dedicated Google Workspace App Passwords and implemented asynchronous thread pool for email dispatch."),
            ("2", "PDF generation from CV Builder exhibited character corruption on Vietnamese Unicode fonts", "Nguyen Minh Hieu", "Resolved", "Embedded Roboto and Inter font binaries with complete UTF-8 charset support directly into PDF render canvas.")
        ],
        "next_week_plan": [
            ("1", "Upgrade AI Interview to v1.65 and Technical Assessment to v1.7", "Le My Loc", "18/10/2026", "Introduce competency radar chart evaluations and comprehensive post-interview feedback."),
            ("2", "Implement Personal Data Protection Compliance under Decree 13/2023/ND-CP", "Nguyen Nhat Sinh", "18/10/2026", "Implement click-wrap legal consent, electronic contract snapshots, and AI token quota metering."),
            ("3", "Integrate WebSocket STOMP broker for real-time in-app notifications", "Le Cong Cuong", "18/10/2026", "Deliver instant pop-up notifications upon candidate submission or test completion."),
            ("4", "Execute Midterm Automated Unit Test Suite v1.0 (500 Test Cases)", "Nguyen Minh Hieu", "18/10/2026", "Achieve minimum 80% coverage across core business services.")
        ],
        "suggestions": [
            ("1", "Compile formal Unit Test Report document following university assessment standards", "Nguyen Minh Hieu", "11/10/2026", "Assigned each team member to complete test cases for their owned architectural modules.")
        ]
    },
    {
        "week_range": "12/10/2026-18/10/2026",
        "status_report": [
            ("1", "Upgrade AI Interview to v1.65 & Technical Assessment to v1.7", "Le My Loc", "Completed", "Introduced 5-competency evaluation matrix, job skill scoring rubrics, and detailed post-interview summary reports."),
            ("2", "Deliver Electronic Contract Management, Decree 13 Compliance & AI Quota Metering", "Nguyen Nhat Sinh", "Completed", "Implemented click-wrap legal consent for personal data processing, legal party snapshot records, and AI token consumption limits."),
            ("3", "Integrate WebSocket Real-Time Notification System and Multi-Channel Alerts", "Le Cong Cuong", "Completed", "Configured STOMP WebSocket broker delivering instant alerts when candidates submit test answers or finish AI interviews."),
            ("4", "Develop and Execute Midterm Unit Test Suite v1.0 (500 Test Cases)", "Nguyen Minh Hieu", "Completed", "Implemented JUnit 5 tests covering 105 classes, 210 functions; exported SA_Test_Report_Filled_v1.0.csv (99.2% Pass Rate).")
        ],
        "issues": [
            ("1", "WebSocket connections intermittently dropped through Nginx reverse proxy", "Nguyen Minh Hieu", "Resolved", "Added proxy_set_header Upgrade $http_upgrade and Connection 'upgrade' directives to the /ws location block."),
            ("2", "Gemini API timeouts encountered when grading lengthy multi-question interview transcripts", "Le My Loc", "Resolved", "Partitioned interview transcript into independent question stages and implemented exponential backoff retries.")
        ],
        "next_week_plan": [
            ("1", "Integrate Multi-Platform Code Repository Analysis for Candidate CV Screening", "Le Phuc Tien", "25/10/2026", "Inspect candidate GitHub repositories for commit patterns, language usage, and code authenticity."),
            ("2", "Build Online Exam Proctoring and Anti-Cheating Surveillance Engine", "Le My Loc, Le Phuc Tien", "25/10/2026", "Monitor fullscreen exit, browser tab visibility changes, and webcam presence detection."),
            ("3", "Develop Department and Branch Office Management for Tenant Companies", "Le Cong Cuong", "25/10/2026", "Enable multi-office enterprise location management and organizational hierarchy.")
        ],
        "suggestions": [
            ("1", "Cache GitHub repository analysis results to prevent GitHub API rate limit throttling", "Le Phuc Tien", "18/10/2026", "Created GithubRepoCache table to avoid redundant analyses unless new commits are pushed.")
        ]
    },
    {
        "week_range": "19/10/2026-25/10/2026",
        "status_report": [
            ("1", "Implement Multi-Platform Code Repository Analysis (GitHub Evidence Analyzer)", "Le Phuc Tien", "Completed", "Extracted GitHub profile links from CVs, evaluated repository commit frequency, code structure, and hands-on developer experience."),
            ("2", "Build Online Exam Proctoring & Anti-Cheating Detection Mechanism", "Le My Loc", "Completed", "Detected fullscreen exits, browser tab switching (visibilitychange), and tracked violation counts with automated warnings."),
            ("3", "Develop Company Department Structure and Branch Office Location Management", "Le Cong Cuong", "Completed", "Added REST APIs and management UI allowing enterprise tenants to configure multiple working locations and departments."),
            ("4", "Upgrade Candidate Technical Assessment Interface (v1.75)", "Le My Loc", "Completed", "Designed distraction-free fullscreen test environment with countdown timer and real-time proctoring alerts.")
        ],
        "issues": [
            ("1", "GitHub API responded with HTTP 403 Rate Limit when analyzing multiple repositories", "Le Phuc Tien", "Resolved", "Configured rotating Personal Access Tokens and cached analyzed repository profiles in Redis and database."),
            ("2", "Browsers blocked Fullscreen API execution without explicit user interaction gesture", "Le My Loc", "Resolved", "Prompted candidates with explicit 'Start Assessment' confirmation modal to trigger Fullscreen API in compliance with W3C standards.")
        ],
        "next_week_plan": [
            ("1", "Integrate Docker Code Execution Sandbox for online live coding assessments", "Le My Loc", "01/11/2026", "Allow candidates to write, compile, and run code with hidden and public test cases directly in-browser."),
            ("2", "Build Proctor Device Verification Suite (Mic, Webcam, Screen Share Check)", "Le My Loc", "01/11/2026", "Verify audio input level, video feed, and browser permissions prior to exam entry."),
            ("3", "Optimize Production Docker Images and fine-tune resource utilization", "Nguyen Minh Hieu", "01/11/2026", "Reduce container image footprint and accelerate deployment startup latency.")
        ],
        "suggestions": [
            ("1", "Enforce strict security sandboxing for candidate code execution to prevent RCE vulnerabilities", "Le My Loc", "25/10/2026", "Restricted container CPU, memory allocations, and disabled outbound network access inside code sandbox containers.")
        ]
    },
    {
        "week_range": "26/10/2026-01/11/2026",
        "status_report": [
            ("1", "Upgrade Assessment to v1.76 with Integrated Docker Code Execution Sandbox", "Le My Loc", "Completed", "Integrated Monaco Editor supporting in-browser code compilation and testing for Python, Java, and JavaScript against test suites."),
            ("2", "Implement Comprehensive Exam Room Device Verification (Proctor Devices & Anti-Cheating)", "Le My Loc", "Completed", "Verified hardware device permissions prior to test entry and implemented automatic test disqualification upon exceeding violation thresholds."),
            ("3", "Optimize Docker Image Build & Deployment Pipeline for Backend and Frontend", "Nguyen Minh Hieu", "Completed", "Adopted multi-stage Docker builds, shrinking image size from 1.2GB down to 380MB, and updated deploy.yml workflow."),
            ("4", "Refine User Interface & Resolve React 19 Dependency Type Incompatibilities", "Le Cong Cuong", "Completed", "Resolved typing conflicts between React 19 and third-party UI libraries, standardizing design tokens across all views.")
        ],
        "issues": [
            ("1", "Candidate code submissions containing infinite loops caused sandbox containers to hang", "Le My Loc", "Resolved", "Configured strict 5-second execution timeout and capped memory consumption at 256MB per execution container."),
            ("2", "React Hook Form validation type mismatch when interacting with custom UI components", "Nguyen Minh Hieu", "Resolved", "Upgraded React Hook Form to compatible release and explicitly defined typed Zod schema resolvers.")
        ],
        "next_week_plan": [
            ("1", "Upgrade AI Interview Frontend to v1.85 with natural conversational pacing", "Le My Loc", "08/11/2026", "Improve conversational latency indicators, audio waveform visualizers, and question phase transitions."),
            ("2", "Standardize multi-channel Notification System and resolve SubmissionService conflicts", "Le Cong Cuong", "08/11/2026", "Unify all notifications via global toast store and merge submission processing logic."),
            ("3", "Benchmark and optimize Multi-Tenant HikariCP Connection Pools", "Nguyen Nhat Sinh", "08/11/2026", "Validate connection pool sizing and lifecycle handling across tenant databases under load.")
        ],
        "suggestions": [
            ("1", "Prohibit isolated local notice banners and mandate centralized toast system", "Nguyen Minh Hieu", "01/11/2026", "Added strict rule to AGENTS.md sections 4 and 7 requiring use of @/stores/toastStore across all pages.")
        ]
    },
    {
        "week_range": "02/11/2026-08/11/2026",
        "status_report": [
            ("1", "Upgrade AI Interview Frontend to v1.85 & Optimize Proctor Device Verification", "Le My Loc", "Completed", "Delivered modern interview room UI with microphone volume indicator, camera preview, and real-time connectivity status."),
            ("2", "Standardize Notification System & Resolve SubmissionService Merge Conflicts", "Le Cong Cuong", "Completed", "Consolidated test submission alerts, dispatched real-time notifications to recruiters, and successfully resolved code conflicts."),
            ("3", "Refine Candidate Device Pre-Check & Handle Network Disconnection Resiliency", "Le My Loc", "Completed", "Added auto-reconnect mechanism to prevent candidates from losing exam progress during transient network drops."),
            ("4", "Execute Multi-Tenant Database Connection Pool Stress Benchmark", "Nguyen Minh Hieu", "Completed", "Simulated 50 concurrent connections per tenant database, confirming zero connection leakage and stable latency.")
        ],
        "issues": [
            ("1", "Merge conflict between SubmissionService and useNotifications during cuong branch merge", "Le Cong Cuong", "Resolved", "Conducted technical sync meeting, cleanly decoupled test submission processing from notification dispatching."),
            ("2", "Mobile browser viewports distorted video feed aspect ratio in AI interview room", "Le My Loc", "Resolved", "Applied responsive CSS aspect-video utility and object-fit: cover styling on camera feed elements.")
        ],
        "next_week_plan": [
            ("1", "Finalize Technical Coding Assessment Sandbox in Production Docker Image", "Le Phuc Tien", "15/11/2026", "Install JDK 21, Python 3, and Node.js runtimes directly within the production container environment."),
            ("2", "Complete AI Interview Assessment Report & Candidate Ranking Engine (Rank-v1)", "Nguyen Minh Hieu", "15/11/2026", "Aggregate CV, assessment, and interview scores into comprehensive ranking board."),
            ("3", "Deliver Master SaaS Analytics Dashboard and executive platform metrics", "Nguyen Nhat Sinh", "15/11/2026", "Visualize Monthly Recurring Revenue (MRR), tenant growth curves, and AI token consumption.")
        ],
        "suggestions": [
            ("1", "Pre-install code execution runtimes in production Docker image for sandbox stability", "Le Phuc Tien", "08/11/2026", "Updated production Dockerfile to package JDK 21, Python 3, and Node.js dependencies.")
        ]
    },
    {
        "week_range": "09/11/2026-15/11/2026",
        "status_report": [
            ("1", "Configure Multi-Language Runtimes (JDK 21, Python 3, Node.js) in Production Docker", "Le Phuc Tien", "Completed", "Updated Dockerfile installing complete multi-language execution environments for live coding test grading."),
            ("2", "Finalize Candidate Coding Assessment & Comprehensive Test Grading Reports", "Le Phuc Tien", "Completed", "Implemented automated evaluation against public and hidden test cases with detailed execution reports for recruiters."),
            ("3", "Deliver AI Interview Report View with Competency Radar Chart Visualization", "Le My Loc", "Completed", "Rendered interactive 5-dimension Radar Chart assessing Technical Depth, Logical Thinking, Communication, Problem Solving, and Adaptability."),
            ("4", "Complete Master Analytics: Financial Cards, Annual Selector, and Operational Metrics", "Nguyen Nhat Sinh", "Completed", "Built executive analytics dashboard for platform admin monitoring SaaS revenue, active subscriptions, and system resource metrics."),
            ("5", "Conduct Comprehensive UI Polish according to Google Stitch Design Tokens", "Nguyen Minh Hieu", "Completed", "Audited all 48 features across Master and Tenant domains, ensuring typography, spacing, and brand identity consistency.")
        ],
        "issues": [
            ("1", "Code execution sandbox failed in production container due to missing python3 binary", "Le Phuc Tien", "Resolved", "Added apt-get install -y python3 nodejs default-jdk instructions to Dockerfile and verified execution."),
            ("2", "Japanese (JA) localized text overflowed container bounds on Master Analytics action buttons", "Nguyen Nhat Sinh", "Resolved", "Applied dynamic padding rules and configured text-truncation with hover tooltips for localized labels.")
        ],
        "next_week_plan": [
            ("1", "Package SmartHire Mobile Android APK and configure iOS permissions", "Nguyen Minh Hieu", "22/11/2026", "Provide direct QR code download popover on landing page and configure mobile audio/video permissions."),
            ("2", "Update Final Comprehensive Automated Test Report v2.0 (749 Tests)", "Nguyen Minh Hieu", "22/11/2026", "Expand test coverage to 749 automated test cases across unit, integration, and multi-tenant isolation suites."),
            ("3", "Author Capstone Graduation Defense Presentation Deck (27 Slides)", "Whole Team", "22/11/2026", "Build 27-slide presentation deck covering problem statement, architecture, AI innovation, and commercialization.")
        ],
        "suggestions": [
            ("1", "Conduct internal presentation rehearsal to calibrate timing to committee defense requirements", "Nguyen Minh Hieu", "15/11/2026", "Conducted dry-run demo session lasting 45 minutes to balance speaking allocations among members.")
        ]
    },
    {
        "week_range": "16/11/2026-22/11/2026",
        "status_report": [
            ("1", "Release SmartHire Mobile Android APK & Direct QR Code Download Popover", "Nguyen Minh Hieu", "Completed", "Provided mobile APK download popover with QR code, configured iOS camera/mic permissions, and integrated mobile CI build."),
            ("2", "Deliver Comprehensive Test Report v2.0 with 749 Automated Test Cases", "Nguyen Minh Hieu", "Completed", "Generated SmartHire_AI_Test_Report_v2.0.xlsx/csv with 749 tests passing at 100%, verifying Multi-Tenant isolation."),
            ("3", "Author 27-Slide Capstone Graduation Defense Deck (Slides.html & PPTX)", "Whole Team", "Completed", "Completed 27 presentation slides covering architecture, video demos, team ownership, evaluation metrics, and business strategy."),
            ("4", "Execute End-to-End Recruitment Funnel Integration Verification on Production", "Whole Team", "Completed", "Validated complete flow: Job Posting -> Application -> AI CV Screening -> Technical Test -> Code Sandbox -> AI Interview.")
        ],
        "issues": [
            ("1", "Android browser flagged downloaded APK binary with untrusted source security warning", "Nguyen Minh Hieu", "Resolved", "Added step-by-step installation instructions inside the download modal guiding users to trust third-party APK installations."),
            ("2", "Synchronize database migration V36 across all feature branches prior to final release", "Le My Loc", "Resolved", "Resolved V36 migration conflict regarding obsolete tax fields, ensuring clean migration executions on Master and Tenant DBs.")
        ],
        "next_week_plan": [
            ("1", "Conduct final system verification and performance readiness review for defense", "Whole Team", "29/11/2026", "Run full regression test suite and verify cloud infrastructure uptime at 99.9%."),
            ("2", "Finalize Project Weekly Reports and complete capstone hand-off documentation", "Nguyen Minh Hieu", "29/11/2026", "Audit all 15 weekly reports aligning with Git commits and institutional project standards.")
        ],
        "suggestions": [
            ("1", "Create production database backup snapshot and prepare seeded demo accounts for defense committee", "Nguyen Nhat Sinh", "22/11/2026", "Prepared automated database seed script generating realistic applicant profiles and test results for live demonstration.")
        ]
    },
    {
        "week_range": "23/11/2026-29/11/2026",
        "status_report": [
            ("1", "Conduct Final Regression Testing on AI Interview & Assessment Flows", "Le My Loc", "Completed", "Executed regression test suite on AiInterviewService and AssessmentFlowTest, validating stability across all dialogue stages."),
            ("2", "Audit and Finalize Project Weekly Reports (All 15 Weeks) from Git History", "Nguyen Minh Hieu", "Completed", "Compiled comprehensive 15-week project report, verifying commit history, member assignments, technical issues, and solutions."),
            ("3", "Audit Multi-Tenant Architecture Integrity & Monitor Production VPS Operations", "Nguyen Nhat Sinh", "Completed", "Monitored CPU, memory, HikariCP dynamic pools, and RabbitMQ queues on Google Cloud VPS, ensuring zero downtime for defense."),
            ("4", "Execute Final Graduation Capstone Defense Rehearsal", "Whole Team", "Completed", "Rehearsed 27-slide presentation deck, balanced speaker time limits (Tien, Cuong, Sinh, Hieu, Loc), and prepared Q&A responses.")
        ],
        "issues": [
            ("1", "Optimize AssessmentFlowTest execution runtime in automated CI pipeline", "Le My Loc", "Resolved", "Mocked external Gemini API endpoints in local integration tests, cutting total suite execution time down to under 15 seconds."),
            ("2", "Ensure cross-platform compatibility of Weekly Report spreadsheets across Excel and Google Sheets", "Nguyen Minh Hieu", "Resolved", "Encoded CSV files with UTF-8 BOM (utf-8-sig) and exported native openpyxl Excel workbooks with custom styles.")
        ],
        "next_week_plan": [
            ("1", "Deliver Capstone Graduation Defense Presentation before the Academic Committee", "Whole Team", "06/12/2026", "Present SmartHire-AI platform, demonstrate live AI CV screening, code sandbox, and AI interview capabilities."),
            ("2", "Archive codebase, release tags, and finalize project hand-off repository", "Nguyen Minh Hieu", "06/12/2026", "Tag final release v1.0.0 on GitHub and submit project artifacts to institutional repository.")
        ],
        "suggestions": [
            ("1", "Ensure all team members master technical explanations for Multi-Tenant architecture and AI Dual-Gate Verification", "Whole Team", "28/11/2026", "Thoroughly reviewed architectural slides (Slides 8-10, 15-18) to confidently address committee questions.")
        ]
    }
]

def generate_csv_text(data):
    lines = []
    for idx, week in enumerate(data):
        lines.append("PROJECT REPORT,,,,")
        lines.append("Group,SmartHire-AI,,,")
        lines.append(f"Week,{week['week_range']},,,")
        lines.append("I. Status Report,,,,")
        lines.append("#,Project Task,In-charge,Status,Notes (Work Item in Details)")
        for item in week["status_report"]:
            lines.append(f'{item[0]},"{item[1]}","{item[2]}",{item[3]},"{item[4]}"')
        lines.append(",,,,")
        lines.append("II. Project Issues,,,,")
        lines.append('#,Project Issue,Owner,Status,"Notes (Solution, Suggestion, etc.)"')
        for item in week["issues"]:
            lines.append(f'{item[0]},"{item[1]}","{item[2]}",{item[3]},"{item[4]}"')
        lines.append(",,,,")
        lines.append("III. Next Week Plan,,,,")
        lines.append('#,Project Work Item,In-charge,Deadline,"Notes (Task Details, etc.)"')
        for item in week["next_week_plan"]:
            lines.append(f'{item[0]},"{item[1]}","{item[2]}",{item[3]},"{item[4]}"')
        lines.append(",,,,")
        lines.append("IV. Other Project Masters/Suggestions,,,,")
        lines.append("#,Project Matter/Suggestions,Raised By,Date,Notes")
        for item in week["suggestions"]:
            lines.append(f'{item[0]},"{item[1]}","{item[2]}",{item[3]},"{item[4]}"')
        if idx < len(data) - 1:
            lines.append(",,,,")
            lines.append(",,,,")
    return "\r\n".join(lines) + "\r\n"

if __name__ == "__main__":
    csv_content = generate_csv_text(weeks_data)
    out_files = [
        Path("docs/PROJECT_WEEKLY_REPORT.csv"),
        Path("PROJECT_WEEKLY_REPORT.csv")
    ]
    for p in out_files:
        p.parent.mkdir(parents=True, exist_ok=True)
        with open(p, "w", encoding="utf-8-sig") as f:
            f.write(csv_content)
        print(f"Successfully generated {p} ({p.stat().st_size:,} bytes)")
