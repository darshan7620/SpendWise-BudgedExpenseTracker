package com.spendwise.service.impl;

import com.spendwise.dto.BudgetRequest;
import com.spendwise.dto.BudgetResponse;
import com.spendwise.entity.Budget;
import com.spendwise.entity.Category;
import com.spendwise.entity.Transaction;
import com.spendwise.entity.TransactionType;
import com.spendwise.entity.User;
import com.spendwise.exception.DuplicateResourceException;
import com.spendwise.exception.ResourceNotFoundException;
import com.spendwise.mapper.BudgetMapper;
import com.spendwise.repository.BudgetRepository;
import com.spendwise.repository.CategoryRepository;
import com.spendwise.repository.TransactionRepository;
import com.spendwise.service.BudgetService;
import com.spendwise.service.LocalUserProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.Collectors;

/**
 * CRUD service for monthly budgets. Spending is still calculated from the
 * budget's existing owner/category/period; authentication and ownership
 * rejection are gone, but validation and uniqueness are preserved.
 */
@Service
public class BudgetServiceImpl implements BudgetService {
    private final BudgetRepository budgetRepository;
    private final CategoryRepository categoryRepository;
    private final TransactionRepository transactionRepository;
    private final BudgetMapper mapper;
    private final LocalUserProvider localUserProvider;

    public BudgetServiceImpl(BudgetRepository budgetRepository,
                             CategoryRepository categoryRepository,
                             TransactionRepository transactionRepository,
                             BudgetMapper mapper,
                             LocalUserProvider localUserProvider) {
        this.budgetRepository = budgetRepository;
        this.categoryRepository = categoryRepository;
        this.transactionRepository = transactionRepository;
        this.mapper = mapper;
        this.localUserProvider = localUserProvider;
    }

    @Override
    @Transactional(readOnly = true)
    public List<BudgetResponse> getAll() {
        return budgetRepository.findAll().stream()
                .map(budget -> mapper.toResponse(budget, calculateSpent(budget)))
                .collect(Collectors.toList());
    }

    @Override
    @Transactional(readOnly = true)
    public BudgetResponse getById(Long id) {
        Budget budget = budgetRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Budget not found"));
        return mapper.toResponse(budget, calculateSpent(budget));
    }

    @Override
    @Transactional
    public BudgetResponse create(BudgetRequest request) {
        User localUser = localUserProvider.getLocalUser();
        Category category = categoryRepository.findById(request.getCategoryId())
                .orElseThrow(() -> new ResourceNotFoundException("Category not found"));
        if (budgetRepository.existsByUserUserIdAndCategoryCategoryIdAndMonthAndYear(localUser.getUserId(),
                request.getCategoryId(), request.getMonth(), request.getYear())) {
            throw new DuplicateResourceException("Budget already exists");
        }
        Budget budget = mapper.toEntity(request);
        budget.setUser(localUser);
        budget.setCategory(category);
        Budget saved = budgetRepository.save(budget);
        return mapper.toResponse(saved, BigDecimal.ZERO);
    }

    @Override
    @Transactional
    public BudgetResponse update(Long id, BudgetRequest request) {
        Budget budget = budgetRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Budget not found"));
        Category category = categoryRepository.findById(request.getCategoryId())
                .orElseThrow(() -> new ResourceNotFoundException("Category not found"));
        Long ownerId = budget.getUser().getUserId();
        budgetRepository.findByUserUserIdAndCategoryCategoryIdAndMonthAndYear(ownerId,
                request.getCategoryId(), request.getMonth(), request.getYear()).ifPresent(existing -> {
            if (!existing.getBudgetId().equals(id)) {
                throw new DuplicateResourceException("Budget already exists");
            }
        });
        mapper.updateEntity(request, budget);
        budget.setCategory(category);
        Budget saved = budgetRepository.save(budget);
        return mapper.toResponse(saved, calculateSpent(budget));
    }

    @Override
    @Transactional
    public void delete(Long id) {
        Budget budget = budgetRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Budget not found"));
        budgetRepository.delete(budget);
    }

    private BigDecimal calculateSpent(Budget budget) {
        LocalDate start = LocalDate.of(budget.getYear(), budget.getMonth(), 1);
        LocalDate end = start.withDayOfMonth(start.lengthOfMonth());
        // No login/ownership scoping: include all transactions for this category
        // and period so pre-existing records from any legacy owner are preserved.
        List<Transaction> transactions = transactionRepository.findByTransactionDateBetween(start, end);
        return transactions.stream()
                .filter(t -> t.getType() == TransactionType.EXPENSE)
                .filter(t -> t.getCategory() != null && t.getCategory().getCategoryId().equals(budget.getCategory().getCategoryId()))
                .map(Transaction::getAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
