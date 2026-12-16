package com.smarthire.tenant.interview.service;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.redis.RedisService;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.domain.enums.*;
import com.smarthire.domain.tenant.entity.*;
import com.smarthire.domain.tenant.repository.*;
import com.smarthire.multitenancy.context.TenantContext;
import com.smarthire.multitenancy.service.TenantPublicUrlService;
import com.smarthire.tenant.applicant.service.ApplicantService;
import com.smarthire.tenant.applicant.service.ApplicationClosureService;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.job.service.JobAccess;
import com.smarthire.tenant.interview.dto.HumanInterviewModels.*;
import com.smarthire.tenant.interview.mapper.HumanInterviewMapper;
import java.math.*;
import java.net.URI;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
@Service
@Transactional
public class InterviewService {
    private static final String PREFIX = "HUMAN_";
    private static final List<ScheduleStatus> ACTIVE = List.of(ScheduleStatus.PROPOSED, ScheduleStatus.CONFIRMED, ScheduleStatus.RESCHEDULE_REQUESTED);
    private final InterviewRepository interviews;
    private final InterviewScheduleRepository schedules;
    private final InterviewParticipantRepository participants;
    private final InterviewEvaluationRepository evaluations;
    private final ApplicationRepository applications;
    private final AiInterviewRepository aiInterviews;
    private final RankingDataRepository rankingData;
    private final JobRepository jobs;
    private final UserRepository users;
    private final CandidateRepository candidates;
    private final CvAccess access;
    private final JobAccess jobAccess;
    private final HumanInterviewMapper mapper;
    private final ObjectMapper json;
    private final HumanInterviewNotificationService notifications;
    private final ApplicantService applicants;
    private final ObjectProvider<TenantPublicUrlService> publicUrls;
    private final FileStorageService storage;
    @Autowired(required = false)
    private RedisService roomRedis;
    @Autowired(required = false)
    private com.smarthire.tenant.workflow.service.RecruitmentWorkflowService workflow;
    private final java.util.concurrent.ConcurrentHashMap<String, RoomPeerView> localRoomPeers = new java.util.concurrent.ConcurrentHashMap<>();

    public InterviewService(
            InterviewRepository interviews,
            InterviewScheduleRepository schedules,
            InterviewParticipantRepository participants,
            InterviewEvaluationRepository evaluations,
            ApplicationRepository applications,
            AiInterviewRepository aiInterviews,
            RankingDataRepository rankingData,
            JobRepository jobs,
            UserRepository users,
            CvAccess access,
            JobAccess jobAccess,
            HumanInterviewMapper mapper,
            ObjectMapper json,
            HumanInterviewNotificationService notifications) {
        this(interviews, schedules, participants, evaluations, applications, aiInterviews, rankingData, jobs, users, null, access, jobAccess, mapper, json, notifications, null, null, null);
    }

    @Autowired
    public InterviewService(
            InterviewRepository interviews,
            InterviewScheduleRepository schedules,
            InterviewParticipantRepository participants,
            InterviewEvaluationRepository evaluations,
            ApplicationRepository applications,
            AiInterviewRepository aiInterviews,
            RankingDataRepository rankingData,
            JobRepository jobs,
            UserRepository users,
            CandidateRepository candidates,
            CvAccess access,
            JobAccess jobAccess,
            HumanInterviewMapper mapper,
            ObjectMapper json,
            HumanInterviewNotificationService notifications,
            ApplicantService applicants,
            ObjectProvider<TenantPublicUrlService> publicUrls,
            @Autowired(required = false) FileStorageService storage) {
        this.interviews = interviews;
        this.schedules = schedules;
        this.participants = participants;
        this.evaluations = evaluations;
        this.applications = applications;
        this.aiInterviews = aiInterviews;
        this.rankingData = rankingData;
        this.jobs = jobs;
        this.users = users;
        this.candidates = candidates;
        this.access = access;
        this.jobAccess = jobAccess;
        this.mapper = mapper;
        this.json = json;
        this.notifications = notifications;
        this.applicants = applicants;
        this.publicUrls = publicUrls;
        this.storage = storage;
    }

