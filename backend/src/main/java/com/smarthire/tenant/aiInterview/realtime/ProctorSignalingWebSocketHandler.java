package com.smarthire.tenant.aiInterview.realtime;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.ProctorIdentity;
import com.smarthire.tenant.aiInterview.realtime.ProctorTokenService.Role;
import java.io.IOException;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/**
 * Relays WebRTC SDP offer/answer and ICE candidates between a candidate's phone camera (1 publisher)
 * and one or more HR/Recruiter proctor viewers inside a tenant-isolated interview room.
 */
@Component
public class ProctorSignalingWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(ProctorSignalingWebSocketHandler.class);

    private static final class Room {
        volatile WebSocketSession candidateSession;
        final Map<String, WebSocketSession> viewers = new ConcurrentHashMap<>();
        final Map<String, WebSocketSession> roomListeners = new ConcurrentHashMap<>();
    }

    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final ObjectMapper mapper;

    public ProctorSignalingWebSocketHandler(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        ProctorIdentity id = identity(session);
        if (id == null) {
            session.close(CloseStatus.NOT_ACCEPTABLE);
            return;
        }
        Room room = rooms.computeIfAbsent(id.roomKey(), k -> new Room());
        if (id.role() == Role.CANDIDATE) {
            WebSocketSession previous = room.candidateSession;
            room.candidateSession = session;
            if (previous != null && previous.isOpen() && !previous.getId().equals(session.getId())) {
                try {
                    previous.close(CloseStatus.NORMAL);
                } catch (IOException ignored) {}
            }
            for (var entry : room.viewers.entrySet()) {
                sendJson(entry.getValue(), msg("candidate-joined", null));
                sendJson(session, msg("viewer-joined", entry.getKey()));
            }
        } else if (id.role() == Role.CANDIDATE_ROOM) {
            String listenerId = UUID.randomUUID().toString();
            session.getAttributes().put("listenerId", listenerId);
            room.roomListeners.put(listenerId, session);
        } else {
            String viewerId = UUID.randomUUID().toString();
            session.getAttributes().put("viewerId", viewerId);
            room.viewers.put(viewerId, session);
            if (room.candidateSession != null && room.candidateSession.isOpen()) {
                sendJson(session, msg("candidate-joined", null));
                sendJson(room.candidateSession, msg("viewer-joined", viewerId));
            } else {
                sendJson(session, msg("candidate-waiting", null));
            }
        }
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        ProctorIdentity id = identity(session);
        if (id == null) return;
        Room room = rooms.get(id.roomKey());
        if (room == null) return;
        try {
            JsonNode payload = mapper.readTree(message.getPayload());
            String type = payload.path("type").asText("");
            if ("ping".equals(type)) {
                sendJson(session, msg("pong", null));
                return;
            }
            if (id.role() == Role.CANDIDATE_ROOM) {
                return;
            }
            if (id.role() == Role.CANDIDATE) {
                String viewerId = payload.path("viewerId").asText("");
                WebSocketSession target = room.viewers.get(viewerId);
                if (target != null && target.isOpen()) {
                    sendJson(target, payload);
                }
            } else {
                String viewerId = (String) session.getAttributes().get("viewerId");
                WebSocketSession candidate = room.candidateSession;
                if (candidate != null && candidate.isOpen() && viewerId != null) {
                    ObjectNode copy = payload.isObject() ? ((ObjectNode) payload).deepCopy() : mapper.createObjectNode();
                    copy.put("viewerId", viewerId);
                    sendJson(candidate, copy);
                }
            }
        } catch (Exception ex) {
            log.debug("Ignoring malformed proctor signaling message: {}", ex.getMessage());
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        ProctorIdentity id = identity(session);
        if (id == null) return;
        Room room = rooms.get(id.roomKey());
        if (room == null) return;
        if (id.role() == Role.CANDIDATE) {
            if (room.candidateSession != null && room.candidateSession.getId().equals(session.getId())) {
                room.candidateSession = null;
                for (WebSocketSession viewer : room.viewers.values()) {
                    sendJson(viewer, msg("candidate-left", null));
                }
            }
        } else if (id.role() == Role.CANDIDATE_ROOM) {
            String listenerId = (String) session.getAttributes().get("listenerId");
            if (listenerId != null) {
                room.roomListeners.remove(listenerId);
            }
        } else {
            String viewerId = (String) session.getAttributes().get("viewerId");
            if (viewerId != null) {
                room.viewers.remove(viewerId);
                WebSocketSession candidate = room.candidateSession;
                if (candidate != null && candidate.isOpen()) {
                    sendJson(candidate, msg("viewer-left", viewerId));
                }
            }
        }
        if (room.candidateSession == null && room.viewers.isEmpty() && room.roomListeners.isEmpty()) {
            rooms.remove(id.roomKey(), room);
        }
    }

    /** Immediately broadcasts a proctor termination event to all active room listeners, viewers, and phone camera. */
    public void notifyTerminated(String tenantId, long interviewId, String reason) {
        broadcastRoomEvent(tenantId + ":" + interviewId, "proctor-terminated", reason);
    }

    /** Broadcasts interview completion so the phone camera and viewers stop streaming automatically. */
    public void notifyCompleted(String tenantId, long interviewId) {
        broadcastRoomEvent(tenantId + ":" + interviewId, "proctor-completed", null);
    }

    /** Broadcasts assessment termination so the phone camera and viewers stop streaming automatically. */
    public void notifyAssessmentTerminated(String tenantId, long submissionId, String reason) {
        if (tenantId == null || tenantId.isBlank()) return;
        broadcastRoomEvent(tenantId + ":assessment:" + submissionId, "proctor-terminated", reason);
    }

    /** Broadcasts assessment completion so the phone camera and viewers stop streaming automatically. */
    public void notifyAssessmentCompleted(String tenantId, long submissionId) {
        if (tenantId == null || tenantId.isBlank()) return;
        broadcastRoomEvent(tenantId + ":assessment:" + submissionId, "proctor-completed", null);
    }

    private void broadcastRoomEvent(String roomKey, String type, String reason) {
        if (roomKey == null || roomKey.isBlank() || roomKey.startsWith("null:")) return;
        Room room = rooms.remove(roomKey);
        if (room == null) return;
        ObjectNode node = mapper.createObjectNode().put("type", type);
        if (reason != null) {
            node.put("reason", reason);
        }
        for (WebSocketSession listener : room.roomListeners.values()) {
            sendJson(listener, node);
            closeQuietly(listener);
        }
        for (WebSocketSession viewer : room.viewers.values()) {
            sendJson(viewer, node);
            closeQuietly(viewer);
        }
        if (room.candidateSession != null) {
            sendJson(room.candidateSession, node);
            closeQuietly(room.candidateSession);
        }
    }

    private void closeQuietly(WebSocketSession session) {
        if (session == null || !session.isOpen()) return;
        synchronized (session) {
            try {
                session.close(CloseStatus.NORMAL);
            } catch (IOException ignored) {}
        }
    }

    private ObjectNode msg(String type, String viewerId) {
        ObjectNode node = mapper.createObjectNode().put("type", type);
        if (viewerId != null) node.put("viewerId", viewerId);
        return node;
    }

    private void sendJson(WebSocketSession session, JsonNode node) {
        if (session == null || !session.isOpen()) return;
        synchronized (session) {
            try {
                session.sendMessage(new TextMessage(mapper.writeValueAsString(node)));
            } catch (IOException ignored) {}
        }
    }

    private static ProctorIdentity identity(WebSocketSession session) {
        Object val = session.getAttributes().get("proctorIdentity");
        return val instanceof ProctorIdentity pi ? pi : null;
    }
}
