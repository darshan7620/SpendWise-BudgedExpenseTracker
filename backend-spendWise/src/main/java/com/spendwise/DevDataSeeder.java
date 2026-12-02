package com.spendwise;

import com.spendwise.entity.Category;
import com.spendwise.entity.TransactionType;
import com.spendwise.repository.CategoryRepository;
import com.spendwise.service.LocalUserProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Idempotent development seed data. Active only with the "dev" Spring profile.
 *
 * <p>Seeds the single local data owner and the predefined/shared categories
 * when missing. Existing rows are never updated or deleted. There are no demo
 * accounts, passwords or roles to configure.</p>
 */
@Component
@Profile("dev")
public class DevDataSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DevDataSeeder.class);

    private record SeedCategory(String name, TransactionType type, String description) {
    }

    private static final List<SeedCategory> PREDEFINED_CATEGORIES = List.of(
            new SeedCategory("Groceries", TransactionType.EXPENSE, "Food and household supplies"),
            new SeedCategory("Rent", TransactionType.EXPENSE, "Housing rent"),
            new SeedCategory("Utilities", TransactionType.EXPENSE, "Electricity, water and internet"),
            new SeedCategory("Transport", TransactionType.EXPENSE, "Fuel, tickets and commuting"),
            new SeedCategory("Dining", TransactionType.EXPENSE, "Restaurants and takeaway"),
            new SeedCategory("Health", TransactionType.EXPENSE, "Medical and wellness"),
            new SeedCategory("Entertainment", TransactionType.EXPENSE, "Leisure and subscriptions"),
            new SeedCategory("Shopping", TransactionType.EXPENSE, "General purchases"),
            new SeedCategory("Education", TransactionType.EXPENSE, "Books, courses and fees"),
            new SeedCategory("Other Expense", TransactionType.EXPENSE, "Miscellaneous expenses"),
            new SeedCategory("Salary", TransactionType.INCOME, "Employment income"),
            new SeedCategory("Freelance", TransactionType.INCOME, "Contract work"),
            new SeedCategory("Business", TransactionType.INCOME, "Business income"),
            new SeedCategory("Investments", TransactionType.INCOME, "Investment returns"),
            new SeedCategory("Gifts", TransactionType.INCOME, "Gifts received"),
            new SeedCategory("Other Income", TransactionType.INCOME, "Miscellaneous income")
    );

    private final CategoryRepository categoryRepository;
    private final LocalUserProvider localUserProvider;

    public DevDataSeeder(CategoryRepository categoryRepository,
                         LocalUserProvider localUserProvider) {
        this.categoryRepository = categoryRepository;
        this.localUserProvider = localUserProvider;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        localUserProvider.getLocalUser();
        seedPredefinedCategories();
    }

    private void seedPredefinedCategories() {
        int created = 0;
        for (SeedCategory item : PREDEFINED_CATEGORIES) {
            if (categoryRepository.findByCategoryNameAndOwnerIsNullAndType(item.name(), item.type()).isPresent()) {
                continue;
            }
            Category category = new Category();
            category.setCategoryName(item.name());
            category.setType(item.type());
            category.setDescription(item.description());
            category.setOwner(null);
            categoryRepository.save(category);
            created++;
        }
        log.info("Development seed: {} predefined categories created, {} already present",
                created, PREDEFINED_CATEGORIES.size() - created);
    }
}