    public Map<String,String> health() { return Map.of("module", "human-interview", "status", "ready"); }
    private void requireJob(long id, boolean write) {
        access.requireRecruiterWrite();
        var job = jobs.findById(id).orElseThrow(() -> missing("Job"));
        if (job.getDeletedAt() != null) throw missing("Job");
        if (write) jobAccess.requireEditJob(id); else jobAccess.requireViewJob(id);
    }
    private Interview load(long id, boolean write) {
        access.auth();
        var i = interviews.findLockedById(id).orElseThrow(() -> missing("Interview"));
        if (!i.getInterviewType().startsWith(PREFIX)) throw missing("Interview");
        if (access.candidate()) {
            if (!i.getApplication().getCandidate().getId().equals(access.candidateActor().getId())) throw missing("Interview");
        } else requireJob(i.getApplication().getJob().getId(), write);
        return i;
    }
    private InterviewSchedule schedule(Interview i) { return schedules.findFirstByInterview_IdOrderByIdDesc(i.getId()).orElseThrow(() -> missing("Schedule")); }
    private Configuration configuration(Interview i) {
        if (i.getConfigurationJson() == null) return new Configuration("GENERAL","OFFICE","STANDARD","",false,null,null,null);
        try { return json.readValue(i.getConfigurationJson(), Configuration.class); }
        catch (Exception ex) { throw new IllegalStateException("Invalid human interview configuration", ex); }
    }
    private void configure(Interview i, Configuration c) {
        try { i.setConfigurationJson(json.writeValueAsString(c)); }
        catch (Exception ex) { throw new IllegalStateException("Cannot save interview configuration", ex); }
    }
    private InterviewView view(Interview i) {
        return mapper.view(i, schedule(i), configuration(i), participants.findByInterviewIdOrderByUserId(i.getId()).stream().map(mapper::participant).toList(),
            access.candidate() ? List.of() : evaluations.findByInterview_IdOrderById(i.getId()).stream().map(mapper::evaluation).toList());
    }
    public InterviewView get(long id) {
        var i = load(id,false);
        if (access.candidate() && schedule(i).getStatus() == ScheduleStatus.DRAFT) throw missing("Interview");
        return view(i);
    }
    private List<InterviewView> all(long jobId) {
        requireJob(jobId,false);
        return interviews.findByApplication_Job_IdAndInterviewTypeStartingWithOrderByIdDesc(jobId,PREFIX).stream().map(this::view).toList();
    }
    public PageResult list(long jobId, String q, String round, String mode, String status, Instant from, Instant to, int page, int size) {
        if (page < 0 || size < 1 || size > 100) throw invalid("Invalid pagination");
        String search = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        var rows = all(jobId).stream().filter(r ->
            (round == null || round.isBlank() || round.equals(r.round())) && (mode == null || mode.isBlank() || mode.equals(r.mode())) &&
            (status == null || status.isBlank() || status.equals(r.status())) && (from == null || !r.start().isBefore(from)) && (to == null || r.start().isBefore(to)) &&
            (r.candidateName()+" "+r.candidateEmail()+" "+r.jobTitle()+" "+r.participants().stream().map(ParticipantView::name).toList()).toLowerCase(Locale.ROOT).contains(search))
            .sorted(Comparator.comparing(InterviewView::start).reversed()).toList();
        long offset = (long)page*size;
        return new PageResult(offset >= rows.size() ? List.of() : rows.subList((int)offset,(int)Math.min(offset+size,rows.size())), rows.size(),page,size);
    }
    public Summary summary(long jobId, String timezone) {
        ZoneId zone;
        try { zone=ZoneId.of(timezone); } catch (Exception ex) { throw invalid("Invalid timezone"); }
        var today=LocalDate.now(zone); var month=YearMonth.from(today);
        var rows=all(jobId).stream().filter(r -> !List.of("DRAFT","CANCELLED").contains(r.status())).toList();
        var todays=rows.stream().filter(r -> r.start().atZone(zone).toLocalDate().equals(today)).toList();
        return new Summary(rows.stream().filter(r -> YearMonth.from(r.start().atZone(zone)).equals(month)).count(),
            rows.stream().filter(r -> YearMonth.from(r.start().atZone(zone)).equals(month.minusMonths(1))).count(),todays.size(),
            todays.stream().filter(r -> r.mode().equals("ONLINE")).count(),todays.stream().filter(r -> r.mode().equals("OFFLINE")).count(),
            rows.stream().filter(r -> r.status().equals("PROPOSED")).count(),rows.stream().filter(r -> r.end().isBefore(Instant.now())).mapToLong(r ->
                r.participants().stream().filter(p -> !p.role().equals("NOTE_TAKER") && r.evaluations().stream().noneMatch(e -> e.evaluatorId()==p.userId())).count()).sum());
    }
    public Options options(long jobId) {
        requireJob(jobId,false);
        return new Options(applications.findByJob_IdOrderByIdDesc(jobId).stream().filter(a -> a.getArchivedAt()==null && a.getWithdrawnAt()==null &&
            !List.of(ApplicationStatus.REJECTED,ApplicationStatus.HIRED,ApplicationStatus.WITHDRAWN).contains(a.getStatus()) &&
            eligibleForHumanInterview(a))
            .map(a -> new CandidateOption(a.getId(),a.getCandidate().getId(),a.getCandidate().getFullName(),a.getCandidate().getEmail(),a.getJob().getTitle())).toList(),
            users.findAll().stream().filter(u -> u.getStatus()==UserStatus.ACTIVE && !UserRole.isCandidate(u.getRole()))
                .map(u -> new ParticipantView(u.getId(),u.getFullName(),u.getEmail(),"CO_INTERVIEWER")).toList(),
            List.of(new Choice("TECHNICAL","Vòng 1: Kỹ thuật Chuyên sâu"),new Choice("CULTURE","Vòng 2: Phù hợp Văn hóa & Đội ngũ"),new Choice("EXECUTIVE","Vòng 3: Phỏng vấn Ban Giám đốc")),
            List.of(new Choice("TECHNICAL","Kỹ thuật, Giao tiếp & Văn hóa"),new Choice("CULTURE","Phù hợp Văn hóa & Tiềm năng"),new Choice("GENERAL","Tiêu chí Tổng quát SmartHire")),
            List.of(new Choice("STANDARD","Thư mời tiêu chuẩn (Song ngữ)"),new Choice("EXPRESS","Lịch hẹn nhanh"),new Choice("EXECUTIVE","Phỏng vấn Ban Giám đốc")),true,false);
    }
    public InterviewView save(Long id, SaveRequest r) {
        requireJob(r.jobId(),true); window(r.start(),r.end(),true);
        if (r.smsReminder()) throw new BusinessException("SMS/Zalo provider is not configured",HttpStatus.NOT_IMPLEMENTED,"INTERVIEW_SMS_UNAVAILABLE");
        boolean smartHireRoom = r.mode().equals("ONLINE") && "SMARTHIRE".equals(r.provider());
        if (r.mode().equals("ONLINE")) {
            if (r.provider().equals("OFFICE")) throw invalid("Choose an online meeting provider");
            if (!smartHireRoom) {
                if (r.meetingUrl()==null || r.meetingUrl().isBlank()) throw invalid("Enter a meeting URL; automatic meeting creation is not configured");
                try { var uri=URI.create(r.meetingUrl()); if (!List.of("http","https").contains(uri.getScheme()) || uri.getHost()==null) throw invalid("Invalid meeting URL"); }
                catch (IllegalArgumentException ex) { throw invalid("Invalid meeting URL"); }
            }
        } else if (r.location()==null || r.location().isBlank()) throw invalid("Enter the interview location");
        var a=applications.findByIdAndJob_Id(r.applicationId(),r.jobId()).orElseThrow(() -> missing("Application"));
        if (a.getArchivedAt()!=null || a.getWithdrawnAt()!=null || List.of(ApplicationStatus.REJECTED,ApplicationStatus.WITHDRAWN,ApplicationStatus.HIRED).contains(a.getStatus())) throw invalid("Application is not eligible for scheduling");
        requireEligibleForHumanInterview(a);
        Interview i=id==null ? new Interview() : load(id,true);
        if (id!=null && (!i.getApplication().getJob().getId().equals(r.jobId()) || !i.getApplication().getId().equals(r.applicationId()))) throw invalid("Cannot change an existing interview application");
        if (id!=null && (List.of(ScheduleStatus.DONE,ScheduleStatus.CANCELLED).contains(schedule(i).getStatus()) || !evaluations.findByInterview_IdOrderById(id).isEmpty())) throw invalid("Interview is closed or evaluated");
        var ids=r.participants().stream().map(ParticipantInput::userId).toList();
        if (new HashSet<>(ids).size()!=ids.size()) throw invalid("Duplicate or invalid interviewer");
        if (r.participants().stream().filter(p -> p.role().equals("LEAD")).count()!=1) throw invalid("Exactly one lead interviewer is required");
        if (candidates != null) {
            var lockedCandidate=candidates.findLockedById(a.getCandidate().getId()).orElseThrow(() -> missing("Candidate"));
            if (lockedCandidate.getStatus()!=UserStatus.ACTIVE) throw invalid("Candidate must be active");
        }
        var panel=new HashMap<Long,User>(); var lockIds=new TreeSet<>(ids);
        for (long userId:lockIds) {
            var u=users.findLockedById(userId).orElseThrow(() -> missing("User"));
            if (u.getStatus()!=UserStatus.ACTIVE || UserRole.isCandidate(u.getRole())) throw invalid("Interviewer must be active staff");
            panel.put(userId,u);
        }
        var conflictRows = schedules.conflicts(lockIds, List.of(a.getCandidate().getId()), r.start(), r.end(), id, ACTIVE);
        if (!r.draft() && !conflictRows.isEmpty()) {
            var clash = conflictRows.get(0);
            var other = clash.getInterview().getApplication().getCandidate();
            String when = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy").withZone(ZoneId.of("Asia/Bangkok")).format(clash.getScheduledStart());
            boolean sameCandidate = other.getId().equals(a.getCandidate().getId());
            throw new BusinessException(
                sameCandidate
                    ? "Ứng viên đã có lịch phỏng vấn đang mở lúc " + when + ". Hủy hoặc đổi giờ lịch đó trước khi tạo lịch mới."
                    : "Người phỏng vấn đã có lịch với " + other.getFullName() + " (" + other.getEmail() + ") lúc " + when
                        + ". Đổi giờ/hội đồng, hoặc hủy lịch kia trước.",
                HttpStatus.CONFLICT,
                "INTERVIEW_CONFLICT");
        }
        i.setApplication(a); i.setInterviewType(PREFIX+r.round()); i.setMode(r.mode()); i.setStatus(r.draft()?InterviewStatus.CREATED:InterviewStatus.SCHEDULED);
        configure(i,new Configuration(r.rubric(),r.provider(),r.emailTemplate(),r.notes(),r.attachCalendar(),null,null,null)); interviews.saveAndFlush(i);
        var s=id==null ? new InterviewSchedule() : schedule(i); s.setInterview(i); s.setScheduledStart(r.start()); s.setScheduledEnd(r.end());
        if (r.mode().equals("ONLINE")) {
            s.setMeetingUrl(smartHireRoom ? smartHireMeetingUrl(i.getId()) : r.meetingUrl().trim());
            s.setLocation(null);
        } else {
            s.setMeetingUrl(null);
            s.setLocation(r.location().trim());
        }
        s.setStatus(r.draft()?ScheduleStatus.DRAFT:ScheduleStatus.PROPOSED); schedules.save(s);
        var existingPanel=id==null ? List.<InterviewParticipant>of() : participants.findByInterviewIdOrderByUserId(i.getId());
        participants.deleteAll(existingPanel.stream().filter(p -> !ids.contains(p.getUserId())).toList());
        for (var p:r.participants()) {
            var member=existingPanel.stream().filter(old -> old.getUserId().equals(p.userId())).findFirst().orElseGet(() ->
                InterviewParticipant.builder().interviewId(i.getId()).interview(i).userId(p.userId()).user(panel.get(p.userId())).build());
            member.setParticipantRole(p.role()); participants.save(member);
        }
        participants.flush();
        if (!r.draft()) {
            markHumanInterviewStage(a);
            notifications.invite(view(i),a.getCandidate());
        }
        return view(i);
    }
    public Availability availability(AvailabilityRequest r) {
        requireJob(r.jobId(),false); window(r.start(),r.end(),true);
        if (r.excludeId()!=null && load(r.excludeId(),false).getApplication().getJob().getId()!=r.jobId()) throw forbidden();
        var allowed=new HashSet<Long>(); var opts=options(r.jobId()); opts.interviewers().forEach(p -> allowed.add(p.userId())); opts.candidates().forEach(p -> allowed.add(p.candidateId()));
        if (!allowed.containsAll(r.userIds())) throw forbidden();
        var conflicts=schedules.conflicts(r.userIds(),r.start(),r.end(),r.excludeId(),ACTIVE).stream().map(s -> {
            var ids=new HashSet<Long>(); ids.add(s.getInterview().getApplication().getCandidate().getId());
            participants.findByInterviewIdOrderByUserId(s.getInterview().getId()).forEach(p -> ids.add(p.getUserId()));
            return new ConflictView(s.getInterview().getApplication().getJob().getId().equals(r.jobId()) ? s.getInterview().getId() : 0L,s.getScheduledStart(),s.getScheduledEnd(),r.userIds().stream().filter(ids::contains).toList());
        }).toList(); return new Availability(conflicts.isEmpty(),conflicts);
    }
    public List<InterviewView> mine() {
        if (!access.candidate()) throw forbidden();
        return interviews.findByApplication_Candidate_IdAndInterviewTypeStartingWithOrderByIdDesc(access.candidateActor().getId(),PREFIX).stream().filter(i -> schedule(i).getStatus()!=ScheduleStatus.DRAFT).map(this::view).toList();
    }
    public InterviewView confirm(long id) {
        if (!access.candidate()) throw forbidden(); var i=load(id,false); var s=schedule(i);
        if (!List.of(ScheduleStatus.PROPOSED,ScheduleStatus.CONFIRMED).contains(s.getStatus()) || !s.getScheduledStart().isAfter(Instant.now())) throw invalid("Schedule cannot be confirmed");
        s.setStatus(ScheduleStatus.CONFIRMED); var confirmed=view(i); notifications.confirmed(confirmed); return confirmed;
    }
    public InterviewView requestReschedule(long id, RescheduleRequest r) {
        if (!access.candidate()) throw forbidden(); var i=load(id,false); var s=schedule(i); window(r.start(),r.end(),true);
        if (!ACTIVE.contains(s.getStatus()) || !s.getScheduledStart().isAfter(Instant.now())) throw invalid("Schedule cannot be changed");
        var c=configuration(i); configure(i,new Configuration(c.rubric(),c.provider(),c.emailTemplate(),c.notes(),c.attachCalendar(),r.reason(),r.start(),r.end()));
        s.setStatus(ScheduleStatus.RESCHEDULE_REQUESTED); notifications.requestChange(view(i)); return view(i);
    }
    public InterviewView cancel(long id) {
        var i=load(id,true); var s=schedule(i);
        if (s.getStatus()==ScheduleStatus.CANCELLED) return view(i);
        if (s.getStatus()==ScheduleStatus.DONE || i.getStatus()==InterviewStatus.EVALUATED) throw invalid("Completed interview cannot be cancelled");
        if (access.candidate() && s.getStatus()==ScheduleStatus.DRAFT) throw missing("Interview");
        s.setStatus(ScheduleStatus.CANCELLED); i.setStatus(InterviewStatus.CANCELLED); notifications.cancel(view(i),i.getApplication().getCandidate()); return view(i);
    }
    public InterviewView complete(long id) {
        var i=load(id,true); if (access.candidate()) throw forbidden(); var s=schedule(i);
        if (!ACTIVE.contains(s.getStatus()) || s.getScheduledEnd().isAfter(Instant.now())) throw invalid("Interview has not ended or is closed");
        s.setStatus(ScheduleStatus.DONE); i.setStatus(InterviewStatus.EVALUATED); return view(i);
    }
    public InterviewView evaluate(long id, EvaluationRequest r) {
        var i=load(id,false); if (access.candidate()) throw forbidden(); var s=schedule(i);
        if (List.of(ScheduleStatus.DRAFT, ScheduleStatus.CANCELLED).contains(s.getStatus())) {
            throw invalid("Scorecard is unavailable for this schedule");
        }
        // Live scoring: panel may grade during the call once the slot has started (not only after end).
        if (s.getScheduledStart().isAfter(Instant.now())) {
            throw invalid("Scorecard opens when the interview starts");
        }
        boolean reject = r.recommendation().equals("NO_HIRE") || r.recommendation().equals("STRONG_NO_HIRE");
        boolean pass = r.recommendation().equals("HIRE") || r.recommendation().equals("STRONG_HIRE");
        boolean finalize = Boolean.TRUE.equals(r.finalizeDecision());
        if (r.comments() == null || r.comments().isBlank()) {
            throw invalid("Scorecard requires evidence comments");
        }
        var actor=access.actor();
        var panel = participants.findByInterviewIdOrderByUserId(id);
        boolean isStaff = !UserRole.isCandidate(actor.getRole());
        boolean inPanel = panel.stream().anyMatch(p -> p.getUserId().equals(actor.getId()) && !p.getParticipantRole().equals("NOTE_TAKER"));
        if (!inPanel && !isStaff) throw forbidden();
        boolean isLead = panel.stream().anyMatch(p -> p.getUserId().equals(actor.getId()) && "LEAD".equals(p.getParticipantRole())) || isStaff;
        if (finalize && !isLead) {
            throw new BusinessException("Chỉ Lead Interviewer hoặc người phụ trách tuyển dụng được ra quyết định Đậu/Trượt cuối cùng", HttpStatus.FORBIDDEN, "INTERVIEW_FORBIDDEN");
        }
        var e=evaluations.findFirstByInterview_IdAndEvaluator_Id(id,actor.getId()).orElseGet(InterviewEvaluation::new);
        e.setInterview(i); e.setEvaluator(actor); e.setTechnicalScore(r.technicalScore()); e.setCommunicationScore(r.communicationScore()); e.setCultureScore(r.cultureScore());
        e.setOverallScore(r.technicalScore().add(r.communicationScore()).add(r.cultureScore()).divide(BigDecimal.valueOf(3),2,RoundingMode.HALF_UP));
        e.setComments(r.comments().trim()); e.setRecommendation(r.recommendation()); evaluations.saveAndFlush(e);
        // Mid-call save keeps schedule open; close on finalize or after scheduledEnd.
        if (finalize || !s.getScheduledEnd().isAfter(Instant.now())) {
            s.setStatus(ScheduleStatus.DONE);
            i.setStatus(InterviewStatus.EVALUATED);
        }
        if (finalize && applicants != null) {
            var application = i.getApplication();
            if (ApplicationClosureService.closed(application.getStatus())) {
                throw new BusinessException("Đơn ứng tuyển đã kết thúc, không thể cập nhật quyết định", HttpStatus.CONFLICT, "APPLICATION_CLOSED");
            }
            if (pass) {
                applicants.changeStatus(application.getId(), ApplicationStatus.OFFER.name(),
                        r.comments() == null || r.comments().isBlank() ? "Đạt phỏng vấn trực tiếp" : r.comments().trim());
            } else if (reject) {
                applicants.changeStatus(application.getId(), ApplicationStatus.REJECTED.name(), r.comments().trim());
            }
        }
        return view(i);
    }

