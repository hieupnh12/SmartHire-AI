package com.smarthire.master.assistant.dto;

import jakarta.validation.constraints.Size;

public record AssistantLiveTicketRequest(
        @Size(max = 255) String pagePath,
        @Size(max = 16) String locale
) {}
