package com.ritesh.space_debris_collision.client;

import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;

import java.io.IOException;
import java.time.Duration;

@Component
@RequiredArgsConstructor
public class CelesTrakClient {

    private final WebClient webClient;

    public String fetchTleData(String group) throws IOException {

        String url = "https://celestrak.org/NORAD/elements/gp.php?GROUP=" + group + "&FORMAT=tle";
        Duration timeout = "starlink".equalsIgnoreCase(group)
                ? Duration.ofSeconds(60)
                : Duration.ofSeconds(25);

        return webClient
                .get()
                .uri(url)
                .header(HttpHeaders.USER_AGENT, "SpaceTrace/1.0")
                .retrieve()
                .bodyToMono(String.class)
                .block(timeout);

    }

}