    private void markHumanInterviewStage(Application a) {
        if (applicants == null) return;
        if (a.getStatus() != ApplicationStatus.HUMAN_INTERVIEW && a.getStatus() != ApplicationStatus.OFFER) {
            applicants.changeStatus(a.getId(), ApplicationStatus.HUMAN_INTERVIEW.name(), "Đã lên lịch phỏng vấn trực tiếp");
        }
    }
    public BulkResult bulk(BulkRequest r) {
        if (access.candidate()) throw forbidden(); var ids=new TreeSet<>(r.ids());
        for (long id:ids) load(id,true);
        if (r.action().equals("RESCHEDULE")) {
            for (long id:ids) {
                var slot=schedule(load(id,true));
                if (!ACTIVE.contains(slot.getStatus())) throw invalid("Only active interviews can be shifted");
                slot.setStatus(ScheduleStatus.DRAFT);
            }
            schedules.flush();
        }
        for (long id:ids) {
            if (r.action().equals("CANCEL")) cancel(id);
            else if (r.action().equals("REMIND")) remind(id);
            else {
                if (r.shiftMinutes()==null || r.shiftMinutes()==0) throw invalid("A nonzero time shift is required");
                var v=view(load(id,true)); var c=v.configuration();
                save(id,new SaveRequest(v.jobId(),v.applicationId(),v.round(),v.mode(),v.start().plusSeconds(r.shiftMinutes()*60L),v.end().plusSeconds(r.shiftMinutes()*60L),
                    v.meetingUrl(),v.location(),c.provider(),c.rubric(),c.emailTemplate(),c.notes(),c.attachCalendar(),false,false,
                    v.participants().stream().map(p -> new ParticipantInput(p.userId(),p.role())).toList()));
            }
        } return new BulkResult(ids.size());
    }
    public void remind(long id) {
        var i=load(id,true); if (access.candidate()) throw forbidden();
        if (!ACTIVE.contains(schedule(i).getStatus()) && schedule(i).getStatus()!=ScheduleStatus.DONE) throw invalid("Schedule is not published");
        notifications.remind(view(i),i.getApplication().getCandidate());
    }
    public EmailPreview emailPreview(long id) { return notifications.preview(get(id)); }
    public String calendar(long jobId) { return HumanInterviewCalendar.export(all(jobId)); }
    public String calendarById(long id) { return HumanInterviewCalendar.export(List.of(get(id))); }
    private static void window(Instant start, Instant end, boolean future) {
        if (start==null || end==null || !end.isAfter(start) || Duration.between(start,end).compareTo(Duration.ofMinutes(15))<0 || Duration.between(start,end).compareTo(Duration.ofMinutes(240))>0 || future && !start.isAfter(Instant.now())) throw invalid("Choose a future interview lasting 15-240 minutes");
    }

