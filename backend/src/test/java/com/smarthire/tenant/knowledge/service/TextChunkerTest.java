package com.smarthire.tenant.knowledge.service;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class TextChunkerTest {

    private final TextChunker chunker = new TextChunker();

    @Test
    @DisplayName("split handles null or empty text gracefully")
    void testEmptyText() {
        assertTrue(chunker.split(null).isEmpty());
        assertTrue(chunker.split("").isEmpty());
        assertTrue(chunker.split("   \n\n  ").isEmpty());
    }

    @Test
    @DisplayName("split returns single chunk when text is short")
    void testShortText() {
        String shortText = "Quy định phỏng vấn kỹ thuật Backend: Ứng viên cần nắm vững Spring Boot, MySQL và Redis.";
        List<TextChunker.Chunk> chunks = chunker.split(shortText);

        assertEquals(1, chunks.size());
        assertEquals(0, chunks.get(0).index());
        assertEquals(shortText, chunks.get(0).text());
        assertTrue(chunks.get(0).tokenCount() > 0);
    }

    @Test
    @DisplayName("split splits into multiple chunks with overlap when text exceeds target size")
    void testMultipleChunksWithOverlap() {
        StringBuilder sb = new StringBuilder();
        for (int i = 1; i <= 20; i++) {
            sb.append("Chương ").append(i).append(": Tiêu chuẩn kiến trúc hệ thống phân tán và bảo mật dữ liệu khách hàng.\n\n");
            sb.append("Nội dung chi tiết cho chương ").append(i).append(" yêu cầu ứng viên hiểu rõ mô hình Event-Driven, RabbitMQ message broker và Database Sharding. ")
              .append("Đảm bảo không xảy ra race condition khi giao dịch đồng thời.\n\n");
        }
        String longText = sb.toString();

        List<TextChunker.Chunk> chunks = chunker.split(longText, 600, 100);

        assertTrue(chunks.size() >= 3, "Should produce at least 3 chunks");
        for (int i = 0; i < chunks.size(); i++) {
            assertEquals(i, chunks.get(i).index());
            assertFalse(chunks.get(i).text().isBlank());
        }
    }
}
