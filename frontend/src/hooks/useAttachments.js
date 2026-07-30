import { useState, useCallback, useRef, useEffect } from "react";
import { API_URL, buildAuthHeaders } from "../utils/api.js";
const PDF_MAX_BYTES = 10 * 1024 * 1024;
const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];
const IMAGE_EXTS = [".png", ".jpg", ".jpeg", ".webp", ".gif"];

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Failed to read image"));
    reader.readAsDataURL(file);
  });
}

export function useAttachments() {
  const [uploading, setUploading] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState(null);
  const [error, setError] = useState(null);
  const pendingRef = useRef(null);

  useEffect(() => {
    pendingRef.current = pendingAttachment;
  }, [pendingAttachment]);

  const clearPendingAttachment = useCallback(() => {
    pendingRef.current = null;
    setPendingAttachment(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const consumePendingAttachment = useCallback(() => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPendingAttachment(null);
    return current;
  }, []);

  const attachFile = useCallback(async (file) => {
    const ext = "." + file.name.split(".").pop().toLowerCase();
    const isPdf = ext === ".pdf";
    const isImage = IMAGE_EXTS.includes(ext) || IMAGE_TYPES.includes(file.type);

    if (!isPdf && !isImage) {
      setError("Supported: PDF, PNG, JPG, WEBP, GIF");
      return;
    }

    if (isPdf && file.size > PDF_MAX_BYTES) {
      setError("PDF is too large (max 10MB)");
      return;
    }
    if (isImage && file.size > IMAGE_MAX_BYTES) {
      setError("Image is too large (max 4MB)");
      return;
    }

    setUploading(true);
    setError(null);

    try {
      if (isPdf) {
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch(`${API_URL}/api/ingest/pdf`, {
          method: "POST",
          headers: buildAuthHeaders(),
          body: formData,
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || "PDF upload failed");

        setPendingAttachment({
          type: "pdf",
          filename: data.filename,
          detail: `${data.chunksAdded} sections indexed`,
        });
      } else {
        const dataUrl = await readFileAsDataUrl(file);
        setPendingAttachment({
          type: "image",
          filename: file.name,
          mimeType: file.type || "image/png",
          dataUrl,
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }, []);

  return {
    attachFile,
    uploading,
    pendingAttachment,
    error,
    clearPendingAttachment,
    clearError,
    consumePendingAttachment,
  };
};