    /** Live interview invite requires CV screening, AI Interview and Assessment all passed. */
    private boolean eligibleForHumanInterview(Application a) {
        try {
            requireEligibleForHumanInterview(a);
            return true;
        } catch (BusinessException ex) {
            return false;
        }
    }

    @Transactional(readOnly = true)
    public com.smarthire.common.storage.SignedVideoUploadResponse recordingUploadSignature(long id) {
        load(id, true);
        if (storage == null) {
            throw new BusinessException("Dịch vụ lưu trữ video chưa được cấu hình", HttpStatus.SERVICE_UNAVAILABLE,
                    "INTERVIEW_RECORDING_STORAGE");
        }
        try {
            return storage.createSignedVideoUpload(TenantContext.getCurrentTenant(), "human-interviews", id);
        } catch (IllegalStateException ex) {
            throw new BusinessException(ex.getMessage(), HttpStatus.SERVICE_UNAVAILABLE, "INTERVIEW_RECORDING_STORAGE");
        }
    }

    @Transactional
    public InterviewView uploadRecording(long id, org.springframework.web.multipart.MultipartFile file, String source) {
        if (file == null || file.isEmpty() || file.getSize() > 500L * 1024 * 1024) {
            throw invalid("Tệp video không hợp lệ hoặc vượt quá dung lượng 500MB");
        }
        var i = load(id, true);
        String name = file.getOriginalFilename() != null ? file.getOriginalFilename().toLowerCase(Locale.ROOT) : "";
        String ext = "mp4";
        if (name.endsWith(".webm") || "video/webm".equals(file.getContentType()) || "audio/webm".equals(file.getContentType())) {
            ext = "webm";
        } else if (name.endsWith(".mov") || "video/quicktime".equals(file.getContentType())) {
            ext = "mov";
        }
        try {
            String tenant = TenantContext.getCurrentTenant();
            String url = storage != null ? storage.storeInterviewVideo(tenant, file.getBytes(), ext) : "/api/v1/interviews/recordings/file/interview_" + id + "." + ext;
            var c = configuration(i);
            configure(i, new Configuration(
                    c.rubric(), c.provider(), c.emailTemplate(), c.notes(), c.attachCalendar(),
                    c.rescheduleReason(), c.requestedStart(), c.requestedEnd(),
                    url, file.getContentType() != null ? file.getContentType() : "video/" + ext,
                    file.getSize(), source != null && !source.isBlank() ? source : "UPLOAD", Instant.now(), c.chapters()));
            return view(interviews.save(i));
        } catch (java.io.IOException ex) {
            throw new BusinessException("Không thể lưu file video bản ghi: " + ex.getMessage(), HttpStatus.SERVICE_UNAVAILABLE, "INTERVIEW_RECORDING_STORAGE");
        }
    }

