package com.spendwise;

import com.jayway.jsonpath.JsonPath;
import com.spendwise.entity.Category;
import com.spendwise.entity.PaymentMethod;
import com.spendwise.entity.Transaction;
import com.spendwise.entity.TransactionType;
import com.spendwise.entity.User;
import com.spendwise.repository.CategoryRepository;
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
import java.time.YearMonth;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Dashboard and reporting coverage for the unauthenticated application.
 * Reports include all transactions in the requested period, including records
 * belonging to pre-existing user rows.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:p5dashboarddb;NON_KEYWORDS=MONTH,YEAR",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false"
})
class DashboardReportingIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private TransactionRepository transactionRepository;

    @Autowired
    private UserRepository userRepository;

    private long createCategory(String name, String type) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/categories")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"categoryName\":\"" + name + "\",\"type\":\"" + type + "\",\"description\":\"test\"}"))
                .andExpect(status().isCreated())
                .andReturn();
        return ((Number) JsonPath.read(result.getResponse().getContentAsString(), "$.categoryId")).longValue();
    }

    private void createTransaction(String title, String amount, String type,
                                   String date, Long categoryId) throws Exception {
        String body = "{\"title\":\"" + title + "\",\"amount\":" + amount + ",\"type\":\"" + type
                + "\",\"transactionDate\":\"" + date + "\",\"paymentMethod\":\"CASH\""
                + (categoryId != null ? ",\"categoryId\":" + categoryId : "") + "}";
        mockMvc.perform(post("/api/v1/transactions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated());
    }

    private MvcResult performGet(String url) throws Exception {
        return mockMvc.perform(get(url))
                .andExpect(status().isOk())
                .andReturn();
    }

    private Number value(MvcResult result, String path) throws Exception {
        return JsonPath.read(result.getResponse().getContentAsString(), path);
    }

    private String text(MvcResult result, String path) throws Exception {
        return JsonPath.read(result.getResponse().getContentAsString(), path);
    }

    @Test
    void summaryCalculatesTotalsAndRespectsMonthBoundaries() throws Exception {
        createTransaction("Jan income", "5000.00", "INCOME", "2026-01-01", null);
        createTransaction("Jan expense 1", "200.00", "EXPENSE", "2026-01-15", null);
        createTransaction("Jan expense 2", "300.00", "EXPENSE", "2026-01-31", null);
        createTransaction("Feb income", "1000.00", "INCOME", "2026-02-01", null);
        createTransaction("Dec expense", "999.00", "EXPENSE", "2025-12-31", null);

        MvcResult january = performGet("/api/v1/dashboard/summary?year=2026&month=1");
        assertEquals(5000.0, value(january, "$.totalIncome").doubleValue(), 0.001);
        assertEquals(500.0, value(january, "$.totalExpenses").doubleValue(), 0.001);
        assertEquals(4500.0, value(january, "$.balance").doubleValue(), 0.001);
        assertEquals(3, value(january, "$.transactionCount").intValue());
        assertEquals(1, value(january, "$.incomeCount").intValue());
        assertEquals(2, value(january, "$.expenseCount").intValue());

        MvcResult year = performGet("/api/v1/dashboard/summary?year=2026");
        assertEquals(6000.0, value(year, "$.totalIncome").doubleValue(), 0.001);
        assertEquals(500.0, value(year, "$.totalExpenses").doubleValue(), 0.001);
        assertEquals(4, value(year, "$.transactionCount").intValue());
    }

    @Test
    void summaryForEmptyDatasetReturnsZeros() throws Exception {
        MvcResult result = performGet("/api/v1/dashboard/summary?year=2026&month=5");
        assertEquals(0.0, value(result, "$.totalIncome").doubleValue(), 0.001);
        assertEquals(0.0, value(result, "$.totalExpenses").doubleValue(), 0.001);
        assertEquals(0.0, value(result, "$.balance").doubleValue(), 0.001);
        assertEquals(0, value(result, "$.transactionCount").intValue());
    }

    @Test
    void monthlyTrendsGroupsByMonthAndFillsGaps() throws Exception {
        YearMonth current = YearMonth.now();
        YearMonth twoAgo = current.minusMonths(2);
        createTransaction("Income now", "1000.00", "INCOME", current.atDay(1).toString(), null);
        createTransaction("Expense two ago", "400.00", "EXPENSE", twoAgo.atDay(1).toString(), null);

        MvcResult result = performGet("/api/v1/dashboard/monthly-trends?months=3");
        assertEquals(3, value(result, "$.length()").intValue());
        assertEquals(twoAgo.getMonthValue(), value(result, "$[0].month").intValue());
        assertEquals(0.0, value(result, "$[0].totalIncome").doubleValue(), 0.001);
        assertEquals(400.0, value(result, "$[0].totalExpenses").doubleValue(), 0.001);
        assertEquals(-400.0, value(result, "$[0].balance").doubleValue(), 0.001);
        assertEquals(0.0, value(result, "$[1].totalExpenses").doubleValue(), 0.001);
        assertEquals(current.getMonthValue(), value(result, "$[2].month").intValue());
        assertEquals(1000.0, value(result, "$[2].totalIncome").doubleValue(), 0.001);
    }

    @Test
    void categoryBreakdownAggregatesAndComputesPercentages() throws Exception {
        long food = createCategory("Food", "EXPENSE");
        long transport = createCategory("Transport", "EXPENSE");
        long salary = createCategory("Salary", "INCOME");
        createTransaction("Lunch", "200.00", "EXPENSE", "2026-01-10", food);
        createTransaction("Bus", "300.00", "EXPENSE", "2026-01-20", transport);
        createTransaction("Pay", "5000.00", "INCOME", "2026-01-05", salary);

        MvcResult result = performGet("/api/v1/dashboard/category-breakdown?type=EXPENSE&year=2026&month=1");
        assertEquals(500.0, value(result, "$.totalAmount").doubleValue(), 0.001);
        assertEquals(2, value(result, "$.categories.length()").intValue());
        assertEquals("Transport", text(result, "$.categories[0].categoryName"));
        assertEquals(300.0, value(result, "$.categories[0].totalAmount").doubleValue(), 0.001);
        assertEquals(60.0, value(result, "$.categories[0].percentage").doubleValue(), 0.001);
        assertEquals("Food", text(result, "$.categories[1].categoryName"));
        assertEquals(40.0, value(result, "$.categories[1].percentage").doubleValue(), 0.001);
    }

    @Test
    void monthlyReportReturnsPeriodTotalsAndBreakdowns() throws Exception {
        long food = createCategory("Food", "EXPENSE");
        long transport = createCategory("Transport", "EXPENSE");
        long salary = createCategory("Salary", "INCOME");
        createTransaction("Jan pay", "5000.00", "INCOME", "2026-01-15", salary);
        createTransaction("Jan food", "200.00", "EXPENSE", "2026-01-20", food);
        createTransaction("Jan transport", "300.00", "EXPENSE", "2026-01-25", transport);
        createTransaction("Feb transport", "300.00", "EXPENSE", "2026-02-10", transport);
        createTransaction("Mar pay", "1000.00", "INCOME", "2026-03-05", salary);

        MvcResult result = performGet("/api/v1/reports/monthly?year=2026&month=1");
        assertEquals(5000.0, value(result, "$.totalIncome").doubleValue(), 0.001);
        assertEquals(500.0, value(result, "$.totalExpenses").doubleValue(), 0.001);
        assertEquals(4500.0, value(result, "$.balance").doubleValue(), 0.001);
        assertEquals(3, value(result, "$.transactionCount").intValue());
        assertEquals(2, value(result, "$.expenseByCategory.length()").intValue());
        assertEquals(1, value(result, "$.incomeByCategory.length()").intValue());
        assertEquals("Salary", text(result, "$.incomeByCategory[0].categoryName"));
        assertEquals(100.0, value(result, "$.incomeByCategory[0].percentage").doubleValue(), 0.001);
    }

    @Test
    void yearlyReportAggregatesTwelveMonths() throws Exception {
        long food = createCategory("Food", "EXPENSE");
        long transport = createCategory("Transport", "EXPENSE");
        long salary = createCategory("Salary", "INCOME");
        createTransaction("Jan pay", "5000.00", "INCOME", "2026-01-15", salary);
        createTransaction("Jan food", "200.00", "EXPENSE", "2026-01-20", food);
        createTransaction("Jan transport", "300.00", "EXPENSE", "2026-01-25", transport);
        createTransaction("Feb transport", "300.00", "EXPENSE", "2026-02-10", transport);
        createTransaction("Mar pay", "1000.00", "INCOME", "2026-03-05", salary);
        createTransaction("Prior year", "999.00", "EXPENSE", "2025-12-31", food);

        MvcResult result = performGet("/api/v1/reports/yearly?year=2026");
        assertEquals(6000.0, value(result, "$.totalIncome").doubleValue(), 0.001);
        assertEquals(800.0, value(result, "$.totalExpenses").doubleValue(), 0.001);
        assertEquals(5200.0, value(result, "$.balance").doubleValue(), 0.001);
        assertEquals(5, value(result, "$.transactionCount").intValue());
        assertEquals(12, value(result, "$.monthlyBreakdown.length()").intValue());
        assertEquals(5000.0, value(result, "$.monthlyBreakdown[0].totalIncome").doubleValue(), 0.001);
        assertEquals(500.0, value(result, "$.monthlyBreakdown[0].totalExpenses").doubleValue(), 0.001);
        assertEquals(300.0, value(result, "$.monthlyBreakdown[1].totalExpenses").doubleValue(), 0.001);
        assertEquals(1000.0, value(result, "$.monthlyBreakdown[2].totalIncome").doubleValue(), 0.001);
        assertEquals("Transport", text(result, "$.expenseByCategory[0].categoryName"));
        assertEquals(600.0, value(result, "$.expenseByCategory[0].totalAmount").doubleValue(), 0.001);
        assertEquals("Salary", text(result, "$.incomeByCategory[0].categoryName"));
        assertEquals(6000.0, value(result, "$.incomeByCategory[0].totalAmount").doubleValue(), 0.001);
    }

    @Test
    void dashboardIncludesTransactionsOwnedByLegacyUsers() throws Exception {
        createTransaction("Local income", "100.00", "INCOME", "2026-07-05", null);

        User legacy = new User();
        legacy.setEmail("legacy+" + UUID.randomUUID() + "@example.com");
        legacy.setFullName("Legacy User");
        User savedLegacy = userRepository.saveAndFlush(legacy);

        Category category = new Category();
        category.setCategoryName("Legacy-" + UUID.randomUUID());
        category.setType(TransactionType.EXPENSE);
        Category savedCategory = categoryRepository.saveAndFlush(category);

        Transaction legacyExpense = new Transaction();
        legacyExpense.setTitle("Legacy expense");
        legacyExpense.setAmount(new BigDecimal("700.00"));
        legacyExpense.setType(TransactionType.EXPENSE);
        legacyExpense.setTransactionDate(LocalDate.of(2026, 7, 6));
        legacyExpense.setPaymentMethod(PaymentMethod.CASH);
        legacyExpense.setUser(savedLegacy);
        legacyExpense.setCategory(savedCategory);
        transactionRepository.saveAndFlush(legacyExpense);

        MvcResult result = performGet("/api/v1/dashboard/summary?year=2026&month=7");
        assertEquals(100.0, value(result, "$.totalIncome").doubleValue(), 0.001);
        assertEquals(700.0, value(result, "$.totalExpenses").doubleValue(), 0.001);
        assertEquals(-600.0, value(result, "$.balance").doubleValue(), 0.001);
        assertEquals(2, value(result, "$.transactionCount").intValue());
    }

    @Test
    void invalidParametersReturnBadRequest() throws Exception {
        mockMvc.perform(get("/api/v1/dashboard/summary").param("month", "13"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/reports/monthly").param("year", "1800"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/dashboard/monthly-trends").param("months", "0"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/v1/dashboard/summary").param("year", "abc"))
                .andExpect(status().isBadRequest());
    }
}
