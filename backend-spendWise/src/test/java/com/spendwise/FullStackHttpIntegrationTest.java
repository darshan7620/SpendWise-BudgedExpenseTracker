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
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.TestPropertySource;

import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * Boots the full application on a real (random) HTTP port and drives the REST
 * API over the network stack with no authentication. Uses an in-memory H2
 * database instead of MySQL. Each workflow uses a distinct future year so
 * tests do not interfere with one another.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:p7httpdb;NON_KEYWORDS=MONTH,YEAR",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false"
})
class FullStackHttpIntegrationTest {

    private static final HttpClient CLIENT = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private TransactionRepository transactionRepository;

    private String base() {
        return "http://localhost:" + port;
    }

    private HttpResponse<String> call(String method, String path, String body) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(base() + path));
        if (body != null) {
            builder.header("Content-Type", "application/json");
        }
        HttpRequest.BodyPublisher publisher = body == null
                ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body);
        builder.method(method, publisher);
        return CLIENT.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID();
    }

    private long createCategory(String name, String type) throws Exception {
        HttpResponse<String> response = call("POST", "/api/v1/categories",
                "{\"categoryName\":\"" + name + "\",\"type\":\"" + type + "\",\"description\":\"http\"}");
        assertEquals(201, response.statusCode(), response.body());
        return ((Number) JsonPath.read(response.body(), "$.categoryId")).longValue();
    }

    private long createTransaction(String title, String amount, String type, String date, Long categoryId) throws Exception {
        String body = "{\"title\":\"" + title + "\",\"amount\":" + amount + ",\"type\":\"" + type
                + "\",\"transactionDate\":\"" + date + "\",\"paymentMethod\":\"UPI\""
                + (categoryId != null ? ",\"categoryId\":" + categoryId : "") + "}";
        HttpResponse<String> response = call("POST", "/api/v1/transactions", body);
        assertEquals(201, response.statusCode(), response.body());
        return ((Number) JsonPath.read(response.body(), "$.transactionId")).longValue();
    }

    @Test
    void fullWorkflowOverRealHttpWithoutLogin() throws Exception {
        int year = 2091;
        long food = createCategory(unique("Food"), "EXPENSE");
        long salary = createCategory(unique("Salary"), "INCOME");

        createTransaction("Salary January", "5000.00", "INCOME", year + "-01-05", salary);
        createTransaction("Groceries January", "200.00", "EXPENSE", year + "-01-10", food);
        createTransaction("Groceries January 2", "100.00", "EXPENSE", year + "-01-20", food);

        HttpResponse<String> list = call("GET",
                "/api/v1/transactions?type=EXPENSE&startDate=" + year + "-01-01&endDate=" + year + "-01-31", null);
        assertEquals(200, list.statusCode());
        assertEquals(2, ((Number) JsonPath.read(list.body(), "$.totalElements")).intValue());

        HttpResponse<String> budgetCreate = call("POST", "/api/v1/budgets",
                "{\"limitAmount\":250.00,\"month\":1,\"year\":" + year + ",\"categoryId\":" + food + "}");
        assertEquals(201, budgetCreate.statusCode(), budgetCreate.body());
        long budgetId = ((Number) JsonPath.read(budgetCreate.body(), "$.budgetId")).longValue();
        HttpResponse<String> budget = call("GET", "/api/v1/budgets/" + budgetId, null);
        assertEquals(300.0, ((Number) JsonPath.read(budget.body(), "$.spentAmount")).doubleValue(), 0.001);
        assertEquals("EXCEEDED", JsonPath.read(budget.body(), "$.warningStatus"));

        HttpResponse<String> goalCreate = call("POST", "/api/v1/goals",
                "{\"goalName\":\"" + unique("Trip") + "\",\"targetAmount\":1000.00,\"currentAmount\":0.00,\"targetDate\":\"2099-12-31\"}");
        assertEquals(201, goalCreate.statusCode(), goalCreate.body());
        long goalId = ((Number) JsonPath.read(goalCreate.body(), "$.goalId")).longValue();
        HttpResponse<String> progress = call("PATCH", "/api/v1/goals/" + goalId + "/progress",
                "{\"amountToAdd\":400.00}");
        assertEquals(200, progress.statusCode());
        assertEquals(40.0, ((Number) JsonPath.read(progress.body(), "$.progressPercentage")).doubleValue(), 0.001);

        HttpResponse<String> summary = call("GET", "/api/v1/dashboard/summary?year=" + year + "&month=1", null);
        assertEquals(5000.0, ((Number) JsonPath.read(summary.body(), "$.totalIncome")).doubleValue(), 0.001);
        assertEquals(300.0, ((Number) JsonPath.read(summary.body(), "$.totalExpenses")).doubleValue(), 0.001);
        assertEquals(4700.0, ((Number) JsonPath.read(summary.body(), "$.balance")).doubleValue(), 0.001);

        HttpResponse<String> trends = call("GET", "/api/v1/dashboard/monthly-trends?months=3", null);
        assertEquals(200, trends.statusCode());
        assertEquals(3, ((Number) JsonPath.read(trends.body(), "$.length()")).intValue());

        HttpResponse<String> breakdown = call("GET",
                "/api/v1/dashboard/category-breakdown?type=EXPENSE&year=" + year + "&month=1", null);
        assertEquals("EXPENSE", JsonPath.read(breakdown.body(), "$.type"));
        assertEquals(300.0, ((Number) JsonPath.read(breakdown.body(), "$.totalAmount")).doubleValue(), 0.001);

        HttpResponse<String> monthly = call("GET", "/api/v1/reports/monthly?year=" + year + "&month=1", null);
        assertEquals(5000.0, ((Number) JsonPath.read(monthly.body(), "$.totalIncome")).doubleValue(), 0.001);
        HttpResponse<String> yearly = call("GET", "/api/v1/reports/yearly?year=" + year, null);
        assertEquals(12, ((Number) JsonPath.read(yearly.body(), "$.monthlyBreakdown.length()")).intValue());

        long tx = createTransaction("Temp", "10.00", "EXPENSE", year + "-01-25", food);
        HttpResponse<String> update = call("PUT", "/api/v1/transactions/" + tx,
                "{\"title\":\"Temp updated\",\"amount\":15.00,\"type\":\"EXPENSE\",\"transactionDate\":\"" + year + "-01-25\",\"paymentMethod\":\"CASH\",\"categoryId\":" + food + "}");
        assertEquals(200, update.statusCode());
        assertEquals("Temp updated", JsonPath.read(update.body(), "$.title"));
        HttpResponse<String> delete = call("DELETE", "/api/v1/transactions/" + tx, null);
        assertEquals(204, delete.statusCode(), delete.body());
    }

    @Test
    void preExistingRecordsRemainVisibleOverRealHttp() throws Exception {
        User legacy = new User();
        legacy.setEmail("legacy+" + UUID.randomUUID() + "@example.com");
        legacy.setFullName("Legacy User");
        User savedLegacy = userRepository.saveAndFlush(legacy);

        Category category = new Category();
        category.setCategoryName(unique("Legacy"));
        category.setType(TransactionType.EXPENSE);
        category.setOwner(savedLegacy);
        Category savedCategory = categoryRepository.saveAndFlush(category);

        Transaction transaction = new Transaction();
        transaction.setTitle(unique("Legacy transaction"));
        transaction.setAmount(new BigDecimal("42.00"));
        transaction.setType(TransactionType.EXPENSE);
        transaction.setTransactionDate(LocalDate.of(2092, 3, 1));
        transaction.setPaymentMethod(PaymentMethod.CASH);
        transaction.setUser(savedLegacy);
        transaction.setCategory(savedCategory);
        Transaction saved = transactionRepository.saveAndFlush(transaction);

        HttpResponse<String> get = call("GET", "/api/v1/transactions/" + saved.getTransactionId(), null);
        assertEquals(200, get.statusCode());
        assertEquals(saved.getTitle(), JsonPath.read(get.body(), "$.title"));

        HttpResponse<String> list = call("GET",
                "/api/v1/transactions?startDate=2092-03-01&endDate=2092-03-31", null);
        assertEquals(200, list.statusCode());
        assertEquals(1, ((Number) JsonPath.read(list.body(), "$.totalElements")).intValue());

        HttpResponse<String> delete = call("DELETE", "/api/v1/transactions/" + saved.getTransactionId(), null);
        assertEquals(204, delete.statusCode(), delete.body());
    }

    @Test
    void errorResponsesAndRemovedAuthEndpointsOverRealHttp() throws Exception {
        // Resources are public; no 401 is produced when no Authorization header is sent.
        HttpResponse<String> categories = call("GET", "/api/v1/categories", null);
        assertEquals(200, categories.statusCode());

        assertEquals(404, call("GET", "/api/v1/nope", null).statusCode());
        assertEquals(400, call("POST", "/api/v1/transactions", "{oops").statusCode());
        assertEquals(400, call("POST", "/api/v1/transactions",
                "{\"title\":\"x\",\"amount\":1,\"type\":\"NOPE\",\"transactionDate\":\"2093-01-01\",\"paymentMethod\":\"CASH\"}").statusCode());

        HttpResponse<String> bad = call("POST", "/api/v1/transactions", "{}");
        assertEquals(400, bad.statusCode());
        assertNotNull(JsonPath.read(bad.body(), "$.fieldErrors"));

        HttpResponse<String> register = call("POST", "/api/v1/auth/register",
                "{\"fullName\":\"x\",\"email\":\"x@example.com\",\"password\":\"secret123\"}");
        assertEquals(404, register.statusCode());
        HttpResponse<String> login = call("POST", "/api/v1/auth/login",
                "{\"email\":\"x@example.com\",\"password\":\"secret123\"}");
        assertEquals(404, login.statusCode());
        assertEquals(404, call("GET", "/api/v1/auth/me", null).statusCode());
        assertEquals(404, call("GET", "/api/v1/admin/users", null).statusCode());
    }
}