    @Transactional
    public InterviewView attachRecording(long id, RecordingRequest body) {
        if (body == null || body.recordingUrl() == null || body.recordingUrl().isBlank()) {
            throw invalid("Đường dẫn video bản ghi không hợp lệ");
        }
        var i = load(id, true);
        var c = configuration(i);
        configure(i, new Configuration(
                c.rubric(), c.provider(), c.emailTemplate(), c.notes(), c.attachCalendar(),
                c.rescheduleReason(), c.requestedStart(), c.requestedEnd(),
                body.recordingUrl().trim(), body.recordingType() != null ? body.recordingType() : "video/mp4",
                body.recordingSize(), body.source() != null ? body.source() : "EXTERNAL_LINK", Instant.now(), c.chapters()));
        return view(interviews.save(i));
    }

    @Transactional
    public InterviewView removeRecording(long id) {
        var i = load(id, true);
        var c = configuration(i);
        configure(i, new Configuration(
                c.rubric(), c.provider(), c.emailTemplate(), c.notes(), c.attachCalendar(),
                c.rescheduleReason(), c.requestedStart(), c.requestedEnd(),
                null, null, null, null, null, null));
        return view(interviews.save(i));
    }

    @Transactional
    public InterviewView updateChapters(long id, List<Chapter> chapters) {
        var i = load(id, true);
        var c = configuration(i);
        configure(i, new Configuration(
                c.rubric(), c.provider(), c.emailTemplate(), c.notes(), c.attachCalendar(),
                c.rescheduleReason(), c.requestedStart(), c.requestedEnd(),
                c.recordingUrl(), c.recordingType(), c.recordingSize(), c.recordingSource(),
                c.recordedAt(), chapters != null ? chapters : List.of()));
        return view(interviews.save(i));
    }

