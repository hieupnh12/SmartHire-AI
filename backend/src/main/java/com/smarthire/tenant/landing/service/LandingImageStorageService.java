package com.smarthire.tenant.landing.service;

import com.smarthire.common.exception.BusinessException;
import com.smarthire.common.storage.FileStorageService;
import com.smarthire.tenant.landing.dto.UploadImageResponse;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

@Slf4j
@Service
public class LandingImageStorageService {

    private static final long MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
    private static final Set<String> ALLOWED_TYPES = Set.of(
            "image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"
    );

    // Legacy local directory, kept read-only so images uploaded before the Cloudinary switch still load.
    private final Path root;
    private final FileStorageService fileStorageService;

    public LandingImageStorageService(
            @Value("${app.landing.storage-dir:./storage/landing}") String storageDir,
            FileStorageService fileStorageService) {
        this.root = Path.of(storageDir).toAbsolutePath().normalize();
        this.fileStorageService = fileStorageService;
    }

    public UploadImageResponse upload(String tenantCode, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BusinessException("Image file cannot be empty", HttpStatus.BAD_REQUEST, "INVALID_FILE");
        }
        if (file.getSize() > MAX_FILE_SIZE) {
            throw new BusinessException("File size exceeds 5MB limit", HttpStatus.BAD_REQUEST, "FILE_TOO_LARGE");
        }
        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_TYPES.contains(contentType.toLowerCase(Locale.ROOT))) {
            throw new BusinessException("Only JPG, PNG, WEBP, GIF, SVG images are supported",
                    HttpStatus.BAD_REQUEST, "UNSUPPORTED_IMAGE_TYPE");
        }

        String safeTenant = safeSegment(tenantCode.toLowerCase(Locale.ROOT));

        // Stored on Cloudinary: the backend container runs as a non-root user without a writable,
        // persistent local directory, so local disk writes fail (and would be lost on redeploy).
        try {
            String publicUrl = fileStorageService.storePublicImage("landing", safeTenant, file.getBytes());
            log.info("Stored landing image for tenant '{}' on Cloudinary", safeTenant);
            return UploadImageResponse.builder()
                    .url(publicUrl)
                    .filename(publicUrl.substring(publicUrl.lastIndexOf('/') + 1))
                    .size(file.getSize())
                    .contentType(contentType)
                    .build();
        } catch (IOException e) {
            log.error("Failed to store landing image for tenant '{}'", safeTenant, e);
            throw new BusinessException("Failed to upload image", HttpStatus.INTERNAL_SERVER_ERROR, "STORAGE_ERROR");
        }
    }

    public Resource loadImage(String tenantCode, String filename) {
        String safeTenant = safeSegment(tenantCode.toLowerCase(Locale.ROOT));
        String safeFilename = safeSegment(filename);

        Path target = root.resolve(safeTenant).resolve(safeFilename).normalize();
        if (!target.startsWith(root) || !Files.exists(target) || !Files.isReadable(target)) {
            throw new BusinessException("Image not found", HttpStatus.NOT_FOUND, "IMAGE_NOT_FOUND");
        }

        try {
            byte[] bytes = Files.readAllBytes(target);
            return new ByteArrayResource(bytes);
        } catch (IOException e) {
            log.error("Failed to read image '{}' for tenant '{}'", safeFilename, safeTenant, e);
            throw new BusinessException("Failed to read image", HttpStatus.INTERNAL_SERVER_ERROR, "IMAGE_READ_ERROR");
        }
    }

    public MediaType probeContentType(String filename) {
        String ext = extractExtension(filename).toLowerCase(Locale.ROOT);
        return switch (ext) {
            case ".png" -> MediaType.IMAGE_PNG;
            case ".gif" -> MediaType.IMAGE_GIF;
            case ".webp" -> MediaType.parseMediaType("image/webp");
            case ".svg" -> MediaType.parseMediaType("image/svg+xml");
            default -> MediaType.IMAGE_JPEG;
        };
    }

    private static String safeSegment(String value) {
        if (value == null || value.isBlank() || value.contains("..") || value.contains("/") || value.contains("\\")) {
            throw new BusinessException("Invalid file path parameter", HttpStatus.BAD_REQUEST, "INVALID_ARGUMENT");
        }
        return value.trim();
    }

    private static String extractExtension(String filename) {
        int dot = filename.lastIndexOf('.');
        if (dot >= 0 && dot < filename.length() - 1) {
            String ext = filename.substring(dot).replaceAll("[^a-zA-Z0-9.]", "").toLowerCase(Locale.ROOT);
            if (ext.length() <= 8) {
                return ext;
            }
        }
        return ".png";
    }
}
