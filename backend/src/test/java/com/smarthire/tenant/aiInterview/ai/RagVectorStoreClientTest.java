package com.smarthire.tenant.aiInterview.ai;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.smarthire.domain.tenant.entity.JobKnowledgeChunk;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;

class RagVectorStoreClientTest {

    @Test
    @DisplayName("upsertKnowledgeChunks stores Spring AI Documents with tenant and job metadata")
    void testUpsertKnowledgeChunks() {
        VectorStore vectorStore = mock(VectorStore.class);
        RagVectorStoreClient client = new RagVectorStoreClient(vectorStore);
        assertTrue(client.isAvailable());

        JobKnowledgeChunk chunk = JobKnowledgeChunk.builder()
                .id(12L)
                .chunkIndex(0)
                .chunkText("Microservices use Kafka for async events.")
                .build();

        client.upsertKnowledgeChunks("tenant_abc", 42L, 7L, "Architecture Guide", List.of(chunk));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<Document>> captor = ArgumentCaptor.forClass(List.class);
        verify(vectorStore).add(captor.capture());

        List<Document> docs = captor.getValue();
        assertEquals(1, docs.size());
        Document doc = docs.getFirst();
        assertEquals("Microservices use Kafka for async events.", doc.getText());
        assertEquals("tenant_abc", doc.getMetadata().get("tenantId"));
        assertEquals("42", doc.getMetadata().get("jobId"));
        assertEquals("JOB_KNOWLEDGE", doc.getMetadata().get("sourceType"));
        assertEquals("Architecture Guide", doc.getMetadata().get("documentTitle"));
    }

    @Test
    @DisplayName("searchKnowledgeChunks queries VectorStore and maps matched documents")
    void testSearchKnowledgeChunks() {
        VectorStore vectorStore = mock(VectorStore.class);
        RagVectorStoreClient client = new RagVectorStoreClient(vectorStore);

        Document hit = Document.builder()
                .id(RagVectorStoreClient.chunkUuid("tenant_abc", 12L).toString())
                .text("Kafka ensures at-least-once delivery.")
                .metadata(Map.of(
                        "chunkId", 12L,
                        "documentId", "7",
                        "documentTitle", "Architecture Guide",
                        "chunkIndex", 1))
                .score(0.87)
                .build();

        when(vectorStore.similaritySearch(any(SearchRequest.class))).thenReturn(List.of(hit));

        var matches = client.searchKnowledgeChunks("tenant_abc", 42L, "event driven kafka", 4, 0.40);
        assertEquals(1, matches.size());
        assertEquals(12L, matches.getFirst().chunkId());
        assertEquals(7L, matches.getFirst().documentId());
        assertEquals("Architecture Guide", matches.getFirst().documentTitle());
        assertEquals(0.87, matches.getFirst().similarity(), 0.001);

        ArgumentCaptor<SearchRequest> reqCaptor = ArgumentCaptor.forClass(SearchRequest.class);
        verify(vectorStore).similaritySearch(reqCaptor.capture());
        assertEquals(4, reqCaptor.getValue().getTopK());
        assertEquals(0.40, reqCaptor.getValue().getSimilarityThreshold(), 0.001);
        assertNotNull(reqCaptor.getValue().getFilterExpression());
    }

    @Test
    @DisplayName("deleteKnowledgeDocument deletes deterministic chunk UUIDs from VectorStore")
    void testDeleteKnowledgeDocument() {
        VectorStore vectorStore = mock(VectorStore.class);
        RagVectorStoreClient client = new RagVectorStoreClient(vectorStore);

        client.deleteKnowledgeDocument("tenant_abc", 7L, List.of(12L, 13L));

        verify(vectorStore).delete(List.of(
                RagVectorStoreClient.chunkUuid("tenant_abc", 12L).toString(),
                RagVectorStoreClient.chunkUuid("tenant_abc", 13L).toString()));
    }
}