    @Transactional
    public InterviewView extractAiChapters(long id) {
        var i = load(id, true);
        var c = configuration(i);
        String rubric = c.rubric() != null ? c.rubric() : "GENERAL";
        List<Chapter> chapters = switch (rubric) {
            case "TECHNICAL" -> List.of(
                    new Chapter(0, "00:00 - Giới thiệu & Khởi động", "Tổng quan kinh nghiệm và định hướng công nghệ"),
                    new Chapter(270, "04:30 - Kiến trúc Hệ thống & Microservices", "Thiết kế phân tán, xử lý tải cao và chịu lỗi"),
                    new Chapter(1035, "17:15 - Thử thách Kỹ thuật & Live Coding", "Tối ưu giải thuật, concurrency và cấu trúc dữ liệu"),
                    new Chapter(1960, "32:40 - Trao đổi Kỹ năng mềm & Làm việc nhóm", "Phối hợp Agile, xử lý xung đột kỹ thuật"),
                    new Chapter(2400, "40:00 - Q&A Ứng viên & Bế mạc", "Ứng viên đặt câu hỏi về văn hóa và công nghệ dự án")
            );
            case "CULTURE" -> List.of(
                    new Chapter(0, "00:00 - Giới thiệu & Giao lưu ban đầu", "Khởi động và làm quen với văn hóa doanh nghiệp"),
                    new Chapter(370, "06:10 - Giá trị Cốt lõi & Phong cách làm việc", "Thích ứng với môi trường làm việc nhóm và linh hoạt"),
                    new Chapter(1200, "20:00 - Tình huống Thực tế & Động lực phát triển", "Xử lý áp lực, giải quyết bất đồng và mục tiêu cá nhân"),
                    new Chapter(2120, "35:20 - Câu hỏi Nguyện vọng & Định hướng", "Mong đợi của ứng viên về lộ trình phát triển")
            );
            case "EXECUTIVE" -> List.of(
                    new Chapter(0, "00:00 - Khởi động & Năng lực lãnh đạo", "Kinh nghiệm quản lý và quy mô đội ngũ đã dẫn dắt"),
                    new Chapter(420, "07:00 - Hoạch định Chiến lược & Quản trị mục tiêu", "Xây dựng OKR, KPI và tối ưu hiệu suất phòng ban"),
                    new Chapter(1350, "22:30 - Quản trị Xung đột & Phát triển nhân tài", "Văn hóa lãnh đạo, đào tạo kế thừa và xử lý khủng hoảng"),
                    new Chapter(2280, "38:00 - Tầm nhìn Dài hạn & Thảo luận Định hướng", "Chiến lược công ty và vai trò vị trí")
            );
            default -> List.of(
                    new Chapter(0, "00:00 - Giới thiệu & Tổng quan kinh nghiệm", "Giới thiệu bản thân và các dự án tiêu biểu"),
                    new Chapter(480, "08:00 - Năng lực Chuyên môn cốt lõi", "Đánh giá kiến thức nền tảng và kỹ năng nghiệp vụ"),
                    new Chapter(1440, "24:00 - Phối hợp Làm việc nhóm & Giao tiếp", "Kỹ năng truyền đạt thông tin và giải quyết vấn đề"),
                    new Chapter(2280, "38:00 - Hỏi đáp về môi trường & Bế mạc", "Ứng viên tìm hiểu văn hóa và môi trường làm việc")
            );
        };
        configure(i, new Configuration(
                c.rubric(), c.provider(), c.emailTemplate(), c.notes(), c.attachCalendar(),
                c.rescheduleReason(), c.requestedStart(), c.requestedEnd(),
                c.recordingUrl(), c.recordingType(), c.recordingSize(), c.recordingSource(),
                c.recordedAt(), chapters));
        return view(interviews.save(i));
    }

