import { JobRecruitmentWorkspace } from "@/features/tenant/recruiter/jobs/components/JobRecruitmentWorkspace";
import { MasterRoute } from "@/app/guards/MasterRoute";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { RootRouteSwitcher } from "@/app/RootRouteSwitcher";
import { RouteSeoManager } from "@/app/RouteSeoManager";
import { LandingLayout } from "@/features/master/landing/components/LandingLayout";
import { SolutionsPage } from "@/features/master/landing/pages/SolutionsPage";
import { PreviewPage } from "@/features/master/landing/pages/PreviewPage";
import { RoiPage } from "@/features/master/landing/pages/RoiPage";
import { SecurityPage } from "@/features/master/landing/pages/SecurityPage";
import { PricingPage } from "@/features/master/landing/pages/PricingPage";
import { DemoRequestPage } from "@/features/master/landing/pages/DemoRequestPage";
import { getTenantIdFromSubdomain } from "@/lib/tenant";
import { FeatureRoute } from "@/app/guards/FeatureRoute";
import { RecruiterJobScopedFallbackRoute } from "@/features/tenant/recruiter/components/RecruiterJobScopedFallbackRoute";
import { RoleRoute } from "@/app/guards/RoleRoute";
import { TenantSubdomainGuard } from "@/app/guards/TenantSubdomainGuard";
import { RoleShell } from "@/app/layouts/RoleShell";
import { TenantOnboardPage } from "@/features/master/onboarding/pages/TenantOnboardPage";
import { B2bDealWizardPage } from "@/features/master/onboarding/pages/B2bDealWizardPage";
import { LoginPage } from "@/features/tenant/auth/pages/LoginPage";
import { RegisterPage } from "@/features/tenant/auth/pages/RegisterPage";
import { CandidateLoginPage } from "@/features/tenant/auth/pages/CandidateLoginPage";
import { OAuthCallbackPage } from "@/features/tenant/auth/pages/OAuthCallbackPage";
import { MasterLoginPage } from "@/features/master/auth/pages/MasterLoginPage";
import { MasterAdminLayout } from "@/features/master/shell/MasterAdminLayout";
import { DashboardPage } from "@/features/master/dashboard/pages/DashboardPage";
import { AnalyticsPage as MasterAnalyticsPage } from "@/features/master/analytics/pages/AnalyticsPage";
import { LeadsPage } from "@/features/master/leads/pages/LeadsPage";
import { TenantManagementPage } from "@/features/master/tenant-management/pages/TenantManagementPage";
import { ContractsPage } from "@/features/master/contract/pages/ContractsPage";
import { CreateContractPage } from "@/features/master/contract/pages/CreateContractPage";
import { CreateSubscriptionPlanPage } from "@/features/master/billing/pages/CreateSubscriptionPlanPage";
import { InvoicesPage } from "@/features/master/billing/pages/InvoicesPage";
import { CheckoutPage } from "@/features/master/billing/pages/CheckoutPage";
import { LegalDocumentsPage } from "@/features/master/landing/pages/LegalDocumentsPage";
import { CheckoutSuccessPage } from "@/features/master/billing/pages/CheckoutSuccessPage";
import { VnPayReturnPage } from "@/features/master/billing/pages/VnPayReturnPage";
import { BillingPage } from "@/features/master/billing/pages/BillingPage";
import { AuditLogsPage } from "@/features/master/system/pages/AuditLogsPage";
import { AiManagementPage } from "@/features/master/system/pages/AiManagementPage";
import { AccountPage as MasterAccountPage } from "@/features/master/account/pages/AccountPage";
import { TenantCareerPage } from "@/features/tenant/candidate/jobs/pages/TenantCareerPage";
import { SavedJobsPage } from "@/features/tenant/candidate/jobs/pages/SavedJobsPage";
import { CareerNavigationLayout } from "@/features/tenant/candidate/jobs/components/CareerNavigationLayout";
import { CvTemplatesPage } from "@/features/tenant/candidate/cv/pages/CvTemplatesPage";
import { SharedCvPage } from "@/features/tenant/candidate/cv/pages/SharedCvPage";
import { CvGuidePage } from "@/features/tenant/candidate/cv/pages/CvGuidePage";
import { CoverLetterGuidePage } from "@/features/tenant/candidate/cv/pages/CoverLetterGuidePage";
import { adminNav } from "@/features/tenant/admin/nav";
import { HomePage as TenantAdminHomePage } from "@/features/tenant/admin/overview/pages/HomePage";
import { CompanyProfilePage } from "@/features/tenant/admin/company/pages/CompanyProfilePage";
import { LandingPageEditorPage } from "@/features/tenant/admin/landing/pages/LandingPageEditorPage";
import { SystemPage } from "@/features/tenant/admin/system/pages/SystemPage";
import { AiSystemSettingsPage } from "@/features/tenant/admin/system/pages/AiSystemSettingsPage";
import { ThemeSystemSettingsPage } from "@/features/tenant/admin/system/pages/ThemeSystemSettingsPage";
import { UsersPage } from "@/features/tenant/admin/users/pages/UsersPage";
import { AccountPage as TenantAdminAccountPage } from "@/features/tenant/admin/account/pages/AccountPage";
import { AnalyticsPage } from "@/features/tenant/admin/analytics/pages/AnalyticsPage";
import { RecruitmentPage } from "@/features/tenant/admin/recruitment/pages/RecruitmentPage";
import { SubscriptionBillingPage } from "@/features/tenant/admin/billing/pages/SubscriptionBillingPage";
import { AcceptInvitationPage } from "@/features/tenant/auth/pages/AcceptInvitationPage";
import { PublicContractSigningPage } from "@/features/master/contract/pages/PublicContractSigningPage";
import { MyApplicationsPage } from "@/features/tenant/candidate/applications/pages/MyApplicationsPage";
import { ApplicationDetailPage } from "@/features/tenant/candidate/applications/pages/ApplicationDetailPage";
import { MyCvPage } from "@/features/tenant/candidate/cv/pages/MyCvPage";
import { CvBuilderPage } from "@/features/tenant/candidate/cv/pages/CvBuilderPage";
import { AssessmentsPage as CandidateAssessmentsPage } from "@/features/tenant/candidate/assessments/pages/AssessmentsPage";
import { AssessmentInvitationPage } from "@/features/tenant/candidate/assessments/pages/AssessmentInvitationPage";
import { TakeAssessmentPage } from "@/features/tenant/candidate/assessments/pages/TakeAssessmentPage";
import { CandidateAssessmentSamplePage } from "@/features/tenant/candidate/assessments/pages/CandidateAssessmentSamplePage";
import { InterviewsPage as CandidateInterviewsPage } from "@/features/tenant/candidate/interviews/pages/InterviewsPage";
import { AiInterviewRoomPage } from "@/features/tenant/candidate/interviews/pages/AiInterviewRoomPage";
import { ProctorCameraPage } from "@/features/tenant/candidate/interviews/pages/ProctorCameraPage";
import { HumanInterviewRoomPage } from "@/features/tenant/shared/humanInterview/HumanInterviewRoomPage";
import { SchedulesPage as CandidateSchedulesPage } from "@/features/tenant/candidate/schedules/pages/SchedulesPage";
import { InterviewSchedulesPage as CandidateInterviewSchedulesPage } from "@/features/tenant/candidate/schedules/pages/InterviewSchedulesPage";
import { NotificationsPage as CandidateNotificationsPage } from "@/features/tenant/candidate/notifications/pages/NotificationsPage";
import { CandidateAccountPage } from "@/features/tenant/candidate/account/pages/CandidateAccountPage";
import { CandidateLiveVoiceOrb } from "@/features/tenant/candidate/assistant/components/CandidateLiveVoiceOrb";
import { recruiterNav } from "@/features/tenant/recruiter/nav";
import { HomePage as RecruiterHomePage } from "@/features/tenant/recruiter/dashboard/pages/HomePage";
import { JobFormPage } from "@/features/tenant/recruiter/jobs/pages/JobFormPage";
import { JobDetailPage } from "@/features/tenant/recruiter/jobs/pages/JobDetailPage";
import { ApplicantsPage } from "@/features/tenant/recruiter/applicants/pages/ApplicantsPage";
import { ApplicantDetailPage } from "@/features/tenant/recruiter/applicants/pages/ApplicantDetailPage";
import { CvScreeningPage } from "@/features/tenant/recruiter/cv-screening/pages/CvScreeningPage";
import { CvDetailPage } from "@/features/tenant/recruiter/cv-screening/pages/CvDetailPage";
import { RankingPage } from "@/features/tenant/recruiter/matching/pages/MatchingPage";
import { RankingCandidateDetailPage } from "@/features/tenant/recruiter/matching/pages/RankingCandidateDetailPage";
import { PipelinePage } from "@/features/tenant/recruiter/pipeline/pages/PipelinePage";
import { AssessmentsPage as RecruiterAssessmentsPage } from "@/features/tenant/recruiter/assessments/pages/AssessmentsPage";
import { AssessmentDetailPage } from "@/features/tenant/recruiter/assessments/pages/AssessmentDetailPage";
import { AssessmentProctorHubPage } from "@/features/tenant/recruiter/assessments/pages/AssessmentProctorHubPage";
import { AssessmentSubmissionsPage } from "@/features/tenant/recruiter/assessments/pages/AssessmentSubmissionsPage";
import { AssessmentSubmissionDetailPage } from "@/features/tenant/recruiter/assessments/pages/AssessmentSubmissionDetailPage";
import { GeneralQuestionBankPage } from "@/features/tenant/recruiter/assessments/pages/GeneralQuestionBankPage";
import { GeneralQuestionEditorPage } from "@/features/tenant/recruiter/assessments/pages/GeneralQuestionEditorPage";
import { QuestionBankPage } from "@/features/tenant/recruiter/assessments/pages/QuestionBankPage";
import { ExcelQuestionTemplatePage } from "@/features/tenant/recruiter/assessments/pages/ExcelQuestionTemplatePage";
import { AssessmentCreationPage } from "@/features/tenant/recruiter/assessments/pages/AssessmentCreationPage";
import { ManualAssessmentCreationPage } from "@/features/tenant/recruiter/assessments/pages/ManualAssessmentCreationPage";
import { AiQuestionGeneratorPage } from "@/features/tenant/recruiter/assessments/pages/AiQuestionGeneratorPage";
import { InterviewsPage as RecruiterInterviewsPage } from "@/features/tenant/recruiter/interviews/pages/InterviewsPage";
import { InterviewSchedulePage } from "@/features/tenant/recruiter/interviews/pages/InterviewSchedulePage";
import { InterviewEvaluationPage } from "@/features/tenant/recruiter/interviews/pages/InterviewEvaluationPage";
import { AiInterviewsPage as RecruiterAiInterviewsPage } from "@/features/tenant/recruiter/interviews/pages/AiInterviewsPage";
import { AiInterviewDetailPage as RecruiterAiInterviewDetailPage } from "@/features/tenant/recruiter/interviews/pages/AiInterviewDetailPage";
import { ProctorHubPage } from "@/features/tenant/recruiter/interviews/pages/ProctorHubPage";
import { SchedulesPage as RecruiterSchedulesPage } from "@/features/tenant/recruiter/schedules/pages/SchedulesPage";
import { NotificationsPage as RecruiterNotificationsPage } from "@/features/tenant/recruiter/notifications/pages/NotificationsPage";
import { RecruiterAccountPage } from "@/features/tenant/recruiter/account/pages/RecruiterAccountPage";
import { RecruiterAnalyticsPage } from "@/features/tenant/recruiter/analytics/pages/RecruiterAnalyticsPage";
import { RolesPage } from "@/features/tenant/admin/roles/pages/RolesPage";
import { AssignmentsPage } from "@/features/tenant/admin/assignments/pages/AssignmentsPage";

