export type SignedVideoUpload = {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  uploadUrl: string;
};

export type SaveScreenRecordingPayload = {
  videoUrl: string;
  publicId?: string | null;
  durationSeconds?: number | null;
};

export async function uploadBlobToCloudinary(
  signed: SignedVideoUpload,
  blob: Blob,
  filename = "screen-recording.webm",
): Promise<{ videoUrl: string; publicId: string }> {
  const form = new FormData();
  form.append("file", blob, filename);
  form.append("api_key", signed.apiKey);
  form.append("timestamp", String(signed.timestamp));
  form.append("signature", signed.signature);
  form.append("folder", signed.folder);
  form.append("public_id", signed.publicId);

  const response = await fetch(signed.uploadUrl, {
    method: "POST",
    body: form,
  });

  if (!response.ok) {
    let reason = `HTTP ${response.status}`;
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) reason = errJson.error.message;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(`Cloudinary upload failed: ${reason}`);
  }

  const data = (await response.json()) as { secure_url?: string; public_id?: string };
  if (!data.secure_url) {
    throw new Error("Cloudinary did not return a secure video URL");
  }
  return {
    videoUrl: data.secure_url,
    publicId: data.public_id ?? signed.publicId,
  };
}
