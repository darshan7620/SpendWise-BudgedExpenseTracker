package com.spendwise;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationContext;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.Arrays;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Explicit regression coverage: every existing feature is reachable with no
 * token, and no JWT/security authentication beans remain in the context.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:p7noauthdb;NON_KEYWORDS=MONTH,YEAR",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false"
})
class LocalDemoIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ApplicationContext applicationContext;

    @Test
    void allFeatureEndpointsAreDirectlyAccessible() throws Exception {
        String[] paths = {
                "/api/v1/dashboard/summary",
                "/api/v1/dashboard/monthly-trends?months=3",
                "/api/v1/dashboard/category-breakdown?type=EXPENSE",
                "/api/v1/reports/monthly",
                "/api/v1/reports/yearly",
                "/api/v1/transactions",
                "/api/v1/categories",
                "/api/v1/budgets",
                "/api/v1/goals"
        };

        for (String path : paths) {
            mockMvc.perform(get(path)).andExpect(status().isOk());
        }
    }

    @Test
    void staleAuthorizationHeaderIsIgnored() throws Exception {
        mockMvc.perform(get("/api/v1/transactions")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer tampered.token.value"))
                .andExpect(status().isOk());
    }

    @Test
    void noAuthenticationBeansAreRegistered() {
        boolean staleBean = Arrays.stream(applicationContext.getBeanDefinitionNames())
                .anyMatch(name -> {
                    String lower = name.toLowerCase();
                    return lower.contains("jwt")
                            || lower.contains("securityfilter")
                            || lower.contains("passwordencoder")
                            || lower.contains("authenticationmanager")
                            || lower.equals("authcontroller")
                            || lower.equals("admincontroller");
                });
        assertTrue(!staleBean, "No JWT/security/authentication beans should be registered");
    }
}