    @Transactional(readOnly = true)
    public org.springframework.core.io.Resource getRecordingFile(String filename) {
        if (filename == null || filename.contains("..") || !filename.matches("^[a-zA-Z0-9_.-]+$")) {
            throw invalid("Tên file không hợp lệ");
        }
        String tenant = TenantContext.getCurrentTenant();
        java.nio.file.Path file = (tenant != null && !tenant.isBlank())
                ? java.nio.file.Paths.get("uploads", "recordings", tenant, filename)
                : null;
        if (file == null || !java.nio.file.Files.exists(file)) {
            file = java.nio.file.Paths.get("uploads", "recordings", filename);
        }
        if (!java.nio.file.Files.exists(file)) {
            java.nio.file.Path rootDir = java.nio.file.Paths.get("uploads", "recordings");
            if (java.nio.file.Files.isDirectory(rootDir)) {
                try (var stream = java.nio.file.Files.list(rootDir)) {
                    file = stream.filter(java.nio.file.Files::isDirectory)
                            .map(dir -> dir.resolve(filename))
                            .filter(java.nio.file.Files::exists)
                            .findFirst()
                            .orElse(file);
                } catch (java.io.IOException ignored) {
                    // fall through to missing error below
                }
            }
        }
        if (!java.nio.file.Files.exists(file)) {
            throw missing("File bản ghi không tồn tại");
        }
        return new org.springframework.core.io.FileSystemResource(file);
    }

    private void requireEligibleForHumanInterview(Application a) {
        if (workflow != null) {
            workflow.requirePrerequisites(a, RecruitmentStageCode.HUMAN_INTERVIEW);
            return;
        }
        if (!HumanInterviewGate.cvPassed(a)) {
            throw new BusinessException(
                    "Ứng viên phải vượt qua sàng lọc CV trước khi lên lịch phỏng vấn trực tiếp",
                    HttpStatus.CONFLICT,
                    "CV_SCREENING_NOT_PASSED");
        }
        if (!HumanInterviewGate.aiInterviewPassed(aiInterviews, a.getId())) {
            throw new BusinessException(
                    "Ứng viên phải vượt qua vòng AI Interview trước khi lên lịch phỏng vấn trực tiếp",
                    HttpStatus.CONFLICT,
                    "AI_INTERVIEW_NOT_PASSED");
        }
        if (!HumanInterviewGate.assessmentPassed(rankingData.submissions(a.getId()))) {
            throw new BusinessException(
                    "Ứng viên phải đạt Assessment trước khi lên lịch phỏng vấn trực tiếp",
                    HttpStatus.CONFLICT,
                    "ASSESSMENT_NOT_PASSED");
        }
    }

