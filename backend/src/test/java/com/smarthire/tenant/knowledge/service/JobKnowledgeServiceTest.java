package com.smarthire.tenant.knowledge.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.domain.tenant.entity.Job;
import com.smarthire.domain.tenant.entity.JobKnowledgeChunk;
import com.smarthire.domain.tenant.entity.JobKnowledgeDocument;
import com.smarthire.domain.tenant.entity.User;
import com.smarthire.domain.tenant.repository.JobKnowledgeChunkRepository;
import com.smarthire.domain.tenant.repository.JobKnowledgeDocumentRepository;
import com.smarthire.domain.tenant.repository.JobRepository;
import com.smarthire.tenant.aiInterview.service.InterviewRagService;
import com.smarthire.tenant.cv.parse.CvDocumentParser;
import com.smarthire.tenant.cv.service.CvAccess;
import com.smarthire.tenant.job.service.JobAccess;
import com.smarthire.tenant.knowledge.dto.JobKnowledgeDto;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockMultipartFile;

@ExtendWith(MockitoExtension.class)
class JobKnowledgeServiceTest {

    @Mock private JobKnowledgeDocumentRepository documentRepository;
    @Mock private JobKnowledgeChunkRepository chunkRepository;
    @Mock private JobRepository jobRepository;
    @Mock private CvDocumentParser documentParser;
    @Mock private InterviewRagService ragService;
    @Mock private CvAccess cvAccess;
    @Mock private JobAccess jobAccess;
    @Mock private FileStorageService fileStorageService;

    private final ObjectMapper mapper = new ObjectMapper();
    private final TextChunker textChunker = new TextChunker();

    private JobKnowledgeService service;
    private User mockUser;
    private Job mockJob;

    @BeforeEach
    void setUp() {
        service = new JobKnowledgeService(
                documentRepository,
                chunkRepository,
                jobRepository,
                documentParser,
                ragService,
                textChunker,
                cvAccess,
                jobAccess,
                fileStorageService,
                mapper
        );

        mockUser = new User();
        mockUser.setId(1L);
        mockUser.setFullName("Recruiter Lead");

        mockJob = new Job();
        mockJob.setId(10L);
        mockJob.setTitle("Senior Java Developer");
    }

    @Test
    @DisplayName("createTextDocument creates document, splits chunks, and embeds vectors")
    void testCreateTextDocument() {
        when(cvAccess.actor()).thenReturn(mockUser);
        when(jobRepository.findById(10L)).thenReturn(Optional.of(mockJob));
        when(ragService.embed(anyString())).thenReturn(new float[]{0.1f, 0.2f, 0.3f});
        when(documentRepository.save(any(JobKnowledgeDocument.class))).thenAnswer(invocation -> {
            JobKnowledgeDocument d = invocation.getArgument(0);
            d.setId(100L);
            return d;
        });

        JobKnowledgeDto.CreateTextDocumentRequest request = new JobKnowledgeDto.CreateTextDocumentRequest(
                "Chuẩn kiến trúc Spring Boot nội bộ",
                "Công ty sử dụng Event-Driven Architecture với RabbitMQ và cơ sở dữ liệu riêng biệt theo từng Tenant."
        );

        JobKnowledgeDto.DocumentResponse response = service.createTextDocument(10L, request);

        assertNotNull(response);
        assertEquals(100L, response.id());
        assertEquals(10L, response.jobId());
        assertEquals("Chuẩn kiến trúc Spring Boot nội bộ", response.title());
        assertEquals("PROCESSED", response.status());
        verify(chunkRepository, times(1)).saveAll(anyList());
    }

    @Test
    @DisplayName("searchRelevantChunks returns top matching chunks above threshold")
    void testSearchRelevantChunks() throws Exception {
        float[] queryVec = new float[]{1.0f, 0.0f};
        when(ragService.embed("Event-Driven Architecture")).thenReturn(queryVec);

        JobKnowledgeDocument doc = JobKnowledgeDocument.builder()
                .title("Tech Stack Guidelines")
                .build();
        doc.setId(50L);

        JobKnowledgeChunk c1 = JobKnowledgeChunk.builder()
                .document(doc)
                .chunkIndex(0)
                .chunkText("Kiến trúc hướng sự kiện với RabbitMQ message broker.")
                .embeddingJson(mapper.writeValueAsString(new float[]{1.0f, 0.0f})) // sim = 1.0
                .build();
        c1.setId(501L);

        JobKnowledgeChunk c2 = JobKnowledgeChunk.builder()
                .document(doc)
                .chunkIndex(1)
                .chunkText("Quy định nghỉ phép và chế độ bảo hiểm của công ty.")
                .embeddingJson(mapper.writeValueAsString(new float[]{0.0f, 1.0f})) // sim = 0.0
                .build();
        c2.setId(502L);

        when(chunkRepository.findApplicableChunksWithEmbedding(10L)).thenReturn(List.of(c1, c2));

        List<JobKnowledgeDto.KnowledgeChunkMatch> matches = service.searchRelevantChunks(10L, "Event-Driven Architecture", 5, 0.50);

        assertEquals(1, matches.size());
        assertEquals(501L, matches.get(0).chunkId());
        assertEquals("Tech Stack Guidelines", matches.get(0).documentTitle());
        assertTrue(matches.get(0).similarity() >= 0.99);
    }
}
