package com.smarthire.master.assistant.dto;

public record AssistantLiveTicketResponse(
        String ticket,
        String wsPath,
        String modelName,
        int expiresInSeconds
) {}