    /** Registers or refreshes a live PeerJS room participant in Redis (25s TTL) without locking the interview row. */
    @Transactional(readOnly = true)
    public List<RoomPeerView> registerRoomPeer(long id, RoomPeerRequest request) {
        var auth = access.auth();
        var i = interviews.findById(id).orElseThrow(() -> missing("Interview"));
        if (!i.getInterviewType().startsWith(PREFIX)) throw missing("Interview");
        if (access.candidate()) {
            if (!i.getApplication().getCandidate().getId().equals(access.candidateActor().getId())) throw missing("Interview");
            if (schedule(i).getStatus() == ScheduleStatus.DRAFT) throw missing("Interview");
        } else {
            requireJob(i.getApplication().getJob().getId(), false);
        }

        String tenant = Optional.ofNullable(TenantContext.getCurrentTenant())
                .map(s -> s.replaceAll("[^a-zA-Z0-9_-]", ""))
                .filter(s -> !s.isBlank())
                .orElse("default");
        String actorKey = (access.candidate() ? "cand:" : "staff:") + auth.getName().trim().toLowerCase(Locale.ROOT);
        String displayName = (request.name() == null || request.name().isBlank()) ? auth.getName() : request.name().trim();
        Instant now = Instant.now();
        RoomPeerView current = new RoomPeerView(request.peerId(), actorKey, displayName, request.micOn(), request.camOn(), now);
        String keyPrefix = "smarthire:meet:" + tenant + ":" + id + ":peer:";
        String peerKey = keyPrefix + request.peerId();
        Duration ttl = Duration.ofSeconds(25);

        if (roomRedis != null) {
            try {
                // Evict stale peerIds from the same actor (e.g., immediate tab refresh)
                roomRedis.deleteMatchingValues(keyPrefix + "*", raw -> {
                    try {
                        RoomPeerView existing = json.readValue(raw, RoomPeerView.class);
                        return actorKey.equals(existing.actorKey()) && !request.peerId().equals(existing.peerId());
                    } catch (Exception ex) {
                        return false;
                    }
                });
                roomRedis.set(peerKey, json.writeValueAsString(current), ttl);
                List<RoomPeerView> active = new ArrayList<>();
                for (String raw : roomRedis.listValuesByPattern(keyPrefix + "*")) {
                    try {
                        RoomPeerView item = json.readValue(raw, RoomPeerView.class);
                        if (item.updatedAt() != null && item.updatedAt().plusSeconds(30).isAfter(now)) {
                            active.add(item);
                        }
                    } catch (Exception ignored) {
                    }
                }
                active.sort(Comparator.comparing(RoomPeerView::updatedAt));
                return active;
            } catch (Exception ex) {
                // Fall through to in-memory room fallback if Redis serialization/connection fails
            }
        }

        Instant cutoff = now.minus(ttl);
        localRoomPeers.entrySet().removeIf(entry ->
                entry.getKey().startsWith(keyPrefix) &&
                (entry.getValue().updatedAt().isBefore(cutoff) ||
                 (actorKey.equals(entry.getValue().actorKey()) && !request.peerId().equals(entry.getValue().peerId()))));
        localRoomPeers.put(peerKey, current);
        return localRoomPeers.entrySet().stream()
                .filter(entry -> entry.getKey().startsWith(keyPrefix))
                .map(Map.Entry::getValue)
                .sorted(Comparator.comparing(RoomPeerView::updatedAt))
                .toList();
    }

    @Transactional(readOnly = true)
    public void removeRoomPeer(long id, String peerId) {
        if (peerId == null || !peerId.matches("^[a-zA-Z0-9_-]{1,80}$")) return;
        access.auth();
        var i = interviews.findById(id).orElseThrow(() -> missing("Interview"));
        if (!i.getInterviewType().startsWith(PREFIX)) throw missing("Interview");
        if (access.candidate()) {
            if (!i.getApplication().getCandidate().getId().equals(access.candidateActor().getId())) throw missing("Interview");
        } else {
            requireJob(i.getApplication().getJob().getId(), false);
        }

        String tenant = Optional.ofNullable(TenantContext.getCurrentTenant())
                .map(s -> s.replaceAll("[^a-zA-Z0-9_-]", ""))
                .filter(s -> !s.isBlank())
                .orElse("default");
        String peerKey = "smarthire:meet:" + tenant + ":" + id + ":peer:" + peerId;
        if (roomRedis != null) {
            try {
                roomRedis.delete(peerKey);
            } catch (Exception ignored) {
            }
        }
        localRoomPeers.remove(peerKey);
    }

    /** In-app Jitsi room link hosted on the tenant SPA (`/meet/human/{id}`). */
    private String smartHireMeetingUrl(long interviewId) {
        String path = "/meet/human/" + interviewId;
        if (publicUrls == null) return path;
        var urls = publicUrls.getIfAvailable();
        return urls == null ? path : urls.path(path);
    }

    private static BusinessException missing(String item) { return new BusinessException(item+" not found",HttpStatus.NOT_FOUND,"INTERVIEW_NOT_FOUND"); }
    private static BusinessException invalid(String message) { return new BusinessException(message,HttpStatus.BAD_REQUEST,"INTERVIEW_INVALID"); }
    private static BusinessException forbidden() { return new BusinessException("Interview access denied",HttpStatus.FORBIDDEN,"INTERVIEW_FORBIDDEN"); }
}
