function buildIceServers(): RTCIceServer[] {
  const defaults: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];

  const rawJson = import.meta.env.VITE_PROCTOR_ICE_SERVERS as string | undefined;
  if (rawJson?.trim()) {
    try {
      const parsed = JSON.parse(rawJson) as RTCIceServer[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Fallback to individual TURN env or default STUN servers
    }
  }

  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  if (turnUrl?.trim()) {
    const turnUsername = import.meta.env.VITE_TURN_USERNAME as string | undefined;
    const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;
    defaults.push({
      urls: turnUrl.trim(),
      ...(turnUsername ? { username: turnUsername } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    });
  }

  return defaults;
}

export const PROCTOR_ICE_CONFIG: RTCConfiguration = {
  iceServers: buildIceServers(),
  iceCandidatePoolSize: 4,
};
