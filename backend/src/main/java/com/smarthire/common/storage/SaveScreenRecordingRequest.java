package com.smarthire.common.storage;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Payload sent by the candidate client after a direct Cloudinary video upload completes.
 */
public record SaveScreenRecordingRequest(
        @NotBlank @Size(max = 512) String videoUrl,
        @Size(max = 255) String publicId,
        @Min(0) Integer durationSeconds) {
}
