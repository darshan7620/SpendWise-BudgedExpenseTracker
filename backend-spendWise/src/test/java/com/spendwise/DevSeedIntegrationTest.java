package com.spendwise;

import com.spendwise.repository.CategoryRepository;
import com.spendwise.repository.UserRepository;
import com.spendwise.service.LocalUserProvider;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Transactional;

import java.nio.file.Files;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Verifies the new unauthenticated development seed and the non-destructive
 * Flyway migration that removes authentication-only columns.
 */
@SpringBootTest
@ActiveProfiles("dev")
@Transactional
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:p7seeddb;NON_KEYWORDS=MONTH,YEAR",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false"
})
class DevSeedIntegrationTest {

    @Autowired
    private DevDataSeeder devDataSeeder;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private LocalUserProvider localUserProvider;

    @Test
    void devSeedCreatesLocalUserAndPredefinedCategoriesOnlyOnce() throws Exception {
        assertTrue(userRepository.findByEmail(LocalUserProvider.LOCAL_EMAIL).isPresent());
        long categoriesBefore = categoryRepository.count();
        long usersBefore = userRepository.count();
        assertTrue(categoriesBefore >= 16);

        devDataSeeder.run(null);

        assertEquals(categoriesBefore, categoryRepository.count());
        assertEquals(usersBefore, userRepository.count());
        assertEquals(16, categoryRepository.findByOwnerIsNull().size());
    }

    @Test
    void schemaMigrationDoesNotTouchFinancialTables() throws Exception {
        ClassPathResource resource = new ClassPathResource("db/migration/V2__remove_authentication.sql");
        assertTrue(resource.exists());

        String sql = Files.readString(resource.getFile().toPath())
                .lines()
                .filter(line -> !line.trim().startsWith("--"))
                .collect(java.util.stream.Collectors.joining("\n"))
                .toLowerCase();
        assertTrue(sql.contains("drop column password"));
        assertTrue(sql.contains("drop column role"));
        assertTrue(sql.contains("drop column active"));
        assertTrue(sql.contains("insert ignore into users"));
        assertFalse(sql.contains("drop table"));
        assertFalse(sql.contains("truncate"));
        assertFalse(sql.contains("delete from"));
    }
}
