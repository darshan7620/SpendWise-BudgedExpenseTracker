package com.spendwise;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Error-contract coverage after authentication removal. Business validation
 * responses are unchanged; auth-specific 401/403 handlers are gone.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:p7errordb;NON_KEYWORDS=MONTH,YEAR",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false"
})
class ApiErrorHandlingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void unknownEndpointReturnsNotFound() throws Exception {
        mockMvc.perform(get("/api/v1/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errorCode").value("NOT_FOUND"));
    }

    @Test
    void malformedJsonBodyReturnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/v1/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{not-json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"));
    }

    @Test
    void invalidEnumInBodyReturnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/v1/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"x\",\"amount\":10,\"type\":\"NOPE\",\"transactionDate\":\"2026-01-01\",\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"));
    }

    @Test
    void invalidEnumInQueryParamReturnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/v1/transactions").param("type", "BOGUS"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("BAD_REQUEST"));
    }

    @Test
    void missingRequiredBodyFieldsReturnsValidationErrors() throws Exception {
        mockMvc.perform(post("/api/v1/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fieldErrors").isNotEmpty());
    }

    @Test
    void nonexistentResourcesReturnNotFound() throws Exception {
        mockMvc.perform(get("/api/v1/transactions/999999")).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/categories/999999")).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/budgets/999999")).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/goals/999999")).andExpect(status().isNotFound());
    }

    @Test
    void invalidPathIdTypeReturnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/v1/transactions/not-a-number"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void removedAuthenticationEndpointsReturnNotFound() throws Exception {
        mockMvc.perform(post("/api/v1/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fullName\":\"x\",\"email\":\"x@example.com\",\"password\":\"secret123\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"x@example.com\",\"password\":\"secret123\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/auth/me"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/admin/users"))
                .andExpect(status().isNotFound());
    }
}
