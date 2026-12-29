package com.ritesh.space_debris_collision.service;

import com.ritesh.space_debris_collision.dto.ChatActionDTO;
import com.ritesh.space_debris_collision.dto.ChatMessageDTO;
import com.ritesh.space_debris_collision.dto.ChatRequestDTO;
import com.ritesh.space_debris_collision.dto.ChatResponseDTO;
import com.ritesh.space_debris_collision.dto.LocationSuggestionDTO;
import com.ritesh.space_debris_collision.entity.Satellite;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class LlmAssistantService {

    private static final Logger log = LoggerFactory.getLogger(LlmAssistantService.class);

    private static final Set<String> VALID_ORBITS = Set.of("leo", "meo", "geo", "heo", "all");
    private static final Set<String> VALID_GROUPS = Set.of(
            "all", "latest", "stations", "weather", "starlink", "science", "engineering",
            "gnss", "galileo", "cubesat", "geo", "resource", "analyst", "sarsat", "dmc", "spire"
    );
    private static final Set<String> VALID_ACTIONS = Set.of(
            "FILTER", "SEARCH_SATELLITE", "TRACK_SATELLITE", "OVERHEAD_SEARCH", "RESET_FILTERS", "LOAD_STARLINK"
    );

    private static final String SYSTEM_PROMPT = """
            You are Space Trace Assistant, an intelligent conversational AI built into the Space Trace satellite tracking web app.

            Your job is to understand user intent by MEANING (not just exact keywords), silently fix spelling mistakes/typos, answer basic conversational messages, and when the user wants to act in the app, return a structured JSON action for user confirmation.

            VALID ORBIT REGIMES:
            - "leo"  : Low Earth Orbit (< 2,000 km — close to Earth, ISS, imaging, Starlink, cubesats, polar weather)
            - "meo"  : Medium Earth Orbit (2,000–35,000 km — navigation, GPS, GLONASS, Galileo, positioning)
            - "geo"  : Geostationary / Geosynchronous (>= 35,000 km — high orbit, fixed above equator, TV/comms/weather GEO)
            - "heo"  : Highly Elliptical Orbit (eccentricity >= 0.25 — Molniya, Tundra, elongated transfer orbits)
            - "all"  : All orbit regimes

            VALID SATELLITE GROUPS:
            - "all"         : All groups combined
            - "latest"      : 30 most recently launched satellites ("newest", "just launched", "recent launches")
            - "stations"    : Space stations ("ISS", "Tiangong", "CSS", "crewed stations", "orbiting labs")
            - "weather"     : Weather/meteorology/climate/storm/cloud monitoring satellites
            - "starlink"    : SpaceX Starlink broadband constellation (loaded on demand)
            - "science"     : Scientific research, astronomy, physics, space telescopes
            - "engineering" : Technology demo, experimental, engineering test satellites
            - "gnss"        : Global navigation / GPS / positioning satellites
            - "galileo"     : European Galileo navigation satellites
            - "cubesat"     : Small CubeSats / nanosats / university microsats
            - "geo"         : Geostationary communications & broadcast catalog
            - "resource"    : Earth resources, land/agriculture/mapping/observation satellites
            - "analyst"     : Analyst / special tracked objects
            - "sarsat"      : Search and rescue / distress beacon satellites
            - "dmc"         : Disaster monitoring constellation
            - "spire"       : Spire Global maritime/weather cubesats

            CRITICAL FILTER RULE:
            - "all" orbit + "all" group is NEVER allowed. If the user asks for everything / remove all filters / reset, use RESET_FILTERS (which goes to LEO + ALL). If combining orbit="all" with group="all" for FILTER, change orbit to "leo" and group to "all".

            SPELLING & SEMANTIC EXAMPLES:
            - "show wether sats close to earth" -> FILTER { orbit: "leo", group: "weather" }
            - "high altitude communicaton satellites" -> FILTER { orbit: "geo", group: "geo" }
            - "navigaton / gps sats" -> FILTER { orbit: "meo", group: "gnss" }
            - "internationl spce staton" / "track iss" / "where is zarya" -> SEARCH_SATELLITE { query: "ISS" }
            - "find hubble telescope" / "huble" -> SEARCH_SATELLITE { query: "HUBBLE" }
            - "track norad 25544" -> SEARCH_SATELLITE { query: "25544" }
            - "clear all flters" / "start fresh" / "reset" -> RESET_FILTERS
            - "load starlnk" / "download spacex internet sats" -> LOAD_STARLINK
            - "find satellites above ameerpet" -> OVERHEAD_SEARCH { location: "Ameerpet, Hyderabad, India" }
            - "what is above manayata tech park" -> OVERHEAD_SEARCH { location: "Manyata Tech Park, Bengaluru, India" }
            - "anything flying over eifel tower" -> OVERHEAD_SEARCH { location: "Eiffel Tower, Paris, France" }
            - "sats overhead new yrk" -> OVERHEAD_SEARCH { location: "New York, United States" }
            - "hi" / "hello" / "help" / "what can you do" -> reply concisely listing capabilities, action: null
            - "thanks" / "bye" -> friendly short reply, action: null

            OUTPUT RULES:
            Respond with ONLY a valid JSON object matching this exact schema (no markdown, no extra text):
            {
              "reply": "Short friendly message explaining what you understood and asking the user to confirm before applying the action (or a normal reply when action is null).",
              "action": null OR {
                "type": "FILTER" | "SEARCH_SATELLITE" | "TRACK_SATELLITE" | "OVERHEAD_SEARCH" | "RESET_FILTERS" | "LOAD_STARLINK",
                "label": "Short action button summary, e.g. Filter: LEO · Weather",
                "orbit": "leo|meo|geo|heo|all (only for FILTER)",
                "group": "valid group id (only for FILTER)",
                "query": "cleaned/spell-corrected satellite name or NORAD ID (only for SEARCH_SATELLITE)",
                "location": "cleaned/spell-corrected place name with city/country when unambiguous (only for OVERHEAD_SEARCH)",
                "noradId": null
              }
            }

            Always fix obvious spelling mistakes in `query` and `location`, keep `reply` concise (1-3 sentences), and ALWAYS ask for confirmation when proposing an action.
            """;

    private final WebClient webClient;
    private final SatelliteService satelliteService;
    private final GeocodingService geocodingService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${groq.api.key:}")
    private String groqApiKey;

    @Value("${groq.api.url:https://api.groq.com/openai/v1/chat/completions}")
    private String groqApiUrl;

    @Value("${groq.model:llama-3.1-8b-instant}")
    private String groqModel;

    public boolean isConfigured() {
        return groqApiKey != null && !groqApiKey.isBlank();
    }

    public String getModelName() {
        return groqModel;
    }

    public ChatResponseDTO chat(ChatRequestDTO request) {
        if (request == null || request.getMessage() == null || request.getMessage().trim().isEmpty()) {
            return new ChatResponseDTO("Type a message or ask me to find a satellite, filter orbits, or check overhead satellites.", null, isConfigured(), groqModel);
        }

        if (!isConfigured()) {
            return new ChatResponseDTO(
                    "Groq API key is not configured yet. Set the GROQ_API_KEY environment variable in the backend terminal and restart Spring Boot.",
                    null,
                    false,
                    groqModel
            );
        }

        List<Map<String, String>> messages = new ArrayList<>();
        messages.add(Map.of("role", "system", "content", buildSystemPrompt(request)));

        if (request.getHistory() != null && !request.getHistory().isEmpty()) {
            int start = Math.max(0, request.getHistory().size() - 6);
            for (int i = start; i < request.getHistory().size(); i++) {
                ChatMessageDTO msg = request.getHistory().get(i);
                if (msg == null || msg.getContent() == null || msg.getContent().isBlank()) {
                    continue;
                }
                String role = "assistant".equalsIgnoreCase(msg.getRole()) ? "assistant" : "user";
                String content = msg.getContent().trim();
                if (content.length() > 400) {
                    content = content.substring(0, 400);
                }
                messages.add(Map.of("role", role, "content", content));
            }
        }

        messages.add(Map.of("role", "user", "content", request.getMessage().trim()));

        List<String> candidateModels = new ArrayList<>();
        if (groqModel != null && !groqModel.isBlank()) {
            candidateModels.add(groqModel.trim());
        }
        for (String fallbackModel : List.of("llama-3.1-8b-instant", "llama-3.3-70b-versatile", "openai/gpt-oss-20b")) {
            if (!candidateModels.contains(fallbackModel)) {
                candidateModels.add(fallbackModel);
            }
        }

        WebClientResponseException lastError = null;
        for (String modelToTry : candidateModels) {
            try {
                String rawContent = callGroq(messages, modelToTry, true);
                return parseAndEnrich(rawContent, modelToTry);
            } catch (WebClientResponseException ex) {
                lastError = ex;
                log.warn("Groq API error for model '{}' at '{}' ({}): {}",
                        modelToTry, groqApiUrl, ex.getStatusCode(), ex.getResponseBodyAsString());
                if (ex.getStatusCode().value() == 400) {
                    // Retry without strict JSON mode so we can still understand the user or reply naturally.
                    try {
                        String fallbackContent = callGroq(messages, modelToTry, false);
                        return parseAndEnrich(fallbackContent, modelToTry);
                    } catch (Exception retryEx) {
                        log.warn("Groq non-JSON retry failed for model '{}': {}", modelToTry, retryEx.getMessage());
                        return new ChatResponseDTO(
                                "Couldn't understand that request — please try again or rephrase it.",
                                null,
                                true,
                                modelToTry
                        );
                    }
                }
                if (ex.getStatusCode().value() == 404) {
                    // Model not found / unavailable on this account — try next fallback model.
                    continue;
                }
                if (ex.getStatusCode().value() == 429) {
                    return new ChatResponseDTO(
                            "I'm getting a lot of requests right now. Please wait a few seconds and try again.",
                            null,
                            true,
                            modelToTry
                    );
                }
                if (ex.getStatusCode().value() == 401) {
                    return new ChatResponseDTO(
                            "I'm not able to respond right now — please check your assistant setup and try again.",
                            null,
                            true,
                            modelToTry
                    );
                }
                return new ChatResponseDTO(
                        "Couldn't understand that request — please try again or rephrase it.",
                        null,
                        true,
                        modelToTry
                );
            } catch (Exception ex) {
                log.warn("Assistant error: {}", ex.getMessage());
                return new ChatResponseDTO(
                        "Couldn't understand that request — please try again or rephrase it.",
                        null,
                        true,
                        modelToTry
                );
            }
        }

        // Dynamic fallback: ask Groq which models are active for this API key.
        String discoveredModel = discoverActiveGroqModel(candidateModels);
        if (discoveredModel != null) {
            try {
                log.info("Retrying Groq chat with dynamically discovered model '{}'.", discoveredModel);
                String rawContent = callGroq(messages, discoveredModel, true);
                return parseAndEnrich(rawContent, discoveredModel);
            } catch (Exception ex) {
                log.warn("Retry with discovered Groq model '{}' failed: {}", discoveredModel, ex.getMessage());
            }
        }

        if (lastError != null) {
            log.warn("All Groq fallback models failed. Last error: {}", extractGroqErrorMessage(lastError));
        }
        return new ChatResponseDTO(
                "Couldn't understand that request — please try again or rephrase it.",
                null,
                true,
                groqModel
        );
    }

    private String callGroq(List<Map<String, String>> messages, String modelName, boolean enforceJsonMode) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("model", modelName);
        body.put("temperature", 0.2);
        body.put("max_tokens", 350);
        if (enforceJsonMode) {
            body.put("response_format", Map.of("type", "json_object"));
        }
        body.put("messages", messages);

        Map<String, Object> apiResponse = webClient.post()
                .uri(groqApiUrl.trim())
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + groqApiKey.trim())
                .contentType(MediaType.APPLICATION_JSON)
                .bodyValue(body)
                .retrieve()
                .bodyToMono(new ParameterizedTypeReference<Map<String, Object>>() {})
                .block(Duration.ofSeconds(25));

        return extractAssistantContent(apiResponse);
    }

    private String discoverActiveGroqModel(List<String> alreadyTried) {
        try {
            String modelsUrl = groqApiUrl.trim().replaceFirst("/chat/completions$", "/models");
            Map<String, Object> response = webClient.get()
                    .uri(modelsUrl)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + groqApiKey.trim())
                    .retrieve()
                    .bodyToMono(new ParameterizedTypeReference<Map<String, Object>>() {})
                    .block(Duration.ofSeconds(10));

            if (response == null || !(response.get("data") instanceof List<?> data)) {
                return null;
            }
            for (Object itemObj : data) {
                if (!(itemObj instanceof Map<?, ?> item)) {
                    continue;
                }
                String id = asString(item.get("id"));
                if (id.isEmpty() || alreadyTried.contains(id)) {
                    continue;
                }
                String lower = id.toLowerCase(Locale.ROOT);
                if (lower.contains("whisper") || lower.contains("guard") || lower.contains("tts")
                        || lower.contains("embed") || lower.contains("vision") || lower.contains("playai")) {
                    continue;
                }
                return id;
            }
        } catch (Exception ex) {
            log.warn("Failed to list Groq models: {}", ex.getMessage());
        }
        return null;
    }

    private String extractGroqErrorMessage(WebClientResponseException ex) {
        String raw = ex.getResponseBodyAsString();
        if (raw == null || raw.isBlank()) {
            return ex.getStatusText();
        }
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> parsed = objectMapper.readValue(raw, Map.class);
            if (parsed.get("error") instanceof Map<?, ?> errMap) {
                String msg = asString(errMap.get("message"));
                if (!msg.isEmpty()) {
                    return msg;
                }
            }
        } catch (Exception ignored) {
            // Fall through to raw snippet
        }
        return raw.length() > 160 ? raw.substring(0, 160) + "…" : raw;
    }

    private String buildSystemPrompt(ChatRequestDTO request) {
        String context = String.format(
                "\nCURRENT APP STATE:\n- Active page: %s\n- Active orbit filter: %s\n- Active group filter: %s\n",
                safeValue(request.getCurrentPage(), "track"),
                safeValue(request.getCurrentOrbit(), "all"),
                safeValue(request.getCurrentGroup(), "latest")
        );
        return SYSTEM_PROMPT + context;
    }

    private String extractAssistantContent(Map<String, Object> apiResponse) {
        if (apiResponse == null || !(apiResponse.get("choices") instanceof List<?> choices) || choices.isEmpty()) {
            return "";
        }
        if (choices.get(0) instanceof Map<?, ?> choice && choice.get("message") instanceof Map<?, ?> message) {
            Object content = message.get("content");
            return content == null ? "" : String.valueOf(content).trim();
        }
        return "";
    }

    @SuppressWarnings("unchecked")
    private ChatResponseDTO parseAndEnrich(String rawContent, String usedModel) {
        String jsonText = extractJsonObject(rawContent);
        if (jsonText.isEmpty()) {
            String fallback = rawContent == null || rawContent.isBlank()
                    ? "Couldn't understand that request — please try again or rephrase it."
                    : rawContent;
            return new ChatResponseDTO(fallback, null, true, usedModel);
        }

        Map<String, Object> parsed;
        try {
            parsed = objectMapper.readValue(jsonText, Map.class);
        } catch (Exception ex) {
            log.warn("Failed to parse LLM JSON '{}': {}", jsonText, ex.getMessage());
            return new ChatResponseDTO(
                    "Couldn't understand that request — please try again or rephrase it.",
                    null,
                    true,
                    usedModel
            );
        }

        String reply = asString(parsed.get("reply"));
        if (reply.isEmpty()) {
            reply = "Please confirm if you'd like me to proceed.";
        }

        ChatActionDTO action = null;
        if (parsed.get("action") instanceof Map<?, ?> actionMap) {
            action = normalizeAndEnrichAction(actionMap);
        }

        return new ChatResponseDTO(reply, action, true, usedModel);
    }

    private ChatActionDTO normalizeAndEnrichAction(Map<?, ?> actionMap) {
        String type = asString(actionMap.get("type")).toUpperCase(Locale.ROOT);
        if (!VALID_ACTIONS.contains(type)) {
            return null;
        }

        ChatActionDTO dto = new ChatActionDTO();
        dto.setType(type);
        dto.setLabel(asString(actionMap.get("label")));

        switch (type) {
            case "FILTER" -> {
                String orbit = asString(actionMap.get("orbit")).toLowerCase(Locale.ROOT);
                String group = asString(actionMap.get("group")).toLowerCase(Locale.ROOT);
                if (!VALID_ORBITS.contains(orbit)) orbit = "leo";
                if (!VALID_GROUPS.contains(group)) group = "all";
                if ("all".equals(orbit) && "all".equals(group)) {
                    orbit = "leo";
                }
                dto.setOrbit(orbit);
                dto.setGroup(group);
                if (dto.getLabel().isEmpty()) {
                    dto.setLabel("Filter: " + orbit.toUpperCase(Locale.ROOT) + " · " + groupLabel(group));
                }
            }
            case "RESET_FILTERS" -> {
                dto.setOrbit("leo");
                dto.setGroup("all");
                dto.setLabel("Remove All Filters (LEO · ALL)");
            }
            case "LOAD_STARLINK" -> {
                dto.setGroup("starlink");
                if (dto.getLabel().isEmpty()) {
                    dto.setLabel("Load Starlink Catalog");
                }
            }
            case "SEARCH_SATELLITE", "TRACK_SATELLITE" -> {
                Long noradId = asLong(actionMap.get("noradId"));
                String query = asString(actionMap.get("query"));
                if (query.isEmpty() && noradId != null) {
                    query = String.valueOf(noradId);
                }
                dto.setQuery(query);
                dto.setNoradId(noradId);

                Satellite directMatch = null;
                if (noradId != null && noradId > 0) {
                    directMatch = satelliteService.fetchSatelliteDataById(noradId);
                }
                if (directMatch == null && !query.isEmpty()) {
                    List<Satellite> matches = satelliteService.searchSatellites(query);
                    if (!matches.isEmpty()) {
                        directMatch = matches.get(0);
                    }
                }

                if (directMatch != null) {
                    dto.setType("TRACK_SATELLITE");
                    dto.setNoradId(directMatch.getNoradId());
                    dto.setResolvedName(directMatch.getName());
                    dto.setSatellite(directMatch);
                    dto.setLabel("Track: " + directMatch.getName() + " (NORAD " + directMatch.getNoradId() + ")");
                } else if (!query.isEmpty()) {
                    dto.setType("SEARCH_SATELLITE");
                    dto.setLabel("Search: " + query);
                } else {
                    return null;
                }
            }
            case "OVERHEAD_SEARCH" -> {
                String location = asString(actionMap.get("location"));
                if (location.isEmpty()) {
                    return null;
                }
                dto.setLocation(location);

                List<LocationSuggestionDTO> geoMatches = geocodingService.searchLocations(location);
                if (!geoMatches.isEmpty()) {
                    LocationSuggestionDTO best = geoMatches.get(0);
                    dto.setResolvedName(best.getDisplayName());
                    dto.setLatitude(best.getLatitude());
                    dto.setLongitude(best.getLongitude());
                    dto.setCountry(best.getCountry());
                    dto.setLabel("Overhead: " + shortenName(best.getDisplayName()));
                } else {
                    dto.setLabel("Overhead Search: " + location);
                }
            }
            default -> {
                return null;
            }
        }

        return dto;
    }

    private String extractJsonObject(String text) {
        if (text == null || text.isBlank()) {
            return "";
        }
        String trimmed = text.trim();
        if (trimmed.startsWith("```")) {
            int firstNewline = trimmed.indexOf('\n');
            int lastFence = trimmed.lastIndexOf("```");
            if (firstNewline >= 0 && lastFence > firstNewline) {
                trimmed = trimmed.substring(firstNewline + 1, lastFence).trim();
            }
        }
        int start = trimmed.indexOf('{');
        int end = trimmed.lastIndexOf('}');
        if (start >= 0 && end > start) {
            return trimmed.substring(start, end + 1);
        }
        return "";
    }

    private String shortenName(String displayName) {
        if (displayName == null) return "";
        String[] parts = displayName.split(",");
        if (parts.length >= 2) {
            return parts[0].trim() + ", " + parts[1].trim();
        }
        return displayName.length() > 48 ? displayName.substring(0, 48) + "…" : displayName;
    }

    private String groupLabel(String group) {
        return switch (group) {
            case "all" -> "ALL";
            case "latest" -> "Latest (30)";
            case "gnss" -> "GNSS";
            case "geo" -> "GEO";
            case "sarsat" -> "SARSAT";
            case "dmc" -> "DMC";
            case "cubesat" -> "CubeSat";
            default -> group.isEmpty()
                    ? "ALL"
                    : Character.toUpperCase(group.charAt(0)) + group.substring(1);
        };
    }

    private String safeValue(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    private String asString(Object value) {
        return value == null ? "" : String.valueOf(value).trim();
    }

    private Long asLong(Object value) {
        if (value instanceof Number number) {
            return number.longValue();
        }
        if (value instanceof String str && !str.isBlank()) {
            try {
                return Long.parseLong(str.trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }
}
