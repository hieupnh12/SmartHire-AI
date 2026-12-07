package com.smarthire.tenant.knowledge.service;

import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

@Component
public class TextChunker {

    public static final int DEFAULT_CHUNK_TARGET_CHARS = 1800; // ~350-450 words
    public static final int DEFAULT_OVERLAP_CHARS = 250;       // ~50 words

    public record Chunk(int index, String text, int tokenCount) {}

    public List<Chunk> split(String text) {
        return split(text, DEFAULT_CHUNK_TARGET_CHARS, DEFAULT_OVERLAP_CHARS);
    }

    public List<Chunk> split(String text, int targetChars, int overlapChars) {
        if (text == null || text.isBlank()) {
            return List.of();
        }

        String normalized = text.replace("\r\n", "\n").replace("\r", "\n").trim();
        String[] paragraphs = normalized.split("\n\\s*\n");

        List<String> rawBlocks = new ArrayList<>();
        for (String para : paragraphs) {
            String trimmed = para.trim();
            if (trimmed.isEmpty()) continue;

            if (trimmed.length() <= targetChars) {
                rawBlocks.add(trimmed);
            } else {
                // Split large paragraph by sentences
                String[] sentences = trimmed.split("(?<=[.!?])\\s+");
                StringBuilder cur = new StringBuilder();
                for (String sentence : sentences) {
                    if (cur.length() + sentence.length() + 1 > targetChars && cur.length() > 0) {
                        rawBlocks.add(cur.toString().trim());
                        cur.setLength(0);
                    }
                    if (cur.length() > 0) cur.append(" ");
                    cur.append(sentence);
                }
                if (cur.length() > 0) {
                    rawBlocks.add(cur.toString().trim());
                }
            }
        }

        List<Chunk> chunks = new ArrayList<>();
        StringBuilder buffer = new StringBuilder();
        int chunkIndex = 0;

        for (String block : rawBlocks) {
            if (buffer.length() + block.length() + 2 > targetChars && buffer.length() > 0) {
                String chunkText = buffer.toString().trim();
                chunks.add(new Chunk(chunkIndex++, chunkText, estimateTokenCount(chunkText)));

                // Create overlap for the next chunk
                String overlap = "";
                if (chunkText.length() > overlapChars) {
                    overlap = chunkText.substring(chunkText.length() - overlapChars);
                    int spaceIdx = overlap.indexOf(' ');
                    if (spaceIdx > 0 && spaceIdx < overlap.length() - 1) {
                        overlap = overlap.substring(spaceIdx + 1);
                    }
                } else {
                    overlap = chunkText;
                }

                buffer.setLength(0);
                if (!overlap.isBlank()) {
                    buffer.append(overlap).append("\n\n");
                }
            }

            if (buffer.length() > 0) buffer.append("\n\n");
            buffer.append(block);
        }

        if (buffer.length() > 0) {
            String chunkText = buffer.toString().trim();
            if (!chunkText.isBlank()) {
                chunks.add(new Chunk(chunkIndex, chunkText, estimateTokenCount(chunkText)));
            }
        }

        return chunks;
    }

    public static int estimateTokenCount(String text) {
        if (text == null || text.isBlank()) return 0;
        // Approximation: ~4 characters per token in English, ~1.5 - 2 chars per token in Vietnamese
        String[] words = text.trim().split("\\s+");
        return (int) Math.ceil(words.length * 1.3);
    }
}
