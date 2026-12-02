-- SpendWise baseline schema.
-- Applied only to a new/empty database. Existing databases are baselined at
-- version 1 by spring.flyway.baseline-on-migrate and are never modified here.
-- Column names, lengths and constraints mirror the JPA entities exactly.

CREATE TABLE IF NOT EXISTS users (
    user_id BIGINT NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(10) NOT NULL,
    active BIT(1) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (user_id),
    UNIQUE KEY uk_user_email (email),
    KEY idx_user_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS categories (
    category_id BIGINT NOT NULL AUTO_INCREMENT,
    category_name VARCHAR(100) NOT NULL,
    type VARCHAR(10) NOT NULL,
    description VARCHAR(255) NULL,
    owner_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (category_id),
    UNIQUE KEY uk_category_name_owner_type (category_name, owner_id, type),
    KEY idx_category_owner (owner_id),
    CONSTRAINT fk_category_owner FOREIGN KEY (owner_id) REFERENCES users (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS transactions (
    transaction_id BIGINT NOT NULL AUTO_INCREMENT,
    title VARCHAR(150) NOT NULL,
    amount DECIMAL(12,2) NOT NULL,
    type VARCHAR(10) NOT NULL,
    transaction_date DATE NOT NULL,
    notes VARCHAR(255) NULL,
    payment_method VARCHAR(15) NOT NULL,
    user_id BIGINT NOT NULL,
    category_id BIGINT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (transaction_id),
    KEY idx_transaction_user_date (user_id, transaction_date),
    KEY idx_transaction_category (category_id),
    CONSTRAINT fk_transaction_user FOREIGN KEY (user_id) REFERENCES users (user_id),
    CONSTRAINT fk_transaction_category FOREIGN KEY (category_id) REFERENCES categories (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS budgets (
    budget_id BIGINT NOT NULL AUTO_INCREMENT,
    limit_amount DECIMAL(12,2) NOT NULL,
    `month` INT NOT NULL,
    `year` INT NOT NULL,
    user_id BIGINT NOT NULL,
    category_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (budget_id),
    UNIQUE KEY uk_budget_user_category_month_year (user_id, category_id, `month`, `year`),
    KEY idx_budget_user_month_year (user_id, `month`, `year`),
    CONSTRAINT fk_budget_user FOREIGN KEY (user_id) REFERENCES users (user_id),
    CONSTRAINT fk_budget_category FOREIGN KEY (category_id) REFERENCES categories (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS savings_goals (
    goal_id BIGINT NOT NULL AUTO_INCREMENT,
    goal_name VARCHAR(150) NOT NULL,
    target_amount DECIMAL(12,2) NOT NULL,
    current_amount DECIMAL(12,2) NOT NULL,
    target_date DATE NOT NULL,
    status VARCHAR(15) NOT NULL,
    user_id BIGINT NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (goal_id),
    CONSTRAINT fk_goal_user FOREIGN KEY (user_id) REFERENCES users (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
