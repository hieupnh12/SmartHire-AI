package com.smarthire.common.storage;

/**
 * Parameters returned to the browser for a short-lived signed direct video upload to Cloudinary.
 */
public record SignedVideoUploadResponse(
        String cloudName,
        String apiKey,
        long timestamp,
        String signature,
        String folder,
        String publicId,
        String uploadUrl) {
}
