package com.smarthire.master.assistant.dto;

public record AssistantStatusResponse(
        boolean liveVoiceAvailable,
        String provider,
        String modelName,
        String message
) {}
