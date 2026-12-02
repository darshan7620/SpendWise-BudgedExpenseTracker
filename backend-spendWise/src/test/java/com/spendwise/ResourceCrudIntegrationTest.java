package com.spendwise;

import com.jayway.jsonpath.JsonPath;
import com.spendwise.entity.Budget;
import com.spendwise.entity.Category;
import com.spendwise.entity.GoalStatus;
import com.spendwise.entity.PaymentMethod;
import com.spendwise.entity.SavingsGoal;
import com.spendwise.entity.Transaction;
import com.spendwise.entity.TransactionType;
import com.spendwise.entity.User;
import com.spendwise.repository.BudgetRepository;
import com.spendwise.repository.CategoryRepository;
import com.spendwise.repository.SavingsGoalRepository;
import com.spendwise.repository.TransactionRepository;
import com.spendwise.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * CRUD coverage for the unauthenticated single-user application. Each test is
 * transactional so data created by one method cannot leak into another.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:p7cruddb;NON_KEYWORDS=MONTH,YEAR",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false"
})
class ResourceCrudIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private TransactionRepository transactionRepository;

    @Autowired
    private BudgetRepository budgetRepository;

    @Autowired
    private SavingsGoalRepository savingsGoalRepository;

    @Autowired
    private UserRepository userRepository;

    private long createCategory(String name, String type) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/categories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryName\":\"" + name + "\",\"type\":\"" + type + "\",\"description\":\"d\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.categoryId")).longValue();
    }

    private long createTransaction(String title, String amount, String type, String date, Long categoryId) throws Exception {
        String body = "{\"title\":\"" + title + "\",\"amount\":" + amount + ",\"type\":\"" + type
                + "\",\"transactionDate\":\"" + date + "\",\"paymentMethod\":\"CARD\""
                + (categoryId != null ? ",\"categoryId\":" + categoryId : "") + "}";
        MvcResult result = mockMvc.perform(post("/api/v1/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.transactionId")).longValue();
    }

    private long createBudget(long categoryId, String limit, int month, int year) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"limitAmount\":" + limit + ",\"month\":" + month + ",\"year\":" + year + ",\"categoryId\":" + categoryId + "}"))
                .andExpect(status().isCreated())
                .andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.budgetId")).longValue();
    }

    private long createGoal(String name, String target, String current, String date) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/goals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"goalName\":\"" + name + "\",\"targetAmount\":" + target + ",\"currentAmount\":" + current + ",\"targetDate\":\"" + date + "\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.goalId")).longValue();
    }

    // ---------------- Transactions ----------------

    @Test
    void transactionLifecycleCreateListFilterUpdateDelete() throws Exception {
        long food = createCategory("Food", "EXPENSE");
        long salary = createCategory("Salary", "INCOME");
        createTransaction("Lunch", "200.00", "EXPENSE", "2026-01-10", food);
        createTransaction("Bus", "50.00", "EXPENSE", "2026-01-11", null);
        createTransaction("Pay", "5000.00", "INCOME", "2026-01-05", salary);
        createTransaction("Old", "10.00", "EXPENSE", "2025-12-31", null);

        mockMvc.perform(get("/api/v1/transactions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content.length()").value(4))
                .andExpect(jsonPath("$.totalElements").value(4));

        mockMvc.perform(get("/api/v1/transactions").param("type", "EXPENSE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3));

        mockMvc.perform(get("/api/v1/transactions").param("categoryId", String.valueOf(food)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].title").value("Lunch"));

        mockMvc.perform(get("/api/v1/transactions").param("startDate", "2026-01-01").param("endDate", "2026-01-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(3));

        mockMvc.perform(get("/api/v1/transactions").param("title", "lun"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));

        mockMvc.perform(get("/api/v1/transactions").param("startDate", "2026-02-01").param("endDate", "2026-01-01"))
                .andExpect(status().isBadRequest());

        long id = createTransaction("Gym", "75.00", "EXPENSE", "2026-01-20", null);
        mockMvc.perform(put("/api/v1/transactions/" + id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Gym (updated)\",\"amount\":80.00,\"type\":\"EXPENSE\",\"transactionDate\":\"2026-01-20\",\"paymentMethod\":\"UPI\",\"categoryId\":" + food + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Gym (updated)"))
                .andExpect(jsonPath("$.categoryId").value(food));

        mockMvc.perform(get("/api/v1/transactions/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(80.0));

        mockMvc.perform(delete("/api/v1/transactions/" + id))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/transactions/" + id))
                .andExpect(status().isNotFound());
    }

    @Test
    void transactionWithMismatchedCategoryTypeRejected() throws Exception {
        long incomeCategory = createCategory("IncomeCat", "INCOME");
        mockMvc.perform(post("/api/v1/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Bad\",\"amount\":10,\"type\":\"EXPENSE\",\"transactionDate\":\"2026-01-01\",\"paymentMethod\":\"CASH\",\"categoryId\":" + incomeCategory + "}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void transactionWithUnknownCategoryReturnsNotFound() throws Exception {
        mockMvc.perform(post("/api/v1/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Bad\",\"amount\":10,\"type\":\"EXPENSE\",\"transactionDate\":\"2026-01-01\",\"paymentMethod\":\"CASH\",\"categoryId\":987654}"))
                .andExpect(status().isNotFound());
    }

    // ---------------- Categories ----------------

    @Test
    void categoryLifecycleAndDuplicateRejected() throws Exception {
        long id = createCategory("Groceries", "EXPENSE");

        mockMvc.perform(get("/api/v1/categories/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isPredefined").value(false))
                .andExpect(jsonPath("$.ownerId").isNotEmpty());

        mockMvc.perform(post("/api/v1/categories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryName\":\"Groceries\",\"type\":\"EXPENSE\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/v1/categories/" + id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryName\":\"Groceries & Home\",\"type\":\"EXPENSE\",\"description\":\"upd\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categoryName").value("Groceries & Home"));

        mockMvc.perform(delete("/api/v1/categories/" + id))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/categories/" + id))
                .andExpect(status().isNotFound());
    }

    @Test
    void categoryReferencedByTransactionCannotBeDeleted() throws Exception {
        long id = createCategory("InUse", "EXPENSE");
        createTransaction("Uses category", "10.00", "EXPENSE", "2026-01-01", id);
        mockMvc.perform(delete("/api/v1/categories/" + id))
                .andExpect(status().isBadRequest());
    }

    @Test
    void predefinedCategoryIsVisibleButImmutable() throws Exception {
        Category predefined = new Category();
        predefined.setCategoryName("Shared-" + UUID.randomUUID());
        predefined.setType(TransactionType.EXPENSE);
        predefined.setDescription("system");
        predefined.setOwner(null);
        Category saved = categoryRepository.save(predefined);

        mockMvc.perform(get("/api/v1/categories/" + saved.getCategoryId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isPredefined").value(true))
                .andExpect(jsonPath("$.ownerId").doesNotExist());

        mockMvc.perform(put("/api/v1/categories/" + saved.getCategoryId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryName\":\"Hacked\",\"type\":\"EXPENSE\"}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/v1/categories/" + saved.getCategoryId()))
                .andExpect(status().isBadRequest());
    }

    // ---------------- Budgets ----------------

    @Test
    void budgetLifecycleWithServerCalculatedIndicators() throws Exception {
        long rent = createCategory("Rent", "EXPENSE");
        createTransaction("Rent part 1", "500.00", "EXPENSE", "2026-03-05", rent);
        createTransaction("Rent part 2", "350.00", "EXPENSE", "2026-03-06", rent);
        createTransaction("Ignored income", "9999.00", "INCOME", "2026-03-07", null);
        createTransaction("Other month", "999.00", "EXPENSE", "2026-04-01", rent);

        long budgetId = createBudget(rent, "1000.00", 3, 2026);

        mockMvc.perform(get("/api/v1/budgets/" + budgetId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spentAmount").value(850.0))
                .andExpect(jsonPath("$.remainingAmount").value(150.0))
                .andExpect(jsonPath("$.percentageUsed").value(85.0))
                .andExpect(jsonPath("$.warningStatus").value("WARNING"));

        createTransaction("Rent part 3", "200.00", "EXPENSE", "2026-03-20", rent);

        mockMvc.perform(get("/api/v1/budgets/" + budgetId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spentAmount").value(1050.0))
                .andExpect(jsonPath("$.remainingAmount").value(0.0))
                .andExpect(jsonPath("$.percentageUsed").value(105.0))
                .andExpect(jsonPath("$.warningStatus").value("EXCEEDED"));

        mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"limitAmount\":100,\"month\":3,\"year\":2026,\"categoryId\":" + rent + "}"))
                .andExpect(status().isBadRequest());

        mockMvc.perform(put("/api/v1/budgets/" + budgetId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"limitAmount\":2000.00,\"month\":3,\"year\":2026,\"categoryId\":" + rent + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.limitAmount").value(2000.0))
                .andExpect(jsonPath("$.warningStatus").value("NORMAL"));

        mockMvc.perform(delete("/api/v1/budgets/" + budgetId))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/budgets/" + budgetId))
                .andExpect(status().isNotFound());
    }

    // ---------------- Savings goals ----------------

    @Test
    void savingsGoalLifecycleAndProgress() throws Exception {
        long id = createGoal("Emergency", "1000.00", "200.00", "2026-12-31");

        mockMvc.perform(get("/api/v1/goals/" + id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.progressPercentage").value(20.0))
                .andExpect(jsonPath("$.remainingAmount").value(800.0))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));

        mockMvc.perform(patch("/api/v1/goals/" + id + "/progress")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountToAdd\":300.00}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentAmount").value(500.0))
                .andExpect(jsonPath("$.progressPercentage").value(50.0))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));

        mockMvc.perform(patch("/api/v1/goals/" + id + "/progress")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountToAdd\":900.00}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentAmount").value(1000.0))
                .andExpect(jsonPath("$.progressPercentage").value(100.0))
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        mockMvc.perform(delete("/api/v1/goals/" + id))
                .andExpect(status().isNoContent());
    }

    @Test
    void progressOnCancelledGoalRejected() throws Exception {
        long id = createGoal("Vacation", "5000.00", "0.00", "2026-12-31");
        SavingsGoal goal = savingsGoalRepository.findById(id).orElseThrow();
        goal.setStatus(GoalStatus.CANCELLED);
        savingsGoalRepository.save(goal);

        mockMvc.perform(patch("/api/v1/goals/" + id + "/progress")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountToAdd\":100.00}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void savingsGoalValidationRejectsNonPositiveTarget() throws Exception {
        mockMvc.perform(post("/api/v1/goals")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"goalName\":\"Bad\",\"targetAmount\":0,\"currentAmount\":0,\"targetDate\":\"2026-12-31\"}"))
                .andExpect(status().isBadRequest());
    }

    // ---------------- Preservation of pre-existing data ----------------

    @Test
    void recordsOwnedByLegacyUsersRemainVisibleAndEditable() throws Exception {
        User legacy = new User();
        legacy.setEmail("legacy+" + UUID.randomUUID() + "@example.com");
        legacy.setFullName("Legacy User");
        User savedLegacy = userRepository.saveAndFlush(legacy);

        Category category = new Category();
        category.setCategoryName("Legacy-" + UUID.randomUUID());
        category.setType(TransactionType.EXPENSE);
        category.setOwner(savedLegacy);
        Category savedCategory = categoryRepository.saveAndFlush(category);

        Transaction transaction = new Transaction();
        transaction.setTitle("Legacy salary");
        transaction.setAmount(new BigDecimal("100.00"));
        transaction.setType(TransactionType.INCOME);
        transaction.setTransactionDate(LocalDate.of(2026, 6, 1));
        transaction.setPaymentMethod(PaymentMethod.CASH);
        transaction.setUser(savedLegacy);
        Transaction savedTransaction = transactionRepository.saveAndFlush(transaction);

        Budget budget = new Budget();
        budget.setLimitAmount(new BigDecimal("500.00"));
        budget.setMonth(6);
        budget.setYear(2026);
        budget.setUser(savedLegacy);
        budget.setCategory(savedCategory);
        Budget savedBudget = budgetRepository.saveAndFlush(budget);

        SavingsGoal goal = new SavingsGoal();
        goal.setGoalName("Legacy goal " + UUID.randomUUID());
        goal.setTargetAmount(new BigDecimal("1000.00"));
        goal.setCurrentAmount(new BigDecimal("100.00"));
        goal.setTargetDate(LocalDate.of(2026, 12, 31));
        goal.setStatus(GoalStatus.IN_PROGRESS);
        goal.setUser(savedLegacy);
        SavingsGoal savedGoal = savingsGoalRepository.saveAndFlush(goal);

        mockMvc.perform(get("/api/v1/transactions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[?(@.transactionId == " + savedTransaction.getTransactionId() + ")]").isNotEmpty());
        mockMvc.perform(get("/api/v1/categories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[?(@.categoryId == " + savedCategory.getCategoryId() + ")]").isNotEmpty());
        mockMvc.perform(get("/api/v1/budgets"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.budgetId == " + savedBudget.getBudgetId() + ")]").isNotEmpty());
        mockMvc.perform(get("/api/v1/goals"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.goalId == " + savedGoal.getGoalId() + ")]").isNotEmpty());

        mockMvc.perform(get("/api/v1/transactions/" + savedTransaction.getTransactionId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Legacy salary"));

        mockMvc.perform(put("/api/v1/transactions/" + savedTransaction.getTransactionId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Legacy salary updated\",\"amount\":100.00,\"type\":\"INCOME\",\"transactionDate\":\"2026-06-01\",\"paymentMethod\":\"CASH\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Legacy salary updated"));

        mockMvc.perform(delete("/api/v1/budgets/" + savedBudget.getBudgetId()))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/api/v1/goals/" + savedGoal.getGoalId()))
                .andExpect(status().isNoContent());
    }
}