function LegacyTenantAdminRedirect() {
  const location = useLocation();
  const suffix = location.pathname.slice("/tenant/admin".length);

  return (
    <Navigate
      to={`/internal/admin${suffix}${location.search}${location.hash}`}
      replace
    />
  );
}

function ShortCandidateRedirect() {
  const location = useLocation();
  const suffix = location.pathname.slice("/candidate".length);
  const target = suffix && suffix !== "/jobs" ? suffix : suffix === "/jobs" ? "/jobs" : "/career";

  return <Navigate to={`${target}${location.search}${location.hash}`} replace />;
}
function PublicMarketingRoute({ children }: { children: React.ReactNode }) {
  const tenantId = getTenantIdFromSubdomain();
  if (tenantId) {
    return <Navigate to="/career" replace />;
  }
  return <LandingLayout>{children}</LandingLayout>;
}

export function AppRouter() {
  return (
    <>
      <RouteSeoManager />
      <CandidateLiveVoiceOrb />
      <Routes>
      <Route path="/" element={<RootRouteSwitcher />} />
      <Route path="/solutions" element={<PublicMarketingRoute><SolutionsPage /></PublicMarketingRoute>} />
      <Route path="/preview" element={<PublicMarketingRoute><PreviewPage /></PublicMarketingRoute>} />
      <Route path="/roi" element={<PublicMarketingRoute><RoiPage /></PublicMarketingRoute>} />
      <Route path="/value" element={<Navigate to="/roi" replace />} />
      <Route path="/security" element={<PublicMarketingRoute><SecurityPage /></PublicMarketingRoute>} />
      <Route path="/pricing" element={<PublicMarketingRoute><PricingPage /></PublicMarketingRoute>} />
      <Route path="/packages" element={<Navigate to="/pricing" replace />} />
      <Route path="/demo" element={<DemoRequestPage />} />
      <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
      <Route path="/checkout" element={<CheckoutPage />} />
      <Route path="/checkout/:planCode" element={<CheckoutPage />} />
      <Route path="/checkout/success" element={<CheckoutSuccessPage />} />
      <Route path="/checkout/vnpay-return" element={<VnPayReturnPage />} />
      <Route path="/terms" element={<LegalDocumentsPage />} />
      <Route path="/privacy" element={<LegalDocumentsPage />} />

      <Route path="/contracts/sign/:token" element={<PublicContractSigningPage />} />
      <Route path="/contracts/view/:token" element={<PublicContractSigningPage />} />

      <Route element={<TenantSubdomainGuard />}>
      <Route path="/career" element={<TenantCareerPage />} />
      <Route path="/jobs" element={<TenantCareerPage />} />
      <Route path="/jobs/:jobId" element={<TenantCareerPage />} />
      <Route element={<CareerNavigationLayout />}>
        <Route path="/cv-templates" element={<CvTemplatesPage />} />
        <Route path="/cv/share/:token" element={<SharedCvPage />} />
        <Route path="/cv-guide" element={<CvGuidePage />} />
        <Route path="/cover-letter-guide" element={<CoverLetterGuidePage />} />
        <Route path="/assessments/sample" element={<CandidateAssessmentSamplePage />} />
      </Route>
      <Route element={<RoleRoute workspaces={["CANDIDATE"]} authRequired />}>
        <Route element={<CareerNavigationLayout />}>
          <Route path="/cv" element={<MyCvPage />} />
          <Route path="/cv/builder" element={<CvBuilderPage />} />
          <Route path="/cv/builder/:cvId" element={<CvBuilderPage />} />
        </Route>
      </Route>
      <Route path="/candidate/login" element={<Navigate to="/login" replace />} />
      <Route path="/candidate/*" element={<ShortCandidateRedirect />} />
      <Route path="/internal/login" element={<LoginPage />} />
      <Route path="/login" element={<CandidateLoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/invite/accept" element={<AcceptInvitationPage />} />
      <Route path="/proctor-camera/:id" element={<ProctorCameraPage />} />

      <Route element={<RoleRoute workspaces={["CANDIDATE"]} authRequired />}>
        <Route element={<CareerNavigationLayout />}>
          <Route path="/saved-jobs" element={<SavedJobsPage />} />
          <Route path="/applications" element={<MyApplicationsPage />} />
          <Route path="/applications/:id" element={<ApplicationDetailPage />} />
          <Route path="/assessments" element={<CandidateAssessmentsPage />} />
          <Route path="/assessments/sample" element={<CandidateAssessmentSamplePage />} />
          <Route path="/assessments/:testId/invite" element={<AssessmentInvitationPage />} />
          <Route path="/interviews" element={<CandidateInterviewsPage />} />
          <Route path="/practice" element={<Navigate to="/interviews" replace />} />
          <Route path="/schedules" element={<CandidateSchedulesPage />} />
          <Route path="/interview-schedules" element={<CandidateInterviewSchedulesPage />} />
          <Route path="/notifications" element={<CandidateNotificationsPage />} />
          <Route path="/account" element={<CandidateAccountPage />} />
        </Route>
        {/* Immersive exam room — no career chrome / no leave until submit */}
        <Route path="/assessments/:submissionId/take" element={<TakeAssessmentPage />} />
        <Route path="/interviews/:id" element={<AiInterviewRoomPage />} />
      </Route>

      <Route element={<RoleRoute workspaces={["CANDIDATE", "RECRUITER", "ADMIN"]} authRequired />}>
        <Route path="/meet/human/:interviewId" element={<HumanInterviewRoomPage />} />
      </Route>

      <Route element={<RoleRoute workspaces={["RECRUITER", "ADMIN"]} />}>
        <Route
          path="/recruiter"
          element={
            <RoleShell
              brandKey="roles.recruiter"
              basePath="/recruiter"
              links={recruiterNav}
            />
          }
        >
          <Route element={<FeatureRoute feature="DASHBOARD" />}>
            <Route index element={<RecruiterHomePage />} />
          </Route>
          <Route element={<FeatureRoute feature="JOBS" />}>
            <Route path="jobs" element={<Navigate to="/recruiter" replace />} />
            <Route path="jobs/new" element={<JobFormPage />} />
            <Route path="jobs/create" element={<Navigate to="/recruiter/jobs/new" replace />} />
            <Route path="jobs/:id" element={<JobDetailPage />} />
            <Route path="jobs/:id/edit" element={<JobFormPage />} />
          </Route>
          <Route element={<FeatureRoute feature="APPLICANTS" />}>
            <Route path="jobs/:id/applicants" element={<ApplicantsPage />} />
            <Route path="jobs/:id/applicants/:applicationId" element={<ApplicantDetailPage />} />
            <Route path="applicants" element={<RecruiterJobScopedFallbackRoute subpath="applicants" />} />
          </Route>
          <Route element={<FeatureRoute feature="CV_SCREENING" />}>
            <Route path="jobs/:id/cvs" element={<CvScreeningPage />} />
            <Route path="jobs/:id/cvs/:cvId" element={<CvDetailPage />} />
            <Route path="cvs" element={<RecruiterJobScopedFallbackRoute subpath="cvs" />} />
            <Route path="cv-screening" element={<RecruiterJobScopedFallbackRoute subpath="cvs" />} />
          </Route>
          <Route element={<FeatureRoute feature="RANKING" />}>
            <Route path="jobs/:id/rank" element={<RankingPage />} />
            <Route path="jobs/:id/rank/:applicationId" element={<RankingCandidateDetailPage />} />
            <Route path="rank" element={<RecruiterJobScopedFallbackRoute subpath="rank" />} />
            <Route path="ranking" element={<RecruiterJobScopedFallbackRoute subpath="rank" />} />
            <Route path="matching" element={<RecruiterJobScopedFallbackRoute subpath="rank" />} />
          </Route>
          <Route element={<FeatureRoute feature="PIPELINE" />}>
            <Route path="jobs/:id/pipeline" element={<PipelinePage />} />
            <Route path="pipeline" element={<RecruiterJobScopedFallbackRoute subpath="pipeline" />} />
          </Route>
          <Route element={<FeatureRoute feature="ANALYTICS" />}>
            <Route path="jobs/:id/analytics" element={<RecruiterAnalyticsPage />} />
            <Route path="analytics" element={<RecruiterJobScopedFallbackRoute subpath="analytics" />} />
          </Route>
          {/* The general bank is a local UI preview; job assessments retain their feature guard. */}
          <Route path="question-bank" element={<GeneralQuestionBankPage />} />
          <Route path="question-bank/new" element={<GeneralQuestionEditorPage />} />
          <Route path="question-bank/:questionId/edit" element={<GeneralQuestionEditorPage />} />
          <Route path="question-bank/ai-generator" element={<AiQuestionGeneratorPage />} />
          <Route path="questions" element={<Navigate to="/recruiter/question-bank" replace />} />
          <Route path="assessments/question-bank" element={<Navigate to="/recruiter/question-bank" replace />} />
          <Route element={<FeatureRoute feature="ASSESSMENTS" />}>
            <Route path="jobs/:id/assessments" element={<JobRecruitmentWorkspace><RecruiterAssessmentsPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/new" element={<JobRecruitmentWorkspace><AssessmentCreationPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/manual-new" element={<JobRecruitmentWorkspace><ManualAssessmentCreationPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/submissions" element={<JobRecruitmentWorkspace><AssessmentSubmissionsPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/proctor-hub" element={<JobRecruitmentWorkspace><AssessmentProctorHubPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/submissions/:submissionId" element={<JobRecruitmentWorkspace><AssessmentSubmissionDetailPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/:assessmentId" element={<JobRecruitmentWorkspace><AssessmentDetailPage /></JobRecruitmentWorkspace>} />
            <Route path="assessments" element={<RecruiterJobScopedFallbackRoute subpath="assessments" />} />
            <Route path="assessments/new" element={<RecruiterJobScopedFallbackRoute subpath="assessments/new" />} />
            <Route path="jobs/:id/assessments/question-bank" element={<JobRecruitmentWorkspace><QuestionBankPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/ai-generator" element={<JobRecruitmentWorkspace><AiQuestionGeneratorPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/assessments/excel-template" element={<JobRecruitmentWorkspace><ExcelQuestionTemplatePage /></JobRecruitmentWorkspace>} />
            <Route path="assessments/excel-template" element={<Navigate to="/recruiter" replace />} />
            <Route path="assessments/ai-generator" element={<Navigate to="/recruiter/question-bank/ai-generator" replace />} />
            <Route path="assessments/:id" element={<Navigate to="/recruiter" replace />} />
          </Route>
          <Route element={<FeatureRoute feature="AI_INTERVIEWS" />}>
            <Route path="jobs/:id/ai-interviews" element={<JobRecruitmentWorkspace><RecruiterAiInterviewsPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/ai-interviews/proctor-hub" element={<JobRecruitmentWorkspace><ProctorHubPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/ai-interviews/:interviewId" element={<JobRecruitmentWorkspace><RecruiterAiInterviewDetailPage /></JobRecruitmentWorkspace>} />
            <Route path="ai-interviews" element={<RecruiterJobScopedFallbackRoute subpath="ai-interviews" />} />
          </Route>
          <Route element={<FeatureRoute feature="INTERVIEWS" />}>
            <Route path="jobs/:id/interviews" element={<JobRecruitmentWorkspace><RecruiterInterviewsPage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/interviews/new" element={<JobRecruitmentWorkspace><InterviewSchedulePage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/interviews/:interviewId/edit" element={<JobRecruitmentWorkspace><InterviewSchedulePage /></JobRecruitmentWorkspace>} />
            <Route path="jobs/:id/interviews/:interviewId/evaluation" element={<JobRecruitmentWorkspace><InterviewEvaluationPage /></JobRecruitmentWorkspace>} />
            <Route path="interviews" element={<RecruiterJobScopedFallbackRoute subpath="interviews" />} />
          </Route>
          <Route element={<FeatureRoute feature="SCHEDULES" />}>
            <Route path="jobs/:id/schedules" element={<RecruiterSchedulesPage />} />
            <Route path="schedules" element={<RecruiterSchedulesPage />} />
          </Route>
          <Route element={<FeatureRoute feature="NOTIFICATIONS" />}>
            <Route path="jobs/:id/notifications" element={<RecruiterNotificationsPage />} />
            <Route path="notifications" element={<RecruiterNotificationsPage />} />
          </Route>
          <Route path="account" element={<RecruiterAccountPage />} />
        </Route>
      </Route>

      <Route element={<RoleRoute workspaces={["ADMIN"]} />}>
        <Route
          path="/internal/admin"
          element={
            <RoleShell brandKey="roles.admin" basePath="/internal/admin" links={adminNav} />
          }
        >
          <Route index element={<TenantAdminHomePage />} />
          <Route path="company" element={<CompanyProfilePage />} />
          <Route path="landing-page" element={<LandingPageEditorPage />} />
          <Route path="subscription" element={<Navigate to="/internal/admin/billing" replace />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="roles" element={<RolesPage />} />
          <Route path="recruiter-assignments" element={<AssignmentsPage />} />
          <Route path="recruitment" element={<RecruitmentPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="billing" element={<SubscriptionBillingPage />} />
          <Route path="system" element={<SystemPage />} />
          <Route path="system/ai" element={<AiSystemSettingsPage />} />
          <Route path="system/theme" element={<ThemeSystemSettingsPage />} />
          <Route path="account" element={<TenantAdminAccountPage />} />
        </Route>
      </Route>
      <Route path="/tenant/admin/*" element={<LegacyTenantAdminRedirect />} />
      </Route>

      <Route element={<MasterRoute />}>
        <Route path="/onboard" element={<TenantOnboardPage />} />
        <Route path="/admin" element={<MasterAdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="tenants/create" element={<B2bDealWizardPage />} />
          <Route path="deals" element={<B2bDealWizardPage />} />
          <Route path="analytics" element={<Navigate to="/admin/analytics/overview" replace />} />
          <Route path="analytics/:tab" element={<MasterAnalyticsPage />} />
          <Route path="leads" element={<LeadsPage />} />
          <Route path="tenants" element={<Navigate to="/admin/tenants/directory" replace />} />
          <Route path="tenants/:section" element={<TenantManagementPage />} />
          <Route path="contracts" element={<ContractsPage />} />
          <Route path="contracts/create" element={<CreateContractPage />} />
          <Route path="invoices" element={<InvoicesPage />} />
          <Route path="subscriptions" element={<Navigate to="/admin/subscriptions/plans" replace />} />
          <Route path="subscriptions/create" element={<CreateSubscriptionPlanPage />} />
          <Route path="subscriptions/:section" element={<BillingPage />} />
          <Route path="system/logs" element={<AuditLogsPage />} />
          <Route path="system/ai-usage" element={<Navigate to="/admin/analytics/ai" replace />} />
          <Route path="system/ai-quotas" element={<AiManagementPage />} />
          <Route path="system/ai-config" element={<AiManagementPage />} />
          <Route path="account" element={<MasterAccountPage />} />
          <Route path="account/profile" element={<Navigate to="/admin/account?tab=profile" replace />} />
          <Route path="account/security" element={<Navigate to="/admin/account?tab=security" replace />} />
          <Route path="account/accessibility" element={<Navigate to="/admin/account?tab=accessibility" replace />} />
          <Route path="account/notifications" element={<Navigate to="/admin/account?tab=notifications" replace />} />
        </Route>
      </Route>
      <Route path="/admin/login" element={<MasterLoginPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
