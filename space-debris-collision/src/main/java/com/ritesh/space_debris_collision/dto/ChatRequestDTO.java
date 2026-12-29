package com.ritesh.space_debris_collision.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class ChatRequestDTO {

    private String message;

    private List<ChatMessageDTO> history;

    private String currentPage;

    private String currentOrbit;

    private String currentGroup;
}
